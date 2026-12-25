// Run with: node --test tests.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(__dirname + "/sketch.js", "utf8");

function game() {
  const context = vm.createContext({ Math, Number, performance, clearTimeout, loop() {}, noLoop() {} });
  vm.runInContext(source, context);
  vm.runInContext(`
    ui = Object.fromEntries(["score", "round", "time", "status", "camera",
      "mouse", "pause", "repeat", "voice", "home", "game", "notice", "back", "results",
      "result-name", "result-score", "result-rounds", "result-time"].map(id => [id, {}]));
  `, context);
  return expression => vm.runInContext(expression, context);
}

test("all levels produce separated targets and a complete sequence", () => {
  const run = game();
  for (let level = 1; level <= 12; level++) {
    run("round = " + level + "; makeRound()");
    assert.equal(run("targets.length"), Math.min(level + 2, 6));
    assert.equal(run("new Set(sequence).size"), run("targets.length"));
    assert.equal(run("targets.every((a, i) => targets.every((b, j) => i === j || Math.hypot(a.x-b.x, a.y-b.y) > 2*RADIUS))"), true);
  }
});

test("pause preserves the presentation position", () => {
  const run = game();
  run("beginGame(); updateGame(300, 300); togglePause(); updateGame(100, 400)");
  assert.equal(run("state"), "pause");
  assert.equal(run("phaseMs"), 300);
  run("togglePause()");
  assert.equal(run("state"), "show");
  assert.equal(run("phaseMs"), 300);
  run("updateGame(4000, 4400)");
  assert.equal(run("state"), "play");
});

test("wrong input ends the game and success advances once", () => {
  const run = game();
  run("beginGame(); updateGame(4000, 4000); selectTarget(sequence[1])");
  assert.equal(run("state"), "fail");
  run("updateGame(1500, 5500)");
  assert.equal(run("state"), "over");
  assert.equal(run("ui.results.hidden"), false);
  assert.equal(run("round"), 1);
  run("beginGame(); updateGame(4000, 9500); for (const i of sequence) selectTarget(i)");
  assert.equal(run("state"), "success");
  assert.equal(run("score"), 1);
  run("selectTarget(0); updateGame(1500, 11000)");
  assert.equal(run("score"), 1);
  assert.equal(run("round"), 2);
});

test("final screen includes the completed score and attempt time", () => {
  const run = game();
  run("beginGame(); updateGame(4000, 4000); playMs = 2000; for (const i of sequence) selectTarget(i)");
  run("updateGame(1500, 5500); updateGame(6000, 11500); playMs = 500; selectTarget(sequence[1]); updateGame(1500, 13000)");
  assert.equal(run("state"), "over");
  assert.equal(run('ui["result-score"].textContent'), 1);
  assert.equal(run('ui["result-time"].textContent'), "2.5 s");
});

test("stale tracking cannot select a target", () => {
  const run = game();
  run(`beginGame(); updateGame(4000, 4000); mode = "camera";
    rawFinger = {x: targets[sequence[0]].x, y: targets[sequence[0]].y};
    fingerSeen = 1; updateGame(100, 1000);`);
  assert.equal(run("step"), 0);
  assert.equal(run("finger"), null);
});

test("hand selection requires sustained dwell", () => {
  const run = game();
  run(`beginGame(); updateGame(4000, 4000); mode = "camera";
    rawFinger = {x: targets[sequence[0]].x, y: targets[sequence[0]].y};
    fingerSeen = 5000; updateGame(100, 5000); updateGame(100, 5100);`);
  assert.equal(run("step"), 0);
  run("updateGame(100, 5200); updateGame(100, 5300)");
  assert.equal(run("step"), 1);
});

test("Portuguese voice commands identify one target", () => {
  const run = game();
  for (const [command, expected] of [
    ["um", 1], ["uma", 1], ["dois", 2], ["peça três", 3],
    ["número 4", 4], ["alvo cinco", 5], ["selecionar círculo seis", 6]
  ]) {
    assert.equal(run("spokenTarget(" + JSON.stringify(command) + ")"), expected);
  }
  for (const command of ["começar", "dois três", "sete", "alvo 9", ""]) {
    assert.equal(run("spokenTarget(" + JSON.stringify(command) + ")"), null);
  }
});

test("voice actions pause, resume and repeat without toggling incorrectly", () => {
  const run = game();
  assert.equal(run('spokenAction("Pausar.")'), "pause");
  assert.equal(run('spokenAction("continuar")'), "resume");
  assert.equal(run('spokenAction("repetir")'), "repeat");
  assert.equal(run('spokenAction("aumentar volume")'), null);
  run('beginGame(); updateGame(300, 300); handleSpokenAction("pause"); handleSpokenAction("pause")');
  assert.equal(run("state"), "pause");
  run('handleSpokenAction("resume")');
  assert.equal(run("state"), "show");
  assert.equal(run("phaseMs"), 300);
  run('handleSpokenAction("pause"); handleSpokenAction("repeat")');
  assert.equal(run("state"), "show");
  assert.equal(run("phaseMs"), 0);
});

test("voice selects final results only during play", () => {
  class Recognition {
    start() {}
    stop() {}
  }
  const context = vm.createContext({
    Math, Number, performance, clearTimeout, setTimeout,
    window: { SpeechRecognition: Recognition }, loop() {}, noLoop() {}
  });
  vm.runInContext(source, context);
  vm.runInContext(`
    ui = Object.fromEntries(["score", "round", "time", "status", "camera",
      "mouse", "pause", "repeat", "voice", "home", "game", "notice", "back", "results"]
      .map(id => [id, {}]));
    toggleVoice();
    voice.onstart();
    function say(label, final) {
      const result = Object.assign([{transcript: String(label)}], {isFinal: final});
      voice.onresult({resultIndex: 0, results: [result]});
    }
    say("começar", false);
  `, context);
  assert.equal(vm.runInContext("state", context), "idle");
  vm.runInContext(`
    say("Começar.", true);
    say(targets[sequence[0]].label, true);
  `, context);
  assert.equal(vm.runInContext("step", context), 0);
  vm.runInContext("updateGame(4000, 4000); say(targets[sequence[0]].label, false)", context);
  assert.equal(vm.runInContext("step", context), 0);
  vm.runInContext("say(targets[sequence[0]].label, true)", context);
  assert.equal(vm.runInContext("step", context), 1);
});

test("voice reconnects after silence and network errors, and stops on denial", () => {
  const timers = new Map();
  let nextId = 0;
  class Recognition {
    constructor() { this.starts = 0; }
    start() { this.starts++; }
    stop() {}
    abort() {}
  }
  const context = vm.createContext({
    Math, Number, performance, window: { SpeechRecognition: Recognition },
    setTimeout(fn, delay) {
      const id = ++nextId;
      timers.set(id, { fn, delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    loop() {}, noLoop() {}
  });
  vm.runInContext(source, context);
  vm.runInContext(`
    ui = Object.fromEntries(["score", "round", "time", "status", "camera",
      "mouse", "pause", "repeat", "voice", "home", "game", "notice", "back"]
      .map(id => [id, {}]));
    toggleVoice();
    const session = voice;
    session.onstart();
    session.onerror({error: "no-speech"});
    session.onend();
  `, context);
  assert.equal(timers.size, 1);
  const retry = [...timers.entries()][0];
  timers.delete(retry[0]);
  retry[1].fn();
  assert.equal(vm.runInContext("session.starts", context), 2);
  vm.runInContext('session.onstart(); session.onerror({error: "network"}); session.onend()', context);
  assert.equal(timers.size, 1);
  vm.runInContext('session.onerror({error: "not-allowed"})', context);
  assert.equal(timers.size, 0);
  assert.equal(vm.runInContext("voiceActive", context), false);
});

test("scores rank by points then time and update one entry per game", () => {
  const storage = new Map();
  const context = vm.createContext({
    module: { exports: {} },
    localStorage: {
      getItem(key) { return storage.get(key) || null; },
      setItem(key, value) { storage.set(key, value); }
    }
  });
  vm.runInContext(fs.readFileSync(__dirname + "/extras.js", "utf8"), context);
  const extras = context.module.exports;
  extras.begin();
  extras.record(1, 2000);
  extras.record(2, 4000);
  const saved = JSON.parse(storage.get("memoryreach.scores.v1"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].score, 2);
  const ranked = extras.rank([
    { id: "a", score: 2, time: 5000 },
    { id: "b", score: 2, time: 3000 },
    { id: "c", score: 3, time: 9000 }
  ]);
  assert.deepEqual(Array.from(ranked, entry => entry.id), ["c", "b", "a"]);
});

test("sound settings are bounded and tolerate missing storage data", () => {
  const extras = require("./extras.js");
  assert.equal(extras.cleanSettings({ volume: 180 }).volume, 100);
  assert.equal(extras.cleanSettings({ volume: -1 }).volume, 0);
  assert.equal(extras.cleanSettings(null).volume, 60);
  assert.equal(extras.cleanSettings({ name: "   " }).name, "Jogador");
});
