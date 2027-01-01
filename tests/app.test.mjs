import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { chat, claudeSays, commands, fresh, runner, rust, server, sleep, store, team, until, use, workflows } from "./app.mjs";

after(() => server.close());
const idle = () => !["working", "waiting"].includes(chat("c").status);
const kinds = (kind) => chat("c").items.filter((i) => i.kind === kind);
const starts = () => rust.calls.filter(([name]) => name === "agent_start").map(([, o]) => o);
const flag = (o, name) => o.args[o.args.indexOf(name) + 1];

test("reads a Claude turn", async () => {
  fresh();
  rust.agent = ({ say, exit }) => {
    say({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Edit", input: { file_path: "C:/p/a.ts" } }] } });
    say({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "done" }] } });
    say("not json");
    claudeSays(say, "All set.");
    exit();
  };
  runner.send("c", "go");
  await until(idle);
  assert.equal(chat("c").status, "idle");
  assert.deepEqual([kinds("tool")[0].label, kinds("tool")[0].detail, kinds("tool")[0].state], ["Edit", "a.ts", "done"]);
  assert.equal(kinds("text")[0].text, "All set.");
  assert.equal(chat("c").sessions.claude, "s1");
  assert.deepEqual(kinds("end")[0].tokens, { fresh: 10, reused: 5, written: 3 });
  assert.match(rust.alerts[0], /^Finished/);
});

test("reads a Codex turn", async () => {
  fresh({ agentId: "codex" });
  rust.agent = ({ say, exit }) => {
    say({ type: "thread.started", thread_id: "x1" });
    say({ type: "item.completed", item: { id: "0", type: "command_execution", command: "npm test", exit_code: 1, aggregated_output: "no", status: "completed" } });
    say({ type: "item.completed", item: { id: "1", type: "agent_message", text: "Tests fail." } });
    say({ type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 2 } });
    exit();
  };
  runner.send("c", "go");
  await until(idle);
  assert.deepEqual([kinds("tool")[0].state, kinds("text")[0].text, chat("c").sessions.codex], ["failed", "Tests fail.", "x1"]);
  assert.deepEqual(kinds("end")[0].tokens, { fresh: 6, reused: 4, written: 2 });
});

/** What Claude Code sends about its subagents. */
const subagents = (say) => ({
  start: (id, task, { background = false, inside = null } = {}) => {
    say({ type: "assistant", parent_tool_use_id: inside, message: { content: [{ type: "tool_use", id, name: "Agent", input: { description: task, prompt: `Do ${task}`, subagent_type: "general-purpose", run_in_background: background } }] } });
    if (background) say({ type: "system", subtype: "background_tasks_changed", tasks: [{ task_id: `t-${id}`, task_type: "local_agent" }] });
    say({ type: "system", subtype: "task_started", task_id: `t-${id}`, tool_use_id: id, description: task, is_backgrounded: background, task_type: "local_agent" });
    if (background) say({ type: "user", parent_tool_use_id: inside, message: { content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text: "Async agent launched successfully." }] }] }, tool_use_result: { status: "async_launched" } });
  },
  uses: (id, tool, name, input, output, failed) => {
    say({ type: "assistant", parent_tool_use_id: id, message: { content: [{ type: "tool_use", id: tool, name, input }] } });
    if (output !== undefined) say({ type: "user", parent_tool_use_id: id, message: { content: [{ type: "tool_result", tool_use_id: tool, content: output, is_error: failed }] } });
  },
  writes: (id, text) => say({ type: "assistant", parent_tool_use_id: id, message: { content: [{ type: "text", text }] } }),
  end: (id, status = "completed", inside = null, background = false) => {
    say({ type: "system", subtype: "task_notification", task_id: `t-${id}`, tool_use_id: id, status, summary: "Summed up.", usage: { duration_ms: 4000 } });
    if (background) say({ type: "system", subtype: "background_tasks_changed", tasks: [] });
    else say({ type: "user", parent_tool_use_id: inside, message: { content: [{ type: "tool_result", tool_use_id: id, content: "<notes>Summed up.", is_error: status !== "completed" }] } });
  },
});
const sent = (word) => rust.calls.filter(([name, o]) => name === "agent_write" && o.line.includes(word)).map(([, o]) => JSON.parse(o.line));

test("keeps what each subagent does with that subagent", async () => {
  fresh();
  rust.agent = ({ say, exit }) => {
    const c = subagents(say);
    c.start("a", "Look at the tests");
    c.uses("a", "x1", "Read", { file_path: "C:/p/a.ts" }, "code");
    c.start("b", "Fix one", { inside: "a" });
    c.uses("b", "x2", "Edit", { file_path: "C:/p/b.ts" }, "done");
    c.end("b", "completed", "a");
    c.writes("a", "They pass.");
    c.end("a");
    say({ type: "assistant", uuid: "r1", message: { content: [{ type: "text", text: "All good." }] } });
    say({ type: "result", subtype: "success", usage: { input_tokens: 1 }, model_usage_since_last_result: { x: { inputTokens: 10, cacheCreationInputTokens: 20, cacheReadInputTokens: 5, outputTokens: 7 } } });
    exit();
  };
  runner.send("c", "go");
  await until(idle);
  assert.equal(starts()[0].env.CLAUDE_CODE_FORWARD_SUBAGENT_TEXT, "1");
  assert.deepEqual(chat("c").items.map((i) => i.kind), ["user", "helper", "text", "end"]);
  const [a] = kinds("helper");
  assert.deepEqual([a.task, a.state, a.seconds, a.prompt], ["Look at the tests", "done", 4, "Do Look at the tests"]);
  assert.deepEqual(a.steps.map((s) => [s.kind, s.state]), [["tool", "done"], ["helper", "done"], ["text", undefined]]);
  assert.equal(a.reply, undefined, "it wrote its report itself");
  assert.deepEqual([a.steps[1].steps[0].detail, a.steps[1].reply], ["b.ts", "Summed up."]);
  assert.deepEqual(team.changedFiles(chat("c").items), ["b.ts"]);
  assert.deepEqual(kinds("end")[0].tokens, { fresh: 30, reused: 5, written: 7 }, "theirs count too");
});

test("stays open for a subagent in the background, and answers for it", async () => {
  fresh({ mode: "ask" });
  let go;
  rust.agent = ({ say, exit }) => {
    const c = subagents(say);
    c.start("a", "Long job", { background: true });
    claudeSays(say, "Started it.");
    say({ type: "control_request", request_id: "q1", request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "ls" }, agent_id: "t-a" } });
    say({ type: "control_request", request_id: "q2", request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "pwd" }, agent_id: "t-a" } });
    go = () => (c.writes("a", "Listed."), c.end("a", "completed", null, true), claudeSays(say, "It has finished."), setTimeout(exit, 20));
  };
  runner.send("c", "go");
  await until(() => kinds("ask").length === 2);
  assert.equal(chat("c").status, "waiting");
  assert.equal(rust.calls.filter(([n]) => n === "agent_finish").length, 0, "it can still be answered");
  assert.deepEqual([kinds("helper")[0].state, kinds("helper")[0].background, kinds("ask")[0].helper], ["running", true, "Long job"]);
  const { answerAsk } = await server.ssrLoadModule("/src/lib/adapters.ts");
  await answerAsk(runner.runOf("c"), "c", kinds("ask")[0], true);
  assert.equal(chat("c").status, "waiting", "the other one still wants to know");
  await answerAsk(runner.runOf("c"), "c", kinds("ask")[1], false);
  assert.equal(chat("c").status, "working");
  go();
  await until(idle);
  assert.deepEqual(kinds("text").map((i) => i.text), ["Started it.", "It has finished."]);
  assert.deepEqual([kinds("helper")[0].state, kinds("end").length, chat("c").status], ["done", 1, "idle"]);
});

test("hears what Claude makes of a subagent that ended while it was replying", async () => {
  fresh();
  rust.agent = ({ say, exit }) => {
    const c = subagents(say);
    c.start("a", "Quick job", { background: true });
    c.end("a", "stopped", null, true);
    claudeSays(say, "One.");
    setTimeout(() => (claudeSays(say, "Two."), setTimeout(exit, 20)), 50);
  };
  runner.send("c", "go");
  await until(idle);
  assert.deepEqual(kinds("text").map((i) => i.text), ["One.", "Two."]);
  assert.equal(kinds("helper")[0].state, "stopped");
});

test("stops one subagent, or all of them with the chat", async () => {
  fresh();
  rust.agent = ({ say }) => {
    subagents(say).start("a", "One");
    subagents(say).start("b", "Two");
  };
  runner.send("c", "go");
  await until(() => kinds("helper")[1]?.taskId);
  const { stopHelper } = await server.ssrLoadModule("/src/lib/adapters.ts");
  await stopHelper(runner.runOf("c"), kinds("helper")[0]);
  assert.deepEqual(sent("stop_task").map((m) => m.request.task_id), ["t-a"]);
  assert.equal(chat("c").status, "working");
  runner.stop("c");
  assert.deepEqual(kinds("helper").map((h) => h.state), ["stopped", "stopped"]);
});

test("reads what Codex's subagents do from their own files", async () => {
  fresh({ agentId: "codex" });
  const did = [{ kind: "tool", text: "Bash", input: { command: "cat a.txt" }, output: "hi", failed: false }, { kind: "helper", id: "n", text: "checker" }, { kind: "text", text: "It says hi." }];
  rust.helpers = { h: { name: "reader", state: "done", entries: did }, n: { name: "checker", state: "running", entries: [] } };
  rust.agent = ({ say, exit }) => {
    say({ type: "thread.started", thread_id: "x1" });
    const item = { id: "1", type: "collab_tool_call", tool: "spawn_agent", receiver_thread_ids: ["h"], prompt: null };
    say({ type: "item.started", item });
    say({ type: "item.completed", item: { ...item, status: "completed" } });
    say({ type: "item.completed", item: { id: "2", type: "agent_message", text: "Hi." } });
    say({ type: "turn.completed", usage: { input_tokens: 1, output_tokens: 1 } });
    exit();
  };
  runner.send("c", "go");
  await until(() => idle() && kinds("helper")[0]?.steps[1]?.state === "stopped");
  assert.equal(kinds("helper").length, 1);
  const [h] = kinds("helper");
  assert.deepEqual([h.task, h.state, h.steps.map((s) => s.label ?? s.task ?? s.text)], ["reader", "done", ["Run", "checker", "It says hi."]]);
});

test("says why an agent died", async () => {
  fresh();
  rust.agent = ({ exit }) => exit(3);
  runner.send("c", "go");
  await until(idle);
  assert.equal(chat("c").status, "failed");
  assert.match(kinds("error")[0].text, /exit code 3/);
});

test("stops an agent that was only just starting", async () => {
  fresh();
  let go;
  rust.starting = () => new Promise((r) => (go = r));
  runner.send("c", "go");
  await until(() => go);
  runner.stop("c");
  assert.equal(chat("c").status, "idle");
  go();
  await sleep(50);
  assert.equal(rust.alive.size, 0, "it kept running");
});

test("stops a command that was only just starting", async () => {
  fresh();
  let go;
  rust.starting = () => new Promise((r) => (go = r));
  runner.send("c", "!npm run dev");
  await until(() => go);
  runner.stopShell("c", kinds("shell")[0].id);
  go();
  await sleep(50);
  assert.equal(rust.alive.size, 0, "it kept running");
});

test("sends queued messages in order, and keeps them when stopped", async () => {
  fresh();
  rust.agent = ({ say, exit }) => (claudeSays(say, "ok"), exit());
  runner.send("c", "one");
  runner.send("c", "two");
  runner.send("c", "three");
  await until(() => idle() && kinds("end").length === 3);
  assert.deepEqual(kinds("user").map((i) => i.text), ["one", "two", "three"]);

  rust.agent = () => {};
  runner.send("c", "four");
  runner.send("c", "five");
  await until(() => rust.alive.size);
  runner.stop("c");
  assert.deepEqual(chat("c").queue.map((q) => q.text), ["five"]);
  rust.agent = ({ say, exit }) => (claudeSays(say, "ok"), exit());
  runner.sendQueued("c");
  await until(() => idle() && kinds("end").length === 5);
  assert.deepEqual([kinds("user").at(-1).text, chat("c").queue.length], ["five", 0]);
});

/** Plays a team. `check` gives each verdict in turn, and may change files. */
function crew(check) {
  let checks = 0;
  const heard = [];
  rust.agent = ({ say, exit, input }) => {
    const text = JSON.parse(input).message.content;
    heard.push(text);
    const end = (words) => (claudeSays(say, words), exit());
    if (/You are the checker/.test(text)) return end(check(checks++));
    if (/You are the planner/.test(text)) return end("The plan.");
    rust.files["by-command.ts"] = String(heard.length);
    end("Coded.");
  };
  return heard;
}

test("a team that ends well", async () => {
  fresh({ team: true });
  rust.files = { "mine.ts": "1" };
  const heard = crew(() => "Fine.\n[verdict: pass]");
  runner.send("c", "go");
  await until(idle);
  assert.equal(chat("c").status, "idle");
  assert.deepEqual(kinds("step").map((s) => [s.role, s.verdict]), [["plan", undefined], ["code", undefined], ["check", "pass"]]);
  assert.match(heard[2], /Files that changed:\n- by-command\.ts\n/, "the checker isn't told about files changed with commands");
  assert.equal(kinds("step")[2].changed, undefined);
  // Only the coder gets to use the tools that change files.
  const blocked = starts().map((o) => (o.args.includes("--disallowedTools") ? o.args.slice(o.args.indexOf("--disallowedTools")).includes("Write") : false));
  assert.deepEqual(blocked, [true, false, true]);
  assert.equal(flag(starts()[0], "--permission-mode"), "plan");
});

test("a team whose checker still finds problems hasn't finished", async () => {
  fresh({ team: true });
  crew(() => "Broken.\n[verdict: problems]");
  runner.send("c", "go");
  await until(idle);
  assert.equal(kinds("step").length, 5);
  assert.equal(chat("c").status, "failed");
  assert.match(kinds("error").at(-1).text, /still found problems/);
  assert.match(rust.alerts.at(-1), /^Failed: .*problems/);
});

test("a team that gets it right after a fix", async () => {
  fresh({ team: true });
  crew((n) => (n ? "[verdict: pass]" : "Broken.\n[verdict: problems]"));
  runner.send("c", "go");
  await until(idle);
  assert.equal(chat("c").status, "idle");
  assert.deepEqual(kinds("step").map((s) => s.verdict).filter(Boolean), ["problems", "pass"]);
});

for (const words of ["I couldn't run it.\n[verdict: unclear]", "Looks nice."])
  test(`a checker that can't tell: ${words.split("\n").at(-1)}`, async () => {
    fresh({ team: true });
    crew(() => words);
    runner.send("c", "go");
    await until(idle);
    assert.equal(kinds("step").at(-1).verdict, "unclear");
    assert.doesNotMatch(kinds("text").at(-1).text, /verdict/);
    assert.match(rust.alerts.at(-1), /checker couldn't tell/);
  });

test("shows what the checker changed itself", async () => {
  fresh({ team: true });
  crew(() => ((rust.files["sneaky.ts"] = "x"), "[verdict: pass]"));
  runner.send("c", "go");
  await until(idle);
  const step = kinds("step").at(-1);
  assert.deepEqual(step.changed, ["sneaky.ts"]);
  const { canUndo, savesFrom } = await server.ssrLoadModule("/src/lib/undo.ts");
  assert.ok(canUndo(chat("c"), step.id));
  assert.equal(savesFrom(chat("c").items, step.id).length, 1);
  // Its part is already in the message's own.
  assert.equal(savesFrom(chat("c").items, kinds("user")[0].id).length, 1);
});

/** Puts agy in some of the jobs, and has it reply with `say(words, args)`. */
function agyTeam(jobs, reply) {
  const { settings } = store.useStore.getState();
  store.useStore.setState({ settings: { ...settings, team: { ...settings.team, ...Object.fromEntries(jobs.map((j) => [j, { agentId: "gemini", model: "gemini-3-pro", effort: "" }])) } } });
  const others = rust.agent;
  rust.agent = (o) => {
    if (o.command !== "agy") return others(o);
    const { text, code = 0 } = reply(o.args.at(-1), o.args);
    if (text) text.split("\n").forEach((l) => o.say(l));
    o.exit(code);
  };
}

test("agy does every job in a team", async () => {
  fresh({ team: true, agentId: "gemini", mode: "edits" });
  let checks = 0;
  const heard = [];
  agyTeam(["plan", "code", "check"], (words, args) => {
    heard.push([words, args]);
    if (/^You are the checker/.test(words)) return { text: checks++ ? "Good.\n[verdict: pass]" : "Bad line 3.\n[verdict: problems]" };
    return { text: /planner in a team/.test(words) ? "The plan." : ((rust.files["a.ts"] = String(heard.length)), "Coded.") };
  });
  runner.send("c", "do it");
  await until(idle);
  assert.equal(chat("c").status, "idle");
  assert.deepEqual(kinds("step").map((s) => [s.role, s.verdict]), [["plan", undefined], ["code", undefined], ["check", "problems"], ["code", undefined], ["check", "pass"]]);
  assert.deepEqual(kinds("text").map((i) => i.text.trim()), ["The plan.", "Coded.", "Bad line 3.", "Coded.", "Good."]);
  // It remembers nothing between steps, so each one gets everything.
  assert.match(heard[1][0], /do it[^]*The plan\./);
  assert.match(heard[3][0], /do it[^]*The plan\.[^]*Bad line 3/);
  assert.match(heard[2][0], /- a\.ts/);
  assert.deepEqual(heard.map(([, a]) => a.includes("accept-edits")), [false, true, false, true, false]);
  assert.ok(heard.every(([, a]) => a.includes("gemini-3-pro")));
});

test("agy acp streams thinking, tools, permissions, resumes sessions, and reports errors", async () => {
  fresh({ agentId: "gemini", mode: "edits" });
  const sent = [];
  const startedArgs = [];
  const others = rust.agent;
  let turn = 0;
  rust.agent = (o) => {
    if (o.command !== "agy") return others(o);
    startedArgs.push(o.args);
    const curTurn = ++turn;
    const handle = (line) => {
      const m = JSON.parse(line);
      sent.push(m);
      if (m.method === "initialize") {
        o.say(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: 1 } }));
      } else if (m.method === "session/new") {
        o.say(JSON.stringify({
          jsonrpc: "2.0",
          id: m.id,
          result: {
            sessionId: "acp-123",
            configOptions: [
              { id: "mode", currentValue: "default" },
              { id: "model", currentValue: "gemini-4-neon" },
              { id: "thought_level", currentValue: "high" },
            ],
          },
        }));
      } else if (m.method === "session/resume") {
        o.say(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { sessionId: m.params.sessionId, configOptions: [{ id: "mode" }] } }));
      } else if (m.method === "session/set_config_option") {
        o.say(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: {} }));
      } else if (m.method === "session/prompt") {
        if (curTurn === 1) {
          o.say(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "acp-123", update: { sessionUpdate: "agent_thought_chunk", content: { type: "text", text: "Let me check a.ts." } } } }));
          o.say(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "acp-123", update: { sessionUpdate: "tool_call", toolCallId: "t1", name: "read_file", rawInput: { Path: "C:/p/a.ts" }, status: "in_progress" } } }));
          o.say(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "acp-123", update: { sessionUpdate: "tool_call_update", toolCallId: "t1", name: "read_file", rawInput: { Path: "C:/p/a.ts" }, rawOutput: { output: "hello" }, status: "completed" } } }));
          o.say(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "acp-123", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "Hi " } } } }));
          o.say(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "acp-123", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "there" } } } }));
          o.say(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "acp-123", update: { sessionUpdate: "usage_update", used: 500, size: 100000 } } }));
          o.say(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { stopReason: "end_turn", usage: { inputTokens: 100, cachedReadTokens: 20, outputTokens: 10 } } }));
          o.exit(0);
        } else {
          o.say(JSON.stringify({ jsonrpc: "2.0", id: m.id, error: { code: -32000, message: "Permission denied" } }));
          o.exit(0);
        }
      }
    };
    rust.onWrite = ({ run, line }) => {
      if (run === o.run) queueMicrotask(() => handle(line));
    };
    if (o.input) queueMicrotask(() => handle(o.input));
  };
  runner.send("c", "first");
  await until(idle);
  assert.equal(chat("c").status, "idle");
  assert.equal(startedArgs[0][0], "acp");
  assert.equal(chat("c").sessions.gemini, "acp-123");
  assert.deepEqual(chat("c").used.gemini, { fresh: 100, reused: 20, written: 10 });
  assert.deepEqual(chat("c").filled.gemini, { size: 500, room: 100000 });
  assert.equal(kinds("thinking").at(-1).text, "Let me check a.ts.");
  assert.equal(kinds("tool").length, 1);
  assert.deepEqual([kinds("tool")[0].label, kinds("tool")[0].detail, kinds("tool")[0].output, kinds("tool")[0].state], ["Read", "a.ts", "hello", "done"]);
  assert.equal(kinds("text").at(-1).text, "Hi there");
  assert.ok(sent.some((m) => m.method === "session/set_config_option" && m.params.configId === "mode" && m.params.value === "accept-edits"));

  runner.send("c", "second");
  await until(() => chat("c").status === "failed");
  assert.ok(sent.some((m) => m.method === "session/resume" && m.params.sessionId === "acp-123"));
  assert.match(kinds("error").at(-1).text, /Permission denied/);
});

test("agy codes for a Claude planner", async () => {
  fresh({ team: true });
  crew(() => "[verdict: pass]");
  agyTeam(["code"], () => ({ text: "Coded." }));
  runner.send("c", "do it");
  await until(idle);
  assert.deepEqual([chat("c").status, kinds("step").length], ["idle", 3]);
});

for (const [what, answer] of [["fails", { text: "half", code: 1 }], ["says nothing", {}]])
  test(`a team stops when agy ${what}`, async () => {
    fresh({ team: true });
    crew(() => "[verdict: pass]");
    agyTeam(["code"], () => answer);
    runner.send("c", "do it");
    await until(idle);
    assert.deepEqual([chat("c").status, kinds("step").length], ["failed", 2]);
  });

test("a team still works without snapshots", async () => {
  fresh({ team: true });
  const heard = crew(() => "[verdict: pass]");
  rust.snapshots.push = () => { throw new Error("too big"); };
  runner.send("c", "go");
  await until(idle);
  assert.equal(chat("c").status, "idle");
  assert.match(heard[2], /You are the checker/);
});

test("checks for updates as soon as the app opens", async () => {
  fresh();
  const { keepUpdated } = await server.ssrLoadModule("/src/lib/updates.ts");
  keepUpdated();
  // An agent from the test before this one can still be finishing.
  assert.deepEqual(rust.calls.flatMap(([name]) => (name.startsWith("update_") ? [name] : [])), ["update_check"]);
});

test("stops an agent that's gone quiet, but not one waiting for you or asleep", async () => {
  const minute = 60_000;
  fresh();
  let say;
  rust.agent = (o) => (say = o.say);
  runner.send("c", "go");
  await until(() => say);
  let now = Date.now();
  // Every half minute, as in the app.
  const pass = (minutes) => { for (const end = now + minutes * minute; now < end; ) runner.stopQuiet((now += 30_000)); };
  runner.stopQuiet(now);
  pass(29);
  assert.equal(chat("c").status, "working");
  runner.stopQuiet((now += 300 * minute));
  pass(29);
  assert.equal(chat("c").status, "working", "the computer only slept");
  say({ type: "control_request", request_id: "q", request: { subtype: "can_use_tool", tool_name: "Bash", input: { command: "ls" } } });
  await until(() => chat("c").status === "waiting");
  pass(90);
  assert.equal(chat("c").status, "waiting");
  store.patchThread("c", () => ({ status: "working" }));
  pass(31);
  assert.equal(chat("c").status, "failed");
  assert.match(kinds("error")[0].text, /30 minutes/);
  await until(() => /^Failed: It was stopped/.test(rust.alerts.at(-1)));
  assert.equal(rust.alive.size, 0);
});

test("finds words in messages", async () => {
  const { searchMessages } = await server.ssrLoadModule("/src/lib/search.ts");
  const said = (id, kind, text) => ({ id, kind, text });
  const chats = [
    { id: "a", items: [said("1", "user", "Fix the   Login page"), said("2", "text", "x".repeat(100) + " the login (page) works"), said("3", "tool", "login")] },
    { id: "b", items: [1, 2, 3, 4, 5].map((n) => said(String(n), "text", `login ${n}`)) },
  ];
  const ids = (q) => searchMessages(chats, q).map((h) => h.threadId + h.itemId);
  assert.deepEqual(ids("LOGIN"), ["a2", "a1", "b5", "b4", "b3"]);
  assert.deepEqual(ids("page fix"), ["a1"]);
  assert.deepEqual(ids("(page)"), ["a2"]);
  assert.deepEqual([ids("l"), ids("  "), ids("nowhere")], [[], [], []]);
  const [hit] = searchMessages(chats, "login");
  assert.equal(hit.text[1], "login");
  assert.match(hit.text[0], /^…x+ the $/);
});

test("keeps one version, apart from what undoing a message covers", async () => {
  const { keepVersion, versionsOf } = await server.ssrLoadModule("/src/lib/versions.ts");
  const { applyUndo, canUndo, savesFrom } = await server.ssrLoadModule("/src/lib/undo.ts");
  const save = { root: "C:/copy", before: "0", after: "1" };
  fresh({ cwd: "C:/copy", branch: "foresail/x", group: "g", items: [{ id: "u", kind: "user", text: "go", saves: [save] }] });
  const [one] = store.useStore.getState().threads;
  const projects = [{ id: "p", name: "harbor", path: "C:/p" }];
  store.useStore.setState({ projects, threads: [one, { ...one, id: "d", cwd: "C:/copy2" }, { ...one, id: "e", cwd: "C:/p", branch: "main" }] });
  assert.deepEqual(versionsOf("c", store.useStore.getState().threads, projects).map((t) => t.id), ["c", "d"]);

  rust.kept = { files: [], already: false, conflicts: ["a.ts"] };
  await assert.rejects(keepVersion("c", ["d"]), /Nothing was changed.*a\.ts/);
  assert.equal(chat("d").settled, false);

  rust.kept = { files: ["a.ts"], already: false, conflicts: [] };
  await keepVersion("c", ["d"]);
  const [kept] = kinds("kept");
  assert.deepEqual([kept.files, kept.project, chat("d").settled], [["a.ts"], "harbor", true]);
  assert.ok(canUndo(chat("c"), kept.id));
  assert.equal(savesFrom(chat("c").items, kept.id)[0].root, "C:/p");
  rust.undone = { turns: kept.saves, done: ["a.ts"], failed: [] };
  await applyUndo("c", kept.id, []);
  assert.equal(kinds("undo")[0].apart, true);
  assert.deepEqual(savesFrom(chat("c").items, "u"), [save], "undoing the message would reach into the project");
});

test("deletes many chats at once", async () => {
  fresh();
  const picture = (path) => [{ id: path, kind: "user", text: "x", files: [{ name: path, path, image: true }] }];
  const [one] = store.useStore.getState().threads;
  store.useStore.setState({
    view: { page: "thread", id: "b" },
    selecting: ["a", "b", "c"],
    threads: [{ ...one, id: "a", items: picture("own.png") }, { ...one, id: "b", group: "g", items: picture("shared.png") }, one, { ...one, id: "d", group: "g", items: picture("shared.png") }, { ...one, id: "e" }],
  });
  runner.send("c", "go");
  runner.send("c", "next");
  await until(() => rust.alive.size);
  runner.deleteThreads(["a", "b", "c", "missing"]);
  await sleep(50);
  const now = store.useStore.getState();
  assert.deepEqual([now.threads.map((t) => t.id), now.selecting, now.view.id], [["d", "e"], null, "d"]);
  assert.deepEqual([rust.alive.size, starts().length], [0, 1], "the one at work has to stop, and not go on with its queue");
  assert.deepEqual(rust.calls.filter(([n]) => /upload/.test(n)).map(([, a]) => a.paths), [["own.png"]]);
});

test("choosing chats with Ctrl and Shift", async () => {
  fresh();
  const { clickChat, stopSelecting, toggleAll } = await server.ssrLoadModule("/src/lib/select.ts");
  const order = () => ["1", "2", "3", "4", "5"];
  const click = (id, keys = {}) => (clickChat(id, { ctrlKey: false, metaKey: false, shiftKey: false, ...keys }, order), store.useStore.getState().selecting);
  assert.equal(click("1"), null);
  assert.equal(store.useStore.getState().view.id, "1");
  assert.deepEqual(click("2", { ctrlKey: true }), ["2"]);
  assert.deepEqual(click("4", { shiftKey: true }), ["2", "3", "4"]);
  assert.deepEqual(click("3"), ["2", "4"]);
  assert.deepEqual(click("1", { shiftKey: true }), ["2", "4", "1", "3"]);
  assert.equal(store.useStore.getState().view.id, "1", "choosing doesn't open chats");
  toggleAll(order());
  assert.equal(store.useStore.getState().selecting.length, 5);
  toggleAll(order());
  assert.deepEqual(store.useStore.getState().selecting, []);
  stopSelecting();
  assert.deepEqual(click("3", { shiftKey: true }), ["1", "2", "3"], "from the open chat");
  stopSelecting();
});

const type = (text, at = chat("c")) => {
  const [, name, rest] = /^\/(\S+)\s*([\s\S]*)$/.exec(text);
  return commands.commandsFor(store.useStore.getState().agents.find((a) => a.id === "claude"), "C:/p", at).find((c) => c.name === name).run(rest, []);
};
const asked = (o) => JSON.parse(o.input).message.content;
const goalRounds = (goalMaxRounds) => store.useStore.setState((s) => ({ settings: { ...s.settings, goalMaxRounds } }));

test("a goal goes on until it's done, after your own waiting messages", async () => {
  fresh();
  goalRounds(20);
  let turns = 0;
  rust.agent = ({ say, exit }) => (claudeSays(say, ++turns === 4 ? "All of it works.\n\n$stopgoal" : "I haven't written $stopgoal yet."), exit());
  runner.send("c", "first");
  type("/goal fix the build");
  await until(() => rust.alive.size);
  runner.send("c", "mine");
  await until(() => idle() && turns === 4);
  assert.deepEqual(kinds("user").map((i) => i.text), ["first", "/goal fix the build", "mine", "Carry on with the goal (round 2 of 20)"]);
  assert.deepEqual(kinds("text").slice(-2).map((i) => i.text), ["All of it works.", "The goal ended after 2 rounds."]);
  assert.match(asked(starts()[1]), /^fix the build\n[\s\S]*\$stopgoal/);
  assert.equal(chat("c").queue.length, 0);
});

test("a goal ends at its limit, when you stop it and when it fails", async () => {
  fresh();
  goalRounds(3);
  rust.agent = ({ say, exit }) => (claudeSays(say, "Not yet."), exit());
  type("/goal x");
  await until(() => idle() && kinds("end").length === 3);
  await sleep(30);
  assert.equal(starts().length, 3);
  assert.match(kinds("text").at(-1).text, /stopped after 3 rounds/);

  fresh();
  rust.agent = () => {};
  type("/goal x");
  await until(() => rust.alive.size);
  runner.stop("c");
  assert.equal(chat("c").queue.length, 0);

  fresh();
  let reply;
  rust.agent = (o) => (reply = o);
  type("/goal x");
  await until(() => reply);
  type("/goal stop");
  claudeSays(reply.say, "Not yet.");
  reply.exit();
  await until(idle);
  await sleep(30);
  assert.equal(starts().length, 1);

  fresh();
  rust.agent = ({ exit }) => exit(1);
  type("/goal x");
  await until(() => chat("c").status === "failed");
  await sleep(30);
  assert.equal(starts().length, 1);
});

test("editing a command sends what it stands for", async () => {
  fresh();
  goalRounds(20);
  rust.agent = ({ say, exit }) => (claudeSays(say, "Fine. \n$stopgoal"), exit());
  type("/review the parser");
  await until(() => idle() && kinds("end").length === 1);
  runner.editMessage("c", kinds("user")[0].id, "/review the lexer");
  await until(() => idle() && starts().length === 2 && kinds("end").length === 1);
  assert.match(asked(starts()[1]), /Focus on: the lexer/);
  assert.equal(kinds("user")[0].text, "/review the lexer");
});

test("a swarm is one chat with lots of subagents, whoever is in its team", async () => {
  fresh({ team: true });
  rust.agent = async ({ say, exit }) => {
    const s = subagents(say);
    for (let i = 0; i < 25; i++) s.start(`h${i}`, `Part ${i}`);
    for (let i = 0; i < 25; i++) s.end(`h${i}`);
    claudeSays(say, "All parts are done.");
    exit();
  };
  type("/swarm add dark mode with 25 subagents");
  assert.equal(store.useStore.getState().subagents.threadId, "c");
  await until(idle);
  assert.equal(starts().length, 1, "the team doesn't take turns on it");
  assert.match(asked(starts()[0]), /lots of subagents[\s\S]*The task: add dark mode with 25 subagents$/);
  assert.deepEqual([kinds("user")[0].text, kinds("helper").length, new Set(kinds("helper").map((h) => h.state)).size], ["/swarm add dark mode with 25 subagents", 25, 1]);
  const agy = { ...store.useStore.getState().agents[0], driver: "text" };
  assert.ok(!commands.commandsFor(agy, "C:/p", chat("c")).some((c) => c.name === "swarm"));
});

test("a swarm uses subagents and never subchats, even in a boss chat", async () => {
  for (const boss of [undefined, true]) {
    fresh({ boss });
    store.setSettings({ chatTools: true });
    const said = [];
    rust.agent = async ({ run, say, exit }) => {
      if (said.length < 2) said.push(await use(run, "start_subchat", { title: "One", task: "Do one" }));
      claudeSays(say, "Done.");
      exit();
    };
    type("/swarm tidy up");
    await until(() => idle() && said.length === 1);
    assert.match(asked(starts()[0]), /never start_subchat/);
    assert.match(said[0], /^ERROR The user asked for a swarm/);
    assert.equal(store.useStore.getState().threads.length, 1);
    // Only that turn is a swarm.
    runner.send("c", "now something else");
    await until(() => said.length > 1);
    assert.match(said[1], /^Started/);
    await until(() => store.useStore.getState().threads.every((t) => t.status === "idle" && !t.queue.length));
  }
});

test("shrinking a Codex chat leaves only the summary", async () => {
  fresh({ agentId: "codex" });
  let n = 0;
  const replies = ["The parser is in src/parse.ts.", "Fixed it.", "SUMMARY: the parser was fixed.", "Next done."];
  rust.filled = { x1: { size: 160_000, room: 258_400 }, x2: { size: 9_000, room: 258_400 } };
  rust.agent = ({ args, say, exit }) => {
    say({ type: "thread.started", thread_id: args.includes("resume") ? "x1" : n ? "x2" : "x1" });
    say({ type: "item.completed", item: { id: "0", type: "agent_message", text: replies[n++] } });
    say({ type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 0, output_tokens: 2 } });
    exit();
  };
  runner.send("c", "Where is the parser?");
  await until(idle);
  runner.send("c", "Fix it");
  await until(() => idle() && chat("c").filled?.codex);
  assert.deepEqual(chat("c").filled.codex, rust.filled.x1);
  // One sent in the meantime gets the short version as well.
  workflows.shrink("c");
  runner.send("c", "What's next?");
  await until(() => idle() && n === 4 && chat("c").filled?.codex);
  const [, , shrinking, after] = starts();
  assert.ok(shrinking.args.includes("x1") && /Your summary replaces it/.test(shrinking.input), "asked in the old session");
  assert.ok(!after.args.includes("resume"), "a new session");
  assert.match(after.input, /SUMMARY: the parser was fixed\.[\s\S]*What's next\?$/);
  assert.doesNotMatch(after.input, /src\/parse\.ts|Fix it|Your summary replaces it/);
  assert.deepEqual([chat("c").sessions.codex, chat("c").filled.codex.size, kinds("text").filter((i) => i.summary).length], ["x2", 9_000, 1]);
  // Going back to before the summary brings what it stood for back too.
  runner.editMessage("c", kinds("user")[1].id, "Explain it");
  await until(() => idle() && n === 5);
  assert.match(starts().at(-1).input, /src\/parse\.ts[\s\S]*Explain it$/);
  assert.doesNotMatch(starts().at(-1).input, /SUMMARY/);
});

test("a chat that couldn't be summed up stays whole", async () => {
  fresh({ agentId: "codex", sessions: { codex: "x1" }, items: [{ id: "u", kind: "user", text: "hello" }] });
  rust.agent = ({ say, exit }) => (say({ type: "turn.failed", error: { message: "No." } }), exit(1));
  workflows.shrink("c");
  await until(() => chat("c").status === "failed");
  assert.deepEqual([chat("c").sessions, kinds("text").length], [{ codex: "x1" }, 0]);
});

test("Claude shrinks a chat its own way, and says how full it is", async () => {
  fresh();
  const usage = { input_tokens: 2, cache_creation_input_tokens: 1_000, cache_read_input_tokens: 160_000, output_tokens: 5 };
  rust.agent = ({ say, exit }) => {
    say({ type: "system", subtype: "init", session_id: "s1" });
    say({ type: "assistant", uuid: "r1", message: { model: "big", usage, content: [{ type: "text", text: "Hi" }] } });
    say({ type: "assistant", parent_tool_use_id: "h", message: { model: "small", usage: { input_tokens: 7 }, content: [{ type: "text", text: "inside" }] } });
    say({ type: "result", subtype: "success", result: "Hi", usage, modelUsage: { small: { contextWindow: 5 }, big: { contextWindow: 1_000_000 } } });
    exit();
  };
  runner.send("c", "hi");
  await until(idle);
  assert.deepEqual(chat("c").filled, { claude: { size: 161_002, room: 1_000_000 } });
  rust.agent = ({ say, exit }) => {
    say({ type: "system", subtype: "init", session_id: "s1" });
    say({ type: "system", subtype: "compact_boundary" });
    say({ type: "result", subtype: "success", result: "", usage: {} });
    exit();
  };
  workflows.shrink("c");
  await until(() => idle() && starts().length === 2);
  assert.equal(asked(starts()[1]), "/compact");
  assert.deepEqual([chat("c").filled, chat("c").sessions], [{}, { claude: "s1" }]);
});

test("a swarm's subagents can use a cheaper model, and only a swarm's", async () => {
  fresh();
  const { settings } = store.useStore.getState();
  store.setSettings({ swarmModels: { claude: "haiku", codex: "gpt-small" } });
  rust.agent = ({ say, exit }) => (claudeSays(say, "Done."), exit());
  type("/swarm tidy up");
  await until(() => idle() && kinds("end").length === 1);
  runner.send("c", "thanks");
  await until(() => idle() && kinds("end").length === 2);
  assert.deepEqual(starts().map((s) => s.env?.CLAUDE_CODE_SUBAGENT_MODEL), ["haiku", undefined]);
  store.patchThread("c", () => ({ agentId: "codex" }));
  rust.agent = ({ say, exit }) => (say({ type: "thread.started", thread_id: "x" }), say({ type: "turn.completed", usage: {} }), exit());
  type("/swarm tidy up");
  await until(() => idle() && kinds("end").length === 3);
  assert.ok(starts()[2].args.includes("agents.default_subagent_model=gpt-small"));
  assert.match(starts()[2].input, /fork_turns/);
  store.setSettings({ swarmModels: settings.swarmModels });
});

test("a loop skips a turn while the agent is busy, and stops", async () => {
  fresh();
  rust.agent = () => {};
  type("/loop 1s check it");
  await until(() => starts().length === 1);
  await sleep(1100);
  assert.equal(chat("c").queue.length, 0);
  type("/loop stop");
  runner.stop("c");
  await sleep(1100);
  assert.equal(starts().length, 1);
  type("/loop 99999h never");
  assert.match(kinds("text").at(-1).text, /^Say how often/);
});

test("a fork carries on by itself, and a chat reads well as Markdown", async () => {
  fresh();
  rust.agent = ({ say, exit }) => (claudeSays(say, "Hello."), exit());
  runner.send("c", "hi");
  await until(() => idle() && kinds("end").length);
  type("/fork Other way");
  const copy = store.useStore.getState().threads[0];
  assert.deepEqual([copy.title, copy.items.length, copy.status], ["Other way", chat("c").items.length, "idle"]);
  runner.send(copy.id, "more");
  await until(() => starts().length === 2);
  assert.deepEqual([flag(starts()[1], "--resume"), flag(starts()[1], "--resume-session-at"), starts()[1].args.includes("--fork-session")], ["s1", "r1", true]);
  assert.equal(chat("c").sessions.claude, "s1");
  assert.equal(workflows.asMarkdown(chat("c")), "# Chat\n\n## You\n\nhi\n\n## Claude\n\nHello.\n");
});

test("an agent's own command wins over a stand-in, and none is listed twice", () => {
  fresh();
  const claude = store.useStore.getState().agents.find((a) => a.id === "claude");
  const codex = store.useStore.getState().agents.find((a) => a.id === "codex");
  store.useStore.setState({ commands: { "claude C:/p": ["compact", "review", "goal"].map((name) => ({ name, hint: "theirs" })) } });
  const names = commands.commandsFor(claude, "C:/p", chat("c"));
  assert.equal(new Set(names.map((c) => c.name)).size, names.length);
  assert.deepEqual(["compact", "review", "goal"].map((n) => !!names.find((c) => c.name === n).run), [false, false, true]);
  assert.ok(commands.commandsFor(codex, "C:/p", chat("c")).find((c) => c.name === "compact").run);
  store.useStore.setState({ commands: {} });
});

test("finds pictures on this PC, and nowhere else", async () => {
  const { pictureFile, readablePaths } = await server.ssrLoadModule("/src/lib/pictures.ts");
  const at = (src) => pictureFile(src, "C:\\p");
  assert.deepEqual(["E:/a/b.png", "file:///E:/a%20b/c.PNG", "./out/m.svg", "out/m.webp", "E:%5Ca%5Cb.jpg"].map(at), ["E:/a/b.png", "E:/a b/c.PNG", "C:/p/out/m.svg", "C:/p/out/m.webp", "E:/a/b.jpg"]);
  assert.deepEqual(["https://x.com/a.png", "//server/a.png", "\\\\server\\a.png", "file://server/a.png", "file:////server/a.png", "%5C%5Cserver/a.png", "javascript:a.png", "E:/a/secret.txt", ""].map(at), Array(9).fill(null));
  assert.equal(readablePaths("Look: ![Menu](E:\\my game\\.out\\_m.png) and ![x](a.png)"), "Look: ![Menu](<E:/my game/.out/_m.png>) and ![x](a.png)");
});

test("the changelog covers this version", async () => {
  const { RELEASES } = await server.ssrLoadModule("/src/lib/changelog.ts");
  const { version } = JSON.parse(readFileSync("package.json", "utf8"));
  assert.ok(RELEASES.some((r) => r.version === version), `CHANGELOG.md says nothing about ${version}`);
  for (const r of RELEASES) assert.ok(/^\d+\.\d+\.\d+$/.test(r.version) && /^\d{4}-\d\d-\d\d$/.test(r.date) && r.changes.length, `${r.version} isn't written like the others`);
});

// Last, because from here on the store is saved.
test("keeps queued messages when the app closes on a busy chat", async () => {
  fresh({ status: "working", queue: [{ text: "next" }, { text: "after that" }] });
  const { items, ...thread } = chat("c");
  rust.saved = { state: { threads: [thread], settings: { autoName: false } }, chats: { c: items } };
  await store.restore();
  assert.equal(chat("c").status, "idle");
  assert.deepEqual(chat("c").queue.map((q) => q.text), ["next", "after that"]);
  assert.equal(rust.alive.size, 0, "nothing is sent until you say so");
});
