import { inApp } from "./windows";
import { atWhen, duration } from "../components/ui";
import { lastCheck } from "./checks";
import { native } from "./native";
import { alertAbout, chime } from "./sound";
import { familyOf, go, threadById, useStore } from "./store";
import type { Thread } from "./types";

const short = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 160);

/** What it's waiting for, from the last thing that's still open. */
function wants({ items }: Thread) {
  const open = items.findLast((i) => (i.kind === "ask" || i.kind === "question") && i.state === "open");
  if (open?.kind === "question") return `Has a question: ${open.input.questions?.[0]?.question ?? "open the chat to see it"}`;
  if (open?.kind !== "ask") return "Needs you";
  if (open.tool === "TeamPlan" || open.tool === "ExitPlanMode") return "Has a plan ready for you to look over";
  if (open.label === "Run") return `Wants to run ${open.detail}`;
  if (open.label === "Edit" || open.label === "Write") return `Wants to change ${open.detail}`;
  return `Wants to use ${open.label}`;
}

/** What to say about a chat that just stopped working, if anything. */
function news(thread: Thread) {
  if (thread.status === "waiting") return wants(thread);
  if (thread.limited) return `Reached a usage limit. It carries on by itself ${atWhen(thread.limited.until)}`;
  if (thread.capped?.boss && thread.parentId) return "";
  if (thread.capped) return "Reached its token limit. Open the chat to let it carry on";
  const end = thread.items.findLast((i) => i.kind === "end");
  if (thread.status === "failed") {
    const error = thread.items.findLast((i) => i.kind === "error");
    return `Failed${error?.kind === "error" ? `: ${error.text}` : ""}`;
  }
  // You stopped it yourself, so you know.
  // The chat it did this for has heard, and says so itself when it's all done.
  const asked = thread.items.findLast((i) => i.kind === "user" && !i.steer);
  if (thread.status === "idle" && asked?.kind === "user" && asked.from && !asked.from.report) return "";
  // A boss isn't done while others are still at work for it.
  if (thread.boss && thread.status === "idle" && familyOf(thread.id).some((id) => id !== thread.id && /working|waiting/.test(threadById(id)!.status))) return "";
  if (thread.status !== "idle" || end?.kind !== "end" || end.stopped) return "";
  const step = thread.items.findLast((i) => i.kind === "step" || i.kind === "user");
  return `Finished in ${duration(end.seconds)}${step?.kind === "step" && step.verdict === "unclear" ? ", but the checker couldn't tell if it's right" : lastCheck(thread.items)?.state === "failed" ? ", but the project's checks fail" : ""}`;
}

/** Tells you when a chat finishes, fails or needs you. In the app itself a sound is enough. */
export async function connectAlerts() {
  await native.onOpenChat((id) => {
    if (threadById(id)) (useStore.setState({ settingsOpen: false, palette: false, menu: null }), go({ page: "thread", id }));
  });
  useStore.subscribe((now, before) => {
    if (now.threads === before.threads) return;
    for (const { id, status } of now.threads) {
      const was = before.threads.find((t) => t.id === id)?.status;
      if (status === was || status === "working" || (was !== "working" && was !== "waiting")) continue;
      // A message that was waiting its turn starts right away. Then it isn't finished yet.
      queueMicrotask(() => {
        const thread = threadById(id);
        const text = thread?.status === status && news(thread);
        if (!text) return;
        if (inApp()) chime();
        else alertAbout(id, short(thread.title), short(text));
      });
    }
  });
}
