// The canvas uses fixed logical coordinates. CSS scales it to fit the page.
const W = 640;
const H = 480;
const RADIUS = 35;
const COLORS = ["#55d9c2", "#ffba69", "#91aaff", "#f58ab2", "#81d8fa", "#d0a2ff"];
const SHOW_MS = 850;
const GAP_MS = 220;
const DWELL_MS = 280;
const FINGER_TTL = 500;

let state = "idle";
let mode = "mouse";
let round = 1;
let score = 0;
let targets = [];
let sequence = [];
let step = 0;
let phaseMs = 0;
let playMs = 0;
let totalPlayMs = 0;
let lastPreviewSlot = -1;
let panelOpen = false;
let lastMode = "mouse";
let pausedState = "play";
let lastFrame = 0;
let lastHudSecond = -1;
let hovered = -1;
let dwell = 0;
let finger = null;
let rawFinger = null;
let fingerSeen = 0;
let video;
let stream;
let handPose;
let modelReady = false;
let cameraLoading = false;
let voice;
let voiceActive = false;
let voiceRestart;
let voiceStartWatch;
let voiceListening = false;
let voiceAttempts = 0;
let voiceStartedAt = 0;
let ui;
let backdrop;
let ml5Promise;
let modelWait;

function setup() {
  pixelDensity(1);
  const canvas = createCanvas(W, H);
  canvas.parent("canvas-host");
  frameRate(60);
  backdrop = createGraphics(W, H);
  backdrop.pixelDensity(1);
  backdrop.background("#18243e");
  backdrop.stroke(42, 59, 91);
  backdrop.strokeWeight(1);
  for (let x = 20; x < W; x += 32) backdrop.line(x, 0, x, H);
  for (let y = 16; y < H; y += 32) backdrop.line(0, y, W, y);
  ui = Object.fromEntries(
    ["score", "round", "time", "status", "camera", "mouse", "pause", "repeat", "voice",
      "home", "game", "notice", "back", "results", "result-name", "result-score",
      "result-rounds", "result-time", "result-replay", "result-menu"]
      .map(id => [id, document.getElementById(id)])
  );
  ui.camera.addEventListener("click", useCamera);
  ui.mouse.addEventListener("click", useMouse);
  ui.pause.addEventListener("click", togglePause);
  ui.repeat.addEventListener("click", repeatSequence);
  ui.voice.addEventListener("click", toggleVoice);
  ui.back.addEventListener("click", returnHome);
  ui["result-menu"].addEventListener("click", returnHome);
  ui["result-replay"].addEventListener("click", replayGame);
  canvas.elt.addEventListener("pointerdown", onCanvasPress);
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && (state === "show" || state === "play")) togglePause();
    lastFrame = 0;
    clearHover();
  });
  window.addEventListener("pagehide", () => {
    stopCamera();
    stopVoice();
  });
  if (typeof MemoryExtras !== "undefined") {
    MemoryExtras.setup(() => {
      panelOpen = true;
      if (state === "show" || state === "play") togglePause();
    }, () => {
      panelOpen = false;
    });
  }
  syncUI();
  noLoop();
}

function syncUI() {
  const messages = {
    idle: "Escolhe como jogar para começar.",
    show: mode === "voice" ? (voiceListening ? "Microfone ativo. Memoriza a ordem dos alvos." : "A reconectar o microfone…") : "Memoriza a ordem dos alvos.",
    play: mode === "voice" ? (voiceListening ? "Diz o número do alvo para o selecionar." : "A reconectar o microfone…") : "Repete a sequência.",
    pause: mode === "voice" ? "Jogo em pausa. Diz «continuar» ou «repetir»." : "Jogo em pausa.",
    success: "Muito bem! Próxima ronda.",
    fail: "Ordem incorreta. Fim de jogo.",
    over: "Partida terminada."
  };
  ui.status.textContent = messages[state];
  ui.score.textContent = score;
  ui.round.textContent = round;
  ui.pause.disabled = !["show", "play", "pause"].includes(state);
  ui.pause.textContent = state === "pause" ? "Continuar" : "Pausa";
  ui.repeat.disabled = !["show", "play", "pause"].includes(state);
  ui.camera.disabled = cameraLoading;
  ui.mouse.disabled = cameraLoading;
  updateClock();
}

function updateClock() {
  const seconds = Math.floor(playMs / 1000);
  if (seconds !== lastHudSecond) {
    ui.time.textContent = seconds + " s";
    lastHudSecond = seconds;
  }
}

function changeState(next) {
  state = next;
  phaseMs = 0;
  if (next === "show") lastPreviewSlot = -1;
  if (next === "success" || next === "fail") playEffect(next);
  clearHover();
  syncUI();
}

function playEffect(kind, label) {
  if (typeof MemoryExtras !== "undefined") MemoryExtras.effect(kind, label);
}

function clearHover() {
  hovered = -1;
  dwell = 0;
}

function shuffled(values) {
  const result = values.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function makeRound() {
  // Six well-spaced positions guarantee bounded generation at every level.
  const slots = shuffled([0, 1, 2, 3, 4, 5]).slice(0, Math.min(3 + round - 1, 6));
  targets = slots.map(slot => ({
    x: 110 + (slot % 3) * 210 + (Math.random() - 0.5) * 20,
    y: 145 + Math.floor(slot / 3) * 190 + (Math.random() - 0.5) * 20,
    label: slot + 1,
    color: COLORS[slot],
    hit: false
  }));
  sequence = shuffled(targets.map((_, i) => i));
  restartSequence();
}

function restartSequence() {
  step = 0;
  playMs = 0;
  for (const target of targets) target.hit = false;
  changeState("show");
}

function beginGame() {
  ui.home.hidden = true;
  ui.results.hidden = true;
  ui.game.hidden = false;
  lastFrame = 0;
  loop();
  round = 1;
  score = 0;
  totalPlayMs = 0;
  if (typeof MemoryExtras !== "undefined") MemoryExtras.begin();
  makeRound();
}

function returnHome() {
  stopCamera();
  stopVoice();
  mode = "mouse";
  changeState("idle");
  noLoop();
  ui.game.hidden = true;
  ui.results.hidden = true;
  ui.home.hidden = false;
  ui.notice.textContent = "Escolhe como jogar para começar.";
}

function finishGame() {
  lastMode = mode;
  const finalTime = totalPlayMs + playMs;
  if (typeof MemoryExtras !== "undefined") MemoryExtras.record(score, finalTime);
  stopCamera();
  stopVoice();
  mode = "mouse";
  changeState("over");
  noLoop();
  ui.game.hidden = true;
  ui["result-name"].textContent = typeof MemoryExtras !== "undefined" ? MemoryExtras.getName() : "Jogador";
  ui["result-score"].textContent = score;
  ui["result-rounds"].textContent = score;
  ui["result-time"].textContent = (finalTime / 1000).toFixed(1) + " s";
  ui.results.hidden = false;
  if (typeof ui.results.focus === "function") ui.results.focus();
}

function replayGame() {
  const previous = lastMode;
  returnHome();
  if (previous === "camera") useCamera();
  else if (previous === "voice") toggleVoice();
  else useMouse();
}

function loadMl5() {
  if (typeof ml5 !== "undefined") return Promise.resolve();
  if (!ml5Promise) {
    ml5Promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      const timer = setTimeout(() => {
        script.remove();
        reject(new Error("O modelo demorou demasiado a carregar."));
      }, 30000);
      script.src = "https://unpkg.com/ml5@0.6.0/dist/ml5.min.js";
      script.onload = () => {
        clearTimeout(timer);
        if (typeof ml5 !== "undefined") resolve();
        else reject(new Error("A biblioteca da mão não carregou."));
      };
      script.onerror = () => {
        clearTimeout(timer);
        reject(new Error("Não foi possível carregar a biblioteca da mão."));
      };
      document.head.appendChild(script);
    }).catch(error => {
      ml5Promise = null;
      throw error;
    });
  }
  return ml5Promise;
}

function cameraError(error) {
  const messages = {
    NotReadableError: "A câmara está ocupada ou não conseguiu arrancar. Fecha outras aplicações ou separadores que a utilizem e tenta novamente.",
    NotAllowedError: "O acesso à câmara foi recusado. Verifica a permissão no navegador.",
    NotFoundError: "Não foi encontrada uma câmara.",
    NotSupportedError: "A câmara requer HTTPS ou localhost.",
    OverconstrainedError: "A câmara não suporta a configuração pedida."
  };
  return messages[error.name] || error.message || "Não foi possível iniciar a câmara.";
}

function useMouse() {
  mode = "mouse";
  stopCamera();
  stopVoice();
  beginGame();
}

async function useCamera() {
  if (cameraLoading) return;
  stopVoice();
  cameraLoading = true;
  ui.camera.disabled = true;
  ui.mouse.disabled = true;
  ui.voice.disabled = true;
  ui.notice.textContent = "A preparar a câmara…";
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("A câmara requer HTTPS ou localhost.");
    }
    if (!stream) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: W }, height: { ideal: H }, frameRate: { ideal: 30 } },
          audio: false
        });
      } catch (error) {
        if (error.name !== "OverconstrainedError") throw error;
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
    }
    ui.notice.textContent = "A carregar o modelo da mão…";
    await loadMl5();
    if (!video) {
      video = createVideo([]);
      video.size(W, H);
      video.hide();
      video.elt.muted = true;
      video.elt.playsInline = true;
    }
    video.elt.srcObject = stream;
    await video.elt.play();
    if (!handPose) {
      handPose = ml5.handpose(video, () => {
        modelReady = true;
        clearTimeout(modelWait);
        if (mode === "camera" && state === "idle") beginGame();
      });
      handPose.on("predict", results => {
        const index = results[0] && results[0].landmarks[8];
        if (index && Number.isFinite(index[0]) && Number.isFinite(index[1])) {
          rawFinger = { x: W - index[0], y: index[1] };
          fingerSeen = performance.now();
        } else {
          rawFinger = null;
        }
      });
    }
    mode = "camera";
    stopVoice();
    if (modelReady) beginGame();
    else {
      changeState("idle");
      ui.notice.textContent = "A carregar o modelo da mão…";
      clearTimeout(modelWait);
      modelWait = setTimeout(() => {
        if (!modelReady && mode === "camera") {
          stopCamera();
          mode = "mouse";
          ui.notice.textContent = "O modelo não iniciou. Recarrega a página para tentar novamente ou joga com rato.";
        }
      }, 45000);
    }
  } catch (error) {
    stopCamera();
    ui.notice.textContent = cameraError(error) + " Podes jogar com rato.";
  } finally {
    cameraLoading = false;
    ui.camera.disabled = false;
    ui.mouse.disabled = false;
    ui.voice.disabled = false;
  }
}

function stopCamera() {
  clearTimeout(modelWait);
  if (stream) {
    for (const track of stream.getTracks()) track.stop();
    stream = null;
  }
  if (video) {
    video.elt.pause();
    video.elt.srcObject = null;
  }
  rawFinger = null;
  finger = null;
}

function togglePause() {
  if (state === "pause") {
    state = pausedState;
    clearHover();
    syncUI();
  } else if (state === "show" || state === "play") {
    pausedState = state;
    state = "pause";
    clearHover();
    syncUI();
  }
}

function repeatSequence() {
  if (["show", "play", "pause"].includes(state)) restartSequence();
}

function selectTarget(index) {
  if (state !== "play" || !targets[index]) return;
  if (targets[index].hit) return;
  if (sequence[step] !== index) {
    changeState("fail");
    return;
  }
  targets[index].hit = true;
  step++;
  clearHover();
  if (step === sequence.length) {
    score++;
    totalPlayMs += playMs;
    if (typeof MemoryExtras !== "undefined") MemoryExtras.record(score, totalPlayMs);
    changeState("success");
  } else playEffect("hit");
}

function onCanvasPress(event) {
  if (mode === "camera" || state !== "play") return;
  const rect = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - rect.left) * W / rect.width;
  const y = (event.clientY - rect.top) * H / rect.height;
  selectTarget(targetAt(x, y));
}

function onKey(event) {
  if (event.target && ["INPUT", "TEXTAREA", "SELECT"].includes(event.target.tagName)) return;
  if (typeof document !== "undefined" && document.querySelector("dialog[open]")) return;
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.code === "Space" && event.target.tagName !== "BUTTON") {
    event.preventDefault();
    togglePause();
  }
  if (/^[1-6]$/.test(event.key) && state === "play") {
    const index = targets.findIndex(target => target.label === Number(event.key));
    if (index >= 0) selectTarget(index);
  }
}

function targetAt(x, y) {
  return targets.findIndex(t => (x - t.x) ** 2 + (y - t.y) ** 2 < RADIUS ** 2);
}

function updateGame(dt, now) {
  if (panelOpen) return;
  if (state === "show") {
    phaseMs += dt;
    const slot = Math.floor(phaseMs / (SHOW_MS + GAP_MS));
    if (slot < sequence.length && phaseMs % (SHOW_MS + GAP_MS) < SHOW_MS && slot !== lastPreviewSlot) {
      lastPreviewSlot = slot;
      playEffect("preview", targets[sequence[slot]].label);
    }
    if (phaseMs >= sequence.length * (SHOW_MS + GAP_MS)) changeState("play");
  } else if (state === "play") {
    playMs += dt;
    updateClock();
    if (mode === "camera") {
      if (!rawFinger || now - fingerSeen > FINGER_TTL) {
        finger = null;
        clearHover();
        return;
      }
      // Time-based smoothing stays consistent across different frame rates.
      const alpha = 1 - Math.exp(-dt / 85);
      if (!finger) finger = { x: rawFinger.x, y: rawFinger.y };
      else {
        finger.x += (rawFinger.x - finger.x) * alpha;
        finger.y += (rawFinger.y - finger.y) * alpha;
      }
      const index = targetAt(finger.x, finger.y);
      if (index < 0 || targets[index].hit) clearHover();
      else if (index !== hovered) {
        hovered = index;
        dwell = 0;
      } else {
        dwell += dt;
        if (dwell >= DWELL_MS) selectTarget(index);
      }
    }
  } else if (state === "success" || state === "fail") {
    phaseMs += dt;
    if (phaseMs >= 1500) {
      if (state === "success") {
        round++;
        makeRound();
      } else finishGame();
    }
  }
}

function draw() {
  const now = performance.now();
  const dt = lastFrame ? Math.min(now - lastFrame, 100) : 0;
  lastFrame = now;
  updateGame(dt, now);
  background("#101d30");
  if (mode === "camera" && video && video.elt.readyState >= 2 && state !== "idle") {
    push();
    translate(W, 0);
    scale(-1, 1);
    image(video, 0, 0, W, H);
    pop();
    noStroke();
    fill(10, 22, 40, 100);
    rect(0, 0, W, H);
  } else {
    drawGrid();
  }
  drawCorners();
  if (state === "show") {
    const slot = Math.floor(phaseMs / (SHOW_MS + GAP_MS));
    if (slot < sequence.length && phaseMs % (SHOW_MS + GAP_MS) < SHOW_MS) {
      drawTarget(targets[sequence[slot]], true);
    }
    drawCaption("Memoriza · " + Math.min(slot + 1, sequence.length) + "/" + sequence.length);
  } else if (state === "play") {
    for (let i = 0; i < targets.length; i++) drawTarget(targets[i], false);
    drawCaption("A tua vez · " + (step + 1) + "/" + sequence.length);
  } else if (state === "idle") {
    drawIdle();
  } else if (state === "pause" || state === "success" || state === "fail") {
    const label = state === "pause" ? "Em pausa" : state === "success" ? "Ronda concluída" : "Tenta novamente";
    noStroke();
    fill(10, 20, 35, 185);
    rect(0, 0, W, H);
    fill(state === "fail" ? "#ffae91" : "#6de1cb");
    textAlign(CENTER, CENTER);
    textSize(30);
    text(label, W / 2, H / 2);
  }
  if (mode === "camera" && state === "play" && finger) {
    noFill();
    stroke("#ffffff");
    strokeWeight(2);
    circle(finger.x, finger.y, 18);
  }
}

function drawGrid() {
  image(backdrop, 0, 0);
}

function drawCorners() {
  noFill();
  stroke("#72b8bd");
  strokeWeight(2);
  for (const [x, y, sx, sy] of [[12, 12, 1, 1], [W - 12, 12, -1, 1],
    [12, H - 12, 1, -1], [W - 12, H - 12, -1, -1]]) {
    line(x, y, x + 20 * sx, y);
    line(x, y, x, y + 20 * sy);
  }
}

function drawTarget(target, active) {
  noStroke();
  fill(12, 22, 38, 225);
  rect(target.x - 42, target.y - 42, 84, 84, 18);
  stroke(target.color);
  strokeWeight(active ? 3 : 1);
  noFill();
  rect(target.x - 40, target.y - 40, 80, 80, 17);
  noStroke();
  fill(12, 22, 38, 210);
  circle(target.x, target.y, RADIUS * 2 + 9);
  fill(target.hit ? "#59d99d" : target.color);
  circle(target.x, target.y, RADIUS * 2);
  noFill();
  stroke(255, 255, 255, active ? 240 : 130);
  strokeWeight(active ? 3 : 1);
  circle(target.x, target.y, RADIUS * 2 - 9);
  if (hovered >= 0 && targets[hovered] === target && state === "play") {
    stroke("#ffffff");
    strokeWeight(4);
    arc(target.x, target.y, 84, 84, -HALF_PI, -HALF_PI + TWO_PI * Math.min(dwell / DWELL_MS, 1));
  }
  noStroke();
  fill("#102039");
  textAlign(CENTER, CENTER);
  textSize(22);
  text(target.hit ? "✓" : String(target.label), target.x, target.y);
}

function drawCaption(label) {
  noStroke();
  fill(10, 20, 35, 220);
  rect(160, 12, 320, 38, 12);
  fill("#e8f1ff");
  textAlign(CENTER, CENTER);
  textSize(18);
  text(label, W / 2, 31);
}

function drawIdle() {
  noFill();
  stroke("#4caaa7");
  strokeWeight(2);
  circle(W / 2, H / 2, 170);
  circle(W / 2, H / 2, 145);
  noStroke();
  fill("#6de1cb");
  circle(W / 2, H / 2, 12);
}

function stopVoice() {
  clearTimeout(voiceRestart);
  clearTimeout(voiceStartWatch);
  voiceActive = false;
  voiceListening = false;
  voiceAttempts = 0;
  if (voice) {
    voice.onend = null;
    voice.onresult = null;
    voice.onerror = null;
    voice.onstart = null;
    try { voice.stop(); } catch (error) { /* Already stopped. */ }
    voice = null;
  }
  if (ui) ui.voice.textContent = "Jogar com voz";
}

function spokenTarget(transcript) {
  const words = transcript.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").trim().split(/\s+/);
  const numbers = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
  if (words.length > 1 && ["dizer", "selecionar", "tocar"].includes(words[0])) words.shift();
  if (words.length === 2 && ["peca", "numero", "alvo", "circulo"].includes(words[0])) words.shift();
  if (words.length !== 1) return null;
  const number = numbers[words[0]] || (/^[1-6]$/.test(words[0]) ? Number(words[0]) : null);
  return number >= 1 && number <= 6 ? number : null;
}

function isStartCommand(transcript) {
  const command = transcript.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s]/g, " ").trim().replace(/\s+/g, " ");
  return ["comecar", "comecar jogo", "comecar o jogo"].includes(command);
}

function voiceConnectionStatus(connected) {
  if (!ui || mode !== "voice") return;
  if (state === "idle") {
    ui.notice.textContent = connected ? 'Microfone ativo. Diz “começar” para iniciar.' : "A reconectar o microfone…";
  } else if (state === "play") {
    ui.status.textContent = connected ? "Diz o número do alvo para o selecionar." : "A reconectar o microfone…";
  } else if (state === "show") {
    ui.status.textContent = connected ? "Microfone ativo. Memoriza a ordem dos alvos." : "A reconectar o microfone…";
  }
}

function watchVoiceStart(recognition) {
  clearTimeout(voiceStartWatch);
  voiceStartWatch = setTimeout(() => {
    if (voice !== recognition || !voiceActive || voiceListening) return;
    try { recognition.abort(); } catch (error) { /* Session already ended. */ }
    scheduleVoiceRestart(recognition);
  }, 10000);
}

function scheduleVoiceRestart(recognition) {
  if (voice !== recognition || !voiceActive) return;
  clearTimeout(voiceRestart);
  clearTimeout(voiceStartWatch);
  voiceConnectionStatus(false);
  const delay = Math.min(500 * 2 ** Math.min(voiceAttempts++, 4), 5000);
  voiceRestart = setTimeout(() => {
    if (voice !== recognition || !voiceActive || voiceListening) return;
    try {
      recognition.start();
      watchVoiceStart(recognition);
    } catch (error) {
      // Some browsers finish the previous session asynchronously.
      scheduleVoiceRestart(recognition);
    }
  }, delay);
}

function spokenAction(transcript) {
  const command = transcript.toLowerCase().normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\s]/g, " ").trim().replace(/\s+/g, " ");
  if (["pausar", "pausa"].includes(command)) return "pause";
  if (["continuar", "retomar"].includes(command)) return "resume";
  if (["repetir", "repete"].includes(command)) return "repeat";
  return null;
}

function handleSpokenAction(action) {
  if (action === "pause" && (state === "show" || state === "play")) togglePause();
  else if (action === "resume" && state === "pause") togglePause();
  else if (action === "repeat") repeatSequence();
}

function toggleVoice() {
  if (voiceActive) {
    stopVoice();
    mode = "mouse";
    ui.notice.textContent = "Microfone desligado. Escolhe como jogar.";
    return;
  }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    ui.notice.textContent = "Reconhecimento de voz indisponível neste navegador.";
    return;
  }
  stopCamera();
  const recognition = new Recognition();
  voice = recognition;
  mode = "voice";
  recognition.lang = "pt-PT";
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.onstart = () => {
    if (voice !== recognition) return;
    voiceActive = true;
    voiceListening = true;
    voiceStartedAt = performance.now();
    clearTimeout(voiceRestart);
    clearTimeout(voiceStartWatch);
    voiceConnectionStatus(true);
  };
  recognition.onresult = event => {
    if (voice !== recognition) return;
    if (state === "idle") {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal && isStartCommand(event.results[i][0].transcript)) {
          beginGame();
          return;
        }
      }
      return;
    }
    if (!["show", "play", "pause"].includes(state)) return;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (!event.results[i].isFinal) continue;
      const transcript = event.results[i][0].transcript;
      const action = spokenAction(transcript);
      if (action) {
        handleSpokenAction(action);
        return;
      }
      if (state !== "play") continue;
      const number = spokenTarget(transcript);
      if (number === null) continue;
      const index = targets.findIndex(target => target.label === number);
      if (index >= 0) selectTarget(index);
    }
  };
  recognition.onend = () => {
    if (voice !== recognition || !voiceActive) return;
    if (voiceListening && performance.now() - voiceStartedAt > 10000) voiceAttempts = 0;
    voiceListening = false;
    scheduleVoiceRestart(recognition);
  };
  recognition.onerror = event => {
    if (voice !== recognition) return;
    voiceListening = false;
    clearTimeout(voiceStartWatch);
    if (["not-allowed", "service-not-allowed", "language-not-supported", "aborted"].includes(event.error)) {
      voiceFailed();
      return;
    }
    if (event.error === "audio-capture" && voiceAttempts >= 3) {
      voiceFailed();
      return;
    }
    scheduleVoiceRestart(recognition);
  };
  try {
    voiceActive = true;
    recognition.start();
    watchVoiceStart(recognition);
    ui.voice.textContent = "Parar voz";
    ui.notice.textContent = "A pedir acesso ao microfone…";
  } catch (error) {
    voiceFailed();
  }
}

function voiceFailed() {
  stopVoice();
  mode = "mouse";
  const message = "Não foi possível usar o microfone. Verifica a permissão ou joga com rato.";
  if (state === "idle") ui.notice.textContent = message;
  else ui.status.textContent = message;
}
