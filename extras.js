// Local scores and short, synthesized UI sound effects. No audio files required.
const MemoryExtras = (() => {
  const SETTINGS_KEY = "memoryreach.settings.v1";
  const SCORES_KEY = "memoryreach.scores.v1";
  let settings = { volume: 60, muted: false, name: "Jogador" };
  let scores = [];
  let session = null;
  let audio;
  let ready = false;

  function read(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value ? JSON.parse(value) : fallback;
    } catch (error) { return fallback; }
  }

  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (error) { /* Memory-only fallback. */ }
  }

  function cleanSettings(value) {
    const data = value && typeof value === "object" ? value : {};
    return {
      volume: Number.isFinite(data.volume) ? Math.max(0, Math.min(100, data.volume)) : 60,
      muted: data.muted === true,
      name: typeof data.name === "string" && data.name.trim() ? data.name.trim().slice(0, 20) : "Jogador"
    };
  }

  function rank(entries) {
    if (!Array.isArray(entries)) return [];
    return entries.filter(item => item && typeof item.id === "string" &&
      Number.isFinite(item.score) && item.score > 0 &&
      Number.isFinite(item.time) && item.time >= 0)
      .sort((a, b) => b.score - a.score || a.time - b.time)
      .slice(0, 10);
  }

  function begin() {
    session = {
      id: Date.now() + "-" + Math.random().toString(36).slice(2),
      name: settings.name
    };
  }

  function getName() { return settings.name; }

  function record(score, time) {
    if (!session || score <= 0) return;
    scores = rank([
      ...scores.filter(item => item.id !== session.id),
      { id: session.id, name: session.name, score, time }
    ]);
    write(SCORES_KEY, scores);
  }

  function unlock() {
    if (typeof window === "undefined") return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      if (!audio) audio = new Audio();
      if (audio.state === "suspended") audio.resume().catch(() => {});
    } catch (error) { /* Audio is optional. */ }
  }

  function effect(kind, label = 1) {
    if (!audio || audio.state !== "running" || settings.muted || !settings.volume) return;
    const tones = {
      preview: [[340 + Math.max(1, Math.min(6, label)) * 55, 0, .13]],
      hit: [[660, 0, .09]],
      success: [[620, 0, .12], [830, .1, .18]],
      fail: [[210, 0, .2]],
      control: [[440, 0, .07]]
    };
    for (const [frequency, offset, duration] of tones[kind] || []) {
      try {
        const oscillator = audio.createOscillator();
        const gain = audio.createGain();
        const start = audio.currentTime + offset;
        const level = .15 * settings.volume / 100;
        oscillator.type = kind === "fail" ? "triangle" : "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(level, start + .012);
        gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
        oscillator.connect(gain);
        gain.connect(audio.destination);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(start);
        oscillator.stop(start + duration + .01);
      } catch (error) { /* Gameplay continues without sound. */ }
    }
  }

  function renderScores() {
    const body = document.getElementById("scores-body");
    body.replaceChildren();
    document.getElementById("scores-table").hidden = !scores.length;
    document.getElementById("scores-empty").hidden = !!scores.length;
    scores.forEach((entry, index) => {
      const row = document.createElement("tr");
      for (const value of [index + 1, entry.name || "Jogador", entry.score, (entry.time / 1000).toFixed(1) + " s"]) {
        const cell = document.createElement("td");
        cell.textContent = String(value);
        row.appendChild(cell);
      }
      body.appendChild(row);
    });
  }

  function setup(onPanelOpen, onPanelClose) {
    if (ready) return;
    ready = true;
    settings = cleanSettings(read(SETTINGS_KEY, {}));
    scores = rank(read(SCORES_KEY, []));
    const volume = document.getElementById("volume");
    const value = document.getElementById("volume-value");
    const mute = document.getElementById("mute");
    const name = document.getElementById("player-name");
    volume.value = settings.volume;
    value.textContent = settings.volume + "%";
    mute.checked = settings.muted;
    name.value = settings.name === "Jogador" ? "" : settings.name;
    volume.addEventListener("input", () => {
      settings.volume = Number(volume.value);
      value.textContent = settings.volume + "%";
      write(SETTINGS_KEY, settings);
    });
    mute.addEventListener("change", () => {
      settings.muted = mute.checked;
      write(SETTINGS_KEY, settings);
    });
    name.addEventListener("input", () => name.setCustomValidity(""));
    document.getElementById("name-form").addEventListener("submit", event => {
      event.preventDefault();
      const entered = name.value.trim().slice(0, 20);
      if (!entered) {
        name.setCustomValidity("Escreve o teu nome.");
        name.reportValidity();
        return;
      }
      settings.name = entered;
      write(SETTINGS_KEY, settings);
      document.getElementById("welcome").hidden = true;
      document.getElementById("home").hidden = false;
      document.getElementById("camera").focus();
    });
    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("keydown", unlock, true);
    document.getElementById("test-sound").addEventListener("click", () => {
      unlock();
      effect("control");
    });
    document.querySelectorAll("[data-panel]").forEach(button => button.addEventListener("click", () => {
      onPanelOpen();
      if (button.dataset.panel === "scores") renderScores();
      document.getElementById(button.dataset.panel + "-panel").showModal();
    }));
    document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => {
      button.closest("dialog").close();
    }));
    document.querySelectorAll("dialog.panel").forEach(panel => panel.addEventListener("close", onPanelClose));
  }

  return { setup, begin, record, effect, rank, cleanSettings, getName };
})();

if (typeof module !== "undefined" && module.exports) module.exports = MemoryExtras;
