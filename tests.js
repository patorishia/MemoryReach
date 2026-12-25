// Run with: node --test tests.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync(__dirname + "/sketch.js", "utf8");

function game() {
  const context = vm.createContext({ Math, Number, performance, loop() {}, noLoop() {} });
  vm.runInContext(source, context);
  vm.runInContext(`
    ui = Object.fromEntries(["score", "round", "time", "status", "camera",
      "mouse", "pause", "repeat", "voice", "home", "game", "notice", "back"].map(id => [id, {}]));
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

test("wrong input retries and success advances once", () => {
  const run = game();
  run("beginGame(); updateGame(4000, 4000); selectTarget(sequence[1])");
  assert.equal(run("state"), "fail");
  run("updateGame(1500, 5500)");
  assert.equal(run("state"), "show");
  assert.equal(run("round"), 1);
  run("updateGame(4000, 9500); for (const i of sequence) selectTarget(i)");
  assert.equal(run("state"), "success");
  assert.equal(run("score"), 1);
  run("selectTarget(0); updateGame(1500, 11000)");
  assert.equal(run("score"), 1);
  assert.equal(run("round"), 2);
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
