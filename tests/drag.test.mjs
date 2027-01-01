import assert from "node:assert/strict";
import { test } from "node:test";
import { server } from "./app.mjs";

const { grabs, moveByBar } = await server.ssrLoadModule("/src/lib/drag.ts");

/** Something inside other things, each only as much as the selectors ask about. */
const at = (...names) => ({
  nodeType: 1,
  sent: [],
  matches: (s) => s.split(", ").includes(names[0]),
  closest: (s) => (names.some((n) => s.split(", ").includes(n)) ? {} : null),
  dispatchEvent(e) { this.sent.push(e.type); },
});

test("the window can be grabbed by its bar, its name, and around a dialog", () => {
  assert.equal(grabs(at("span", "[data-bar]"), 20), "now");
  assert.equal(grabs(at("span", "button", "[data-pull]", "[data-bar]"), 20), "pulled");
  assert.equal(grabs(at("dialog"), 20), "cover");
  assert.equal(grabs(at("[data-cover]"), 20), "cover");
  // Buttons, a name being typed, menus, and anything lower down.
  assert.equal(grabs(at("svg", "button", "[data-bar]"), 20), "");
  assert.equal(grabs(at("input", "[data-bar]"), 20), "");
  assert.equal(grabs(at("p", "[popover]", "[data-bar]"), 20), "");
  assert.equal(grabs(at("h2", "dialog"), 20), "");
  assert.equal(grabs(at("dialog"), 400), "");
});

test("a pull moves the window, and a click still does what it did", () => {
  globalThis.PointerEvent ??= class { constructor(type) { this.type = type; } };
  const on = {};
  const did = [];
  const stop = moveByBar({ addEventListener: (n, f) => (on[n] = f), removeEventListener: (n) => delete on[n] }, () => did.push("move"), () => did.push("maximize"));
  const fire = (name, target, more = {}) => {
    const e = { isTrusted: true, button: 0, buttons: 1, clientX: 100, clientY: 20, detail: 1, target, stopped: false, preventDefault() {}, stopPropagation() { this.stopped = true; }, ...more };
    on[name](e);
    return e.stopped;
  };
  const press = (target, more) => [fire("pointerdown", target, more), fire("mousedown", target, more)][0];

  const bar = at("header", "[data-bar]");
  press(bar);
  press(bar, { detail: 2 });
  press(bar, { detail: 3 });
  press(bar, { button: 2 });
  assert.deepEqual(did.splice(0), ["move", "maximize", "move"]);

  const name = at("button", "[data-pull]", "[data-bar]");
  press(name);
  fire("mousemove", name, { clientX: 102 });
  fire("mouseup", name);
  assert.equal(fire("click", name), false);
  assert.deepEqual(did, []);
  press(name);
  fire("mousemove", name, { clientX: 110 });
  fire("mouseup", name);
  assert.equal(fire("click", name), true);
  assert.deepEqual(did.splice(0), ["move"]);

  // Around a dialog, only a click closes it.
  const around = at("dialog");
  assert.equal(press(around), true);
  fire("mousemove", around, { clientX: 110 });
  fire("mouseup", around);
  assert.deepEqual([did.splice(0), around.sent], [["move"], []]);
  press(around);
  fire("mouseup", around);
  assert.deepEqual([did, around.sent], [[], ["pointerdown"]]);
  stop();
  assert.deepEqual(on, {});
});
