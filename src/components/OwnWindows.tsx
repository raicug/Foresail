import { AppWindow, ArrowBendUpLeft, CaretDown, ChatCircleDots, GitDiff, Minus, PushPin, Square, TerminalWindow, TreeStructure, X } from "@phosphor-icons/react";
import { AnimatePresence } from "motion/react";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { moveByBar } from "../lib/drag";
import { own, winOf } from "../lib/frames";
import { helpersIn } from "../lib/helpers";
import { native } from "../lib/native";
import { showSubagents, toggleTerminal, useHead, usePick, useStore } from "../lib/store";
import { closeWindow, frontWindow, keepOnTop, putBack, showChanges } from "../lib/windows";
import { ChangesPanel } from "./ChangesPanel";
import { Folder } from "./Prose";
import { SideChat } from "./SideChat";
import { SubagentsPanel } from "./SubagentsPanel";
import { RenameInput } from "./ThreadMenu";
import { ThreadView } from "./ThreadView";
import { TokenCounter } from "./Usage";
import { IconButton } from "./ui";

/** The chat whose own window this is in, if it isn't the main one. */
export const Own = createContext("");
export const useOwn = () => useContext(Own);

/** Every chat that has a window to itself. */
export function OwnWindows() {
  const ids = useStore((s) => s.windows);
  return ids.map((id) => {
    const root = own.get(id)?.document.getElementById("root");
    return root && createPortal(<Own.Provider value={id}><OwnWindow id={id} /></Own.Provider>, root, id);
  });
}

/** Something that covers a window goes in the one it was asked for in, and stays there. */
export function InFront({ when, children }: { when: boolean; children: ReactNode }) {
  const where = useRef<Window | null>(null);
  if (!when) where.current = null;
  else where.current ??= frontWindow();
  if (!when) return null;
  return where.current === window || where.current!.closed ? children : createPortal(children, where.current!.document.body);
}

function OwnWindow({ id }: { id: string }) {
  const thread = useHead(id);
  const { projects, agents, aside, subagents, terminals, shells, renaming, menu, changesIn } = usePick("projects", "agents", "aside", "subagents", "terminals", "shells", "renaming", "menu", "changesIn");
  const helpers = useStore((s) => helpersIn(s.threads.find((t) => t.id === id)?.items).length);
  const root = useRef<HTMLDivElement>(null);
  const project = projects.find((p) => p.id === thread?.projectId);

  useEffect(() => {
    const w = winOf(root.current);
    const keys = (e: KeyboardEvent) => {
      const at = e.target as Element;
      if (at.closest?.("dialog")) return;
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        if (key !== "j" && key !== "," && at.closest?.(".xterm")) return;
        if (key === "j") toggleTerminal(id);
        else if (key === "d") showChanges(id);
        else if (key === ",") useStore.setState({ settingsOpen: true, palette: false, menu: null });
        else if (key === "r" || key === "p") return e.preventDefault();
        else return;
        return e.preventDefault();
      }
      // Start typing anywhere and it lands in the message box.
      if (e.key.length === 1 && e.key !== " " && !e.altKey && !at.closest?.("input, textarea, select, .xterm, [role=menu], [role=dialog]")) w.document.querySelector<HTMLElement>("[data-asking] input, [data-composer] textarea")?.focus();
    };
    const context = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.("input, textarea, .xterm") && !w.getSelection()?.toString()) e.preventDefault();
    };
    w.addEventListener("keydown", keys);
    w.addEventListener("contextmenu", context);
    const still = moveByBar(w, () => native.chatWindow(id, "drag"), () => native.chatWindow(id, "maximize"));
    return () => {
      still();
      w.removeEventListener("keydown", keys);
      w.removeEventListener("contextmenu", context);
    };
  }, [id]);

  if (!thread) return null;
  const showing = subagents?.threadId === id;
  return (
    <div ref={root} className="relative flex h-full flex-col">
      <header data-bar className="flex h-[52px] shrink-0 items-center gap-1 pr-2 pl-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {renaming?.id === id && renaming.place === "title" ? <RenameInput thread={thread} className="h-8 w-full max-w-[420px] text-[15px] font-semibold" /> : (
            <h1 className="min-w-0">
              <button
                type="button" data-pull aria-haspopup="menu" aria-expanded={menu?.id === id && menu.place === "title"} title="Rename, pin, archive or delete"
                onClick={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  useStore.setState({ menu: { id, x: box.left, y: box.bottom + 4, place: "title" } });
                }}
                className="flex h-8 max-w-full items-center gap-1.5 rounded-md px-2 text-[15px] font-semibold transition-colors hover:bg-ink/8 aria-expanded:bg-ink/8"
              >
                <span className="truncate">{thread.title}</span>
                <CaretDown size={12} className="shrink-0 text-soft" />
              </button>
            </h1>
          )}
          <span className="hidden max-w-[40%] shrink-0 truncate text-sm text-soft min-[700px]:block">{project?.name}</span>
        </div>
        <TokenCounter thread={thread} />
        <IconButton label="Terminal (Ctrl+J)" aria-pressed={!!terminals[id]} className="relative" onClick={() => toggleTerminal(id)}>
          <TerminalWindow size={18} />
          {shells[id] && !terminals[id] && <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-add ring-2 ring-ground" />}
        </IconButton>
        {agents.some((a) => a.id === thread.agentId) && <IconButton label="Side chat" aria-pressed={aside === id} onClick={() => useStore.setState({ aside: aside === id ? null : id, ...(showing && { subagents: null }) })}><ChatCircleDots size={18} /></IconButton>}
        {(helpers > 0 || showing) && <IconButton label="Subagents" aria-pressed={showing} onClick={() => showSubagents(showing ? null : id)}><TreeStructure size={18} /></IconButton>}
        <IconButton label="Changes (Ctrl+D)" aria-pressed={changesIn.includes(id) && aside !== id && !showing} onClick={() => showChanges(id, aside === id || showing || undefined)}><GitDiff size={18} /></IconButton>
        <IconButton label={thread.onTop ? "Stop keeping on top" : "Keep on top of other windows"} aria-pressed={!!thread.onTop} onClick={() => keepOnTop(id, !thread.onTop)}><PushPin size={18} weight={thread.onTop ? "fill" : "regular"} /></IconButton>
        <IconButton label="Put back in the main window" onClick={() => putBack(id)}><ArrowBendUpLeft size={18} /></IconButton>
        <div className="ml-2 flex">
          <IconButton label="Minimize" onClick={() => native.chatWindow(id, "minimize")}><Minus size={16} /></IconButton>
          <IconButton label="Maximize" onClick={() => native.chatWindow(id, "maximize")}><Square size={14} /></IconButton>
          <IconButton label="Close window" onClick={() => closeWindow(id)}><X size={16} /></IconButton>
        </div>
      </header>
      <Folder.Provider value={thread.cwd}>
        <div className="flex min-h-0 flex-1">
          <div data-panes className="flex min-w-0 flex-1">
            <section data-pane={id} className="flex min-h-0 min-w-0 flex-1 flex-col"><ThreadView id={id} active split={false} /></section>
          </div>
          <AnimatePresence initial={false}>
            {aside === id ? <SideChat key="aside" thread={thread} /> : showing ? <SubagentsPanel key="subagents" thread={thread} /> : changesIn.includes(id) && <ChangesPanel key="changes" thread={thread} onClose={() => showChanges(id, false)} />}
          </AnimatePresence>
        </div>
      </Folder.Provider>
    </div>
  );
}

/** Beside a chat in the sidebar, when that's where it is. */
export const OwnMark = ({ id }: { id: string }) => (useStore((s) => s.windows.includes(id)) ? <AppWindow size={14} aria-label="In its own window" className="shrink-0 text-soft" /> : null);
