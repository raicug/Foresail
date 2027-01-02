import assert from "node:assert/strict";
import { test } from "node:test";
import { answers, fresh, sleep, store } from "./app.mjs";

const { useStore, patchThread, setSettings } = store;

test("a chat that finishes or asks something makes a sound, and only shows an alert outside the app", async () => {
  fresh();
  const did = [];
  let inFront = true;
  document.hasFocus = () => inFront;
  answers.chime = () => void did.push("sound");
  answers.notify = ({ text }) => void did.push(text);
  let now = 10_000;
  const real = performance.now;
  performance.now = () => now;
  /** What happens when the chat goes from working to this. */
  const turns = async (status, items = [], later = 5000) => {
    now += later;
    did.length = 0;
    patchThread("c", () => ({ status: "working", items }));
    patchThread("c", () => ({ status }));
    await sleep(5);
    return [...did];
  };
  const end = [{ id: "e", kind: "end", seconds: 4 }];
  const question = [{ id: "q", kind: "question", state: "open", input: { questions: [{ question: "Which one?" }] } }];
  try {
    assert.deepEqual(await turns("idle", end), ["sound"]);
    assert.deepEqual(await turns("waiting", question), ["sound"]);
    assert.deepEqual(await turns("failed"), ["sound"]);
    // You stopped it yourself.
    assert.deepEqual(await turns("idle", [{ ...end[0], stopped: true }]), []);

    inFront = false;
    assert.deepEqual(await turns("waiting", question), ["sound", "Has a question: Which one?"]);
    // One right after another is heard once.
    assert.deepEqual(await turns("idle", end, 200), ["Finished in 4s"]);

    setSettings({ sound: false });
    assert.deepEqual(await turns("idle", end), ["Finished in 4s"]);
    inFront = true;
    assert.deepEqual(await turns("idle", end), []);
  } finally {
    performance.now = real;
    setSettings({ sound: true });
  }
});
