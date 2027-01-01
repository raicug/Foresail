import { OwnMark } from "./OwnWindows";
import { Archive, ArrowClockwise, CaretRight, Check, CheckSquare, DotsThree, Folder, FolderOpen, FolderPlus, GearSix, MagnifyingGlass, Minus, Moon, NotePencil, Plugs, Plus, SidebarSimple, Stack, Sun, X } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { memo, useEffect, useLayoutEffect, useMemo, useReducer, useState } from "react";
import { createPortal } from "react-dom";
import logo from "../assets/logo.svg";
import { isSpaceFolder, layoutSidebar, newChatIn, newFolder, patchFolder, ROW, spaceAround, startDrag, type Entry } from "../lib/folders";
import { clickChat, startSelecting, stopSelecting, toggleAll } from "../lib/select";
import { familyOf, go, panesOf, patchThread, useStore, usePick, useHeads } from "../lib/store";
import type { Head } from "../lib/types";
import { relaunch } from "../lib/updates";
import { SLIDE } from "./LeadWire";
import { openSettings } from "./Settings";
import { FolderNameInput, RenameInput } from "./ThreadMenu";
import { UsageMeters } from "./Usage";
import { isStale } from "../lib/limits";
import { ago, Button, IconButton, when, WorkingText } from "./ui";

/** Where wires plug in. Chats in a folder sit a step further in, and their wires reach that much further. */
const PLUG = 38;
const STEP = 16;
const TURN = 10;
/** Folders start at the far left, so they stand out from chats. The wires pass behind them. */
const FOLDER = 8;
const edge = (depth = 0) => PLUG + depth * STEP + 4;

export function Status({ thread }: { thread: Head }) {
  if (thread.status === "working") return <WorkingText />;
  if (thread.status === "waiting") return <span className="rounded bg-accent px-1.5 py-px font-medium text-on-accent">Needs you</span>;
  if (thread.limited) return <span className="font-medium text-ink" title="Reached a usage limit">{isStale(thread.limited) ? "Limit reset" : `Waits until ${when(thread.limited.until)}`}</span>;
  if (thread.status === "failed") return <span className="font-medium text-cut">Failed</span>;
  if (thread.unread) return <span className="font-medium text-ink">New reply</span>;
  return <span className="text-soft">{ago(thread.updatedAt)}</span>;
}

/** Every chat that shows in the sidebar, from the top. */
const rowsInOrder = () => [...document.querySelectorAll<HTMLElement>("[data-threads] [data-row]")].map((r) => r.dataset.row!);

function Tick({ on }: { on: boolean | "some" }) {
  return (
    <span aria-hidden className={`grid size-[18px] shrink-0 place-items-center rounded-[5px] ring-inset ${on ? "bg-accent text-on-accent" : "ring-[1.5px] ring-soft/70"}`}>
      {on === "some" ? <Minus size={12} weight="bold" /> : on && <Check size={12} weight="bold" />}
    </span>
  );
}

/** Chooses everything in a folder, or in the archive. */
function TickAll({ label, ids, className }: { label: string; ids: string[]; className: string }) {
  const count = useStore((s) => ids.filter((id) => s.selecting?.includes(id)).length);
  return (
    <button type="button" role="checkbox" aria-label={label} aria-checked={!count ? false : count === ids.length ? true : "mixed"} onClick={() => toggleAll(ids)} className={`absolute grid size-[34px] place-items-center rounded-lg hover:bg-ink/10 ${className}`}>
      <Tick on={!count ? false : count === ids.length ? true : "some"} />
    </button>
  );
}

/** What the pointer rests on says the rest: which agent, and where. `tick` only makes it draw again, so how long ago stays right. */
const Row = memo(function Row({ thread, agent, project, selected, depth, kids, news }: { thread: Head; agent?: string; project?: string; selected: boolean; depth: number; /** How many chats are under it, and the one of those to say something about while they're tucked away. */ kids: number; news?: Head; tick: number }) {
  const renaming = useStore((s) => s.renaming?.id === thread.id && s.renaming.place === "row");
  const menu = useStore((s) => s.menu?.id === thread.id && s.menu.place === "row");
  const openMenu = (x: number, y: number) => useStore.setState({ menu: { id: thread.id, x, y, place: "row" } });
  const choosing = useStore((s) => !!s.selecting);
  const chosen = useStore((s) => !!s.selecting?.includes(thread.id));
  const loud = selected || thread.unread || thread.status === "waiting";
  return (
    <div style={{ height: ROW, paddingLeft: thread.settled ? 8 : edge(depth) }} className="pr-2">
      <div data-row={thread.id} data-menu={menu || undefined} onContextMenu={(e) => (e.preventDefault(), openMenu(e.clientX, e.clientY))} onPointerDown={(e) => !thread.settled && !renaming && !choosing && startDrag(e, "thread", thread.id, thread.title)} className="group relative h-[34px]">
        {renaming ? (
          <RenameInput thread={thread} className="h-[34px] w-full text-sm font-medium" />
        ) : (
          <>
            <button
              type="button"
              aria-labelledby={`row-${thread.id}`}
              title={[thread.title, [agent, project].filter(Boolean).join(" in ")].filter(Boolean).join("\n")}
              {...(choosing && { role: "checkbox", "aria-checked": chosen })}
              aria-current={(!choosing && selected) || undefined}
              onClick={(e) => clickChat(thread.id, e, rowsInOrder)}
              onKeyDown={(e) => {
                if (choosing) return;
                if (e.key === "Delete") useStore.setState({ deleting: familyOf(thread.id) });
                else if (e.key === "F2") useStore.setState({ renaming: { id: thread.id, place: "row" } });
              }}
              className="block h-full w-full rounded-lg transition-colors group-hover:bg-ink/6 group-data-menu:bg-ink/6 aria-checked:bg-ink/8 aria-[current]:bg-raised"
            />
            {/* On top of the button, so the arrow can sit right after the name and still be a button of its own. */}
            <div className="pointer-events-none absolute inset-0 flex items-center gap-2 px-2.5 text-left text-sm">
              <span id={`row-${thread.id}`} className={`min-w-0 truncate ${loud ? "font-semibold" : ""}`}>{thread.title}</span>
              {kids > 0 && <button type="button" aria-expanded={!thread.folded} aria-label={`Subchats of ${thread.title}`} title={thread.folded ? "Show subchats" : "Hide subchats"} onClick={() => patchThread(thread.id, () => ({ folded: !thread.folded }))} className="pointer-events-auto -mx-1 grid size-6 shrink-0 place-items-center rounded-md text-soft hover:bg-ink/10 hover:text-ink"><CaretRight size={11} weight="bold" className={`transition-transform ${thread.folded ? "" : "rotate-90"}`} /></button>}
              <OwnMark id={thread.id} />
              <span className="flex-1" />
              {/* Chats in split view share a title, so the agent tells them apart. */}
              {thread.group && agent && <span className="max-w-20 shrink-0 truncate text-[13px] text-soft">{agent}</span>}
              <span className={`shrink-0 text-[13px] tabular-nums ${choosing ? "" : "group-hover:opacity-0 group-focus-within:opacity-0 group-data-menu:opacity-0"}`}>{news ? <Status thread={news} /> : thread.folded && kids && thread.status === "idle" && !thread.unread && !thread.limited ? kids : <Status thread={thread} />}</span>
              {choosing && <Tick on={chosen} />}
            </div>
            {!choosing && <Dots label={thread.title} open={menu} onOpen={openMenu} />}
          </>
        )}
      </div>
    </div>
  );
});

function Dots({ label, open, onOpen }: { label: string; open: boolean; onOpen: (x: number, y: number) => void }) {
  return (
    <button
      type="button"
      aria-label={`Actions for ${label}`}
      aria-haspopup="menu"
      aria-expanded={open}
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        onOpen(box.left, box.bottom + 4);
      }}
      className="absolute top-[3px] right-1 grid size-7 place-items-center rounded-md text-soft opacity-0 group-hover:opacity-100 hover:bg-ink/10 hover:text-ink focus-visible:opacity-100 aria-expanded:bg-ink/10 aria-expanded:text-ink aria-expanded:opacity-100"
    >
      <DotsThree size={20} weight="bold" />
    </button>
  );
}

/** How far down its row every wire starts, out of sight. */
const DEEP = 4000;
const laneX = (lane: number, gap: number) => 10.5 + lane * gap;
/** Has every glint keep the same time, so one can carry on from one path to the next. */
const inStep = (path: SVGPathElement | null) => path?.getAnimations().forEach((a) => (a.startTime = 0));

/**
 * The branch off an agent's cable that plugs in here. It's part of the row, so it goes wherever the row goes.
 * Only the chats on screen and the ones at work are lit. That's what makes one easy to follow.
 */
const Wire = memo(function Wire({ lane, gap, color, lit, busy, depth, under }: { lane: number; gap: number; color: string; lit: boolean; busy: boolean; depth?: number; under?: boolean }) {
  // The half keeps the edges sharp where branches share a cable.
  const x = laneX(lane, gap);
  const end = edge(depth) - 4;
  const r = Math.min(TURN, end - x - 2);
  const at = 17;
  // A folder is plugged in from below.
  const d = under ? `M${x} ${DEEP} V${at}` : `M${x} ${DEEP} V${at + r} Q${x} ${at} ${x + r} ${at} H${end}`;
  return (
    <svg aria-hidden className="pointer-events-none absolute top-0 left-0 overflow-visible" width={1} height={1}>
      <motion.path initial={false} animate={{ d }} transition={SLIDE} className="wire" stroke={lit ? color : `color-mix(in srgb, ${color} 38%, var(--ground))`} />
      {busy && <motion.path ref={inStep} initial={false} animate={{ d }} transition={SLIDE} className="pulse" />}
      {!under && <rect x={end - 4} y={at - 5} width={8} height={10} rx={2.5} fill={lit ? "var(--ink)" : "var(--line)"} />}
    </svg>
  );
});

/** The chat to say something about, when several are tucked away. */
const newsOf = (all: Head[]) => all.find((t) => t.status === "waiting") ?? all.find((t) => t.status === "failed") ?? all.find((t) => t.status === "working") ?? all.find((t) => t.unread);

function FolderRow({ entry, below }: { entry: Extract<Entry, { kind: "folder" }>; below: boolean }) {
  const { folder, threads, depth } = entry;
  const renaming = useStore((s) => s.renamingFolder === folder.id);
  const menu = useStore((s) => s.menu?.id === folder.id);
  const openMenu = (x: number, y: number) => useStore.setState({ menu: { id: folder.id, x, y, place: "folder" } });
  const choosing = useStore((s) => !!s.selecting) && threads.length > 0;
  const closed = !!folder.closed;
  const space = useStore((s) => s.projects.some((p) => p.id === folder.projectId && p.folders));
  const news = closed && newsOf(threads);
  return (
    <div style={{ height: ROW, paddingLeft: FOLDER + depth * STEP }} className="relative bg-ground pr-2">
      {/* The wires fade out on their way behind it, and back in. Right below another folder there are none to fade. */}
      {!below && <div aria-hidden className="pointer-events-none absolute bottom-full left-0 h-3.5 bg-linear-to-t from-ground to-transparent" style={{ width: PLUG - 4 }} />}
      <div aria-hidden className="pointer-events-none absolute top-full left-0 h-3.5 bg-linear-to-b from-ground to-transparent" style={{ width: PLUG - 4 }} />
      <div data-folder={folder.id} data-menu={menu || undefined} onContextMenu={(e) => (e.preventDefault(), openMenu(e.clientX, e.clientY))} onPointerDown={(e) => !renaming && !choosing && startDrag(e, "folder", folder.id, folder.name)} className="group relative h-[34px]">
        {renaming ? (
          <FolderNameInput folder={folder} className="h-[34px] w-full text-sm font-semibold" />
        ) : (
          <>
            <button
              type="button"
              aria-expanded={!closed}
              onClick={() => patchFolder(folder.id, { closed: !closed })}
              onKeyDown={(e) => e.key === "F2" && useStore.setState({ renamingFolder: folder.id })}
              className={`flex h-full w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm font-semibold transition-colors group-hover:bg-ink/6 group-data-menu:bg-ink/6 ${choosing ? "" : "group-focus-within:pr-[66px] group-hover:pr-[66px] group-data-menu:pr-[66px]"}`}
            >
              {space ? <Stack size={16} className="shrink-0 text-soft" /> : closed ? <Folder size={16} className="shrink-0 text-soft" /> : <FolderOpen size={16} className="shrink-0 text-soft" />}
              <span className="min-w-0 truncate">{folder.name}</span>
              <CaretRight size={11} weight="bold" className={`shrink-0 text-soft transition-transform ${closed ? "" : "rotate-90"}`} />
              <span className={`ml-auto shrink-0 text-[13px] font-normal text-soft tabular-nums ${choosing ? "mr-[26px]" : "group-hover:opacity-0 group-focus-within:opacity-0 group-data-menu:opacity-0"}`}>{news ? <Status thread={news} /> : closed && threads.length}</span>
            </button>
            {choosing ? <TickAll label={`All chats in ${folder.name}`} ids={threads.map((t) => t.id)} className="top-0 right-0.5" /> : (
              <>
                <button type="button" aria-label={`New chat in ${folder.name}`} title="New chat here" onClick={() => newChatIn(folder)} className="absolute top-[3px] right-[34px] grid size-7 place-items-center rounded-md text-soft opacity-0 group-hover:opacity-100 group-data-menu:opacity-100 hover:bg-ink/10 hover:text-ink focus-visible:opacity-100"><Plus size={16} weight="bold" /></button>
                <Dots label={folder.name} open={menu} onOpen={openMenu} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** What's in the hand, and where it would go. */
function DragMark({ entries }: { entries: Entry[] }) {
  const drag = useStore((s) => s.drag);
  if (!drag || drag.over === null) return null;
  const { projects, folders } = useStore.getState();
  const heads = entries.filter((e) => e.kind === "folder");
  const target = heads.find((e) => e.key === drag.over);
  if (drag.kind === "folder") {
    const source = heads.find((e) => e.key === drag.id);
    if (!drag.over) {
      const rest = entries.find((e) => e.key === "rest");
      if (!rest) return null;
      return <div data-mark="box" className="pointer-events-none absolute right-2 rounded-lg bg-ink/6 ring-2 ring-ink ring-inset" style={{ left: edge(), top: rest.y, height: 38 }} />;
    }
    if (!source || !target || target.key === drag.id) return null;
    const whole = isSpaceFolder(source.folder, projects);
    if (isSpaceFolder(target.folder, projects) && !whole) {
      return <div data-mark="box" className="pointer-events-none absolute right-2 rounded-lg bg-ink/6 ring-2 ring-ink ring-inset" style={{ left: FOLDER, top: target.y, height: target.height - 2 }} />;
    }
    // A workspace goes beside the whole one, not in between what's inside.
    const by = (whole && heads.find((e) => e.key === spaceAround(target.folder)?.id)) || target;
    if (by === source) return null;
    const at = (key: string) => folders.findIndex((f) => f.id === key);
    const down = at(drag.id) < at(by.key);
    return <div data-mark="line" className="pointer-events-none absolute right-2 h-0.5 rounded-full bg-ink" style={{ left: FOLDER + by.depth * STEP, top: (down ? by.y + by.height : by.y) - 3 }} />;
  }
  const rest = entries.find((e) => e.key === "rest");
  const top = target?.y ?? rest?.y;
  if (top === undefined) return null;
  return <div data-mark="box" className="pointer-events-none absolute right-2 rounded-lg bg-ink/6 ring-2 ring-ink ring-inset" style={{ left: target ? FOLDER + target.depth * STEP : edge(), top, height: (target ? target.height : 40) - 2 }} />;
}

function DragLabel() {
  const drag = useStore((s) => s.drag);
  if (!drag) return null;
  return createPortal(<div className="pointer-events-none fixed z-50 max-w-60 truncate rounded-lg bg-raised px-3 py-2 text-sm font-medium shadow-lift ring-1 ring-line" style={{ left: drag.x + 12, top: drag.y + 10 }}>{drag.label}</div>, document.body);
}

export function Sidebar() {
  const { folders, agents, projects, view } = usePick("folders", "agents", "projects", "view");
  const threads = useHeads();
  const dragged = useStore((s) => s.drag?.id);
  const choosing = useStore((s) => !!s.selecting);
  const [full, setFull] = useState<string[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [now, tick] = useReducer((n: number) => n + 1, 0);
  const shown = view.page === "thread" ? panesOf(view.id, threads).map((t) => t.id) : [];
  const { entries, height, lanes, settled } = useMemo(() => layoutSidebar(threads, folders, shown, full), [threads, folders, projects, shown.join(), full]);
  /** The workspace a folder is for, if it is. */
  const spaceOf = (id: string) => projects.find((p) => p.folders && folders.some((f) => f.id === id && f.projectId === p.id));
  const gap = Math.min(6, 20 / Math.max(lanes - 1, 1));
  const colorOf = (t: Head) => agents.find((a) => a.id === t.agentId)?.color ?? "var(--line)";
  /** The chats a row stands for: also those tucked away in it. */
  const chats = (e: Entry) => (e.kind === "thread" ? [e.thread, ...(e.thread.folded ? e.kids : [])] : e.kind === "folder" ? e.threads : []);
  const lit = (e: Entry) => (e.kind === "folder" && !e.folder.closed ? [] : chats(e)).some((t) => shown.includes(t.id) || t.status === "working");
  const cables = Array.from({ length: lanes }, (_, lane): Cable => {
    const on = entries.filter((e) => (e.kind === "thread" || e.kind === "folder") && e.lane === lane);
    return { color: colorOf(chats(on[0])[0]), lit: on.some(lit), busy: on.filter((e) => chats(e).some((t) => t.status === "working")).map((e) => e.y) };
  });
  const order = entries.map((e) => `${e.key} ${e.y}`).join();
  useLayoutEffect(() => useStore.setState({ sidebarOrder: order }), [order]);

  useEffect(() => {
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, []);

  const opened = view.page === "thread" ? view.id : "";
  useEffect(() => {
    if (!opened) return;
    // Once it has slid into place.
    const timer = setTimeout(() => document.querySelector(`[data-row="${opened}"]`)?.scrollIntoView({ block: "nearest" }), SLIDE.duration * 1000 + 50);
    return () => clearTimeout(timer);
  }, [opened]);

  const row = (t: Head, depth = 0, kids: Head[] = []) => <Row key={t.id} tick={now} thread={t} agent={agents.find((a) => a.id === t.agentId)?.name} project={projects.find((p) => p.id === t.projectId)?.name} depth={depth} kids={kids.length} news={t.folded && t.status !== "waiting" ? newsOf(kids) : undefined} selected={shown.includes(t.id) || (!!t.folded && kids.some((k) => shown.includes(k.id)))} />;

  return (
    <nav aria-label="Chats" className="flex h-full w-[300px] flex-col">
      <div data-bar className="flex h-[52px] shrink-0 items-center pr-3 pl-5">
        <span className="pointer-events-none flex flex-1 items-center gap-2 text-[15px] font-semibold tracking-tight"><img src={logo} alt="" className="-ml-1 size-6" />Foresail</span>
        <IconButton label="Search (Ctrl+K)" onClick={() => useStore.setState({ palette: true })}><MagnifyingGlass size={18} /></IconButton>
        <IconButton label="Hide sidebar (Ctrl+B)" onClick={() => useStore.setState({ sidebar: false })}><SidebarSimple size={18} /></IconButton>
      </div>
      <div className="flex items-center gap-1 px-2 pt-1 pb-2">
        <button
          type="button"
          onClick={() => go({ page: "home" })}
          aria-current={view.page === "home" || undefined}
          className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition-colors hover:bg-ink/6 aria-[current]:bg-raised"
        >
          <NotePencil size={18} /> New chat
          <kbd className="ml-auto font-sans text-[13px] font-normal text-soft">Ctrl N</kbd>
        </button>
        {threads.length > 0 && <IconButton label="Select chats" aria-pressed={choosing} onClick={() => (choosing ? stopSelecting() : startSelecting())}><CheckSquare size={18} /></IconButton>}
        <IconButton label="New folder" onClick={() => newFolder()}><FolderPlus size={18} /></IconButton>
      </div>

      <div data-threads className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <div className="relative min-h-full overflow-hidden pb-2">
          <ul className="relative" style={{ height }}>
            <DragMark entries={entries} />
            {/* Apart from their folders, which have to cover every wire, these included. */}
            {entries.map((e) => e.kind === "folder" && e.lane !== undefined && (
              <motion.li aria-hidden key={`wire ${e.key}`} style={{ zIndex: lit(e) ? 1 : 0 }} initial={false} animate={{ y: e.y }} transition={SLIDE} className="absolute inset-x-0 top-0">
                <Wire lane={e.lane} gap={gap} color={colorOf(e.threads[0])} lit={lit(e)} busy={e.threads.some((t) => t.status === "working")} under />
              </motion.li>
            ))}
            {entries.map((e, i) => (
              <motion.li style={{ zIndex: e.kind === "folder" ? 2 : lit(e) ? 1 : 0 }} key={e.key} data-y={e.y} data-drop={e.kind === "folder" ? e.key : e.kind === "label" ? (e.key === "rest" ? "" : undefined) : e.kind !== "thread" ? (e.folder ?? "") : e.thread.pinned ? undefined : (e.folder ?? "")} initial={false} animate={{ y: e.y }} transition={SLIDE} className={`absolute inset-x-0 top-0 ${dragged === e.key ? "opacity-50" : ""}`}>
                {e.kind === "thread" && <Wire lane={e.lane} gap={gap} color={colorOf(e.thread)} lit={lit(e)} busy={chats(e).some((t) => t.status === "working")} depth={e.depth} />}
                {e.kind === "thread" && row(e.thread, e.depth, e.kids)}
                {e.kind === "folder" && <FolderRow entry={e} below={entries[i - 1]?.kind === "folder"} />}
                {e.kind === "empty" && spaceOf(e.folder) && <div style={{ paddingLeft: edge(e.depth) }} className="pr-2"><button type="button" onClick={() => newChatIn(folders.find((f) => f.id === e.folder)!)} className="flex h-[34px] w-full items-center rounded-lg px-2.5 text-left text-sm text-soft hover:bg-ink/6 hover:text-ink">Start a chat, or drag one here</button></div>}
                {e.kind === "empty" && !spaceOf(e.folder) && <p className="flex h-[34px] items-center text-sm text-soft" style={{ paddingLeft: edge(e.depth) + 10 }}>Drag chats here</p>}
                {/* With nothing under it, it only matters while there's something to drop. */}
                {e.kind === "label" && (e.key === "pinned" || e.y + 40 < height || dragged) && <h2 style={{ paddingLeft: edge() + 10 }} className="flex h-10 items-end pb-1.5 text-[13px] text-soft">{e.key === "pinned" ? "Pinned" : "Chats"}</h2>}
                {e.kind === "more" && <div style={{ paddingLeft: edge(e.depth) }} className="pr-2"><button type="button" onClick={() => setFull(e.hidden ? [...full, e.of] : full.filter((f) => f !== e.of))} className="flex h-[34px] w-full items-center rounded-lg px-2.5 text-left text-sm text-soft hover:bg-ink/6 hover:text-ink">{e.hidden ? `Show ${e.hidden} more` : "Show fewer"}</button></div>}
              </motion.li>
            ))}
          </ul>
          <DragLabel />
          {!entries.length && <div className="px-[18px] pt-2 text-sm text-soft"><p>Chats you start show up here.</p><button type="button" onClick={() => openSettings("Import")} className="mt-2 font-medium text-ink underline decoration-line decoration-2 underline-offset-4 hover:decoration-ink">Import from another app</button></div>}
          {settled.length > 0 && (
            <div className="mt-3" style={{ paddingLeft: lanes ? edge() - 8 : 0 }}>
              <div className="relative px-2">
                <button type="button" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)} className="flex h-[34px] w-full items-center gap-2 rounded-lg px-2.5 text-sm text-soft hover:bg-ink/6 hover:text-ink">
                  <Archive size={16} /> Archived
                  <CaretRight size={11} weight="bold" className={`transition-transform ${showArchived ? "rotate-90" : ""}`} />
                  <span className={`ml-auto text-[13px] tabular-nums ${choosing ? "mr-[26px]" : ""}`}>{settled.length}</span>
                </button>
                {choosing && <TickAll label="All archived chats" ids={settled.map((t) => t.id)} className="top-0 right-2.5" />}
              </div>
              {showArchived && <ul>{settled.map((t) => <li key={t.id}>{row(t)}</li>)}</ul>}
            </div>
          )}
        </div>
      </div>

      <Footer cables={cables} gap={gap} />
      {choosing && <Chosen threads={threads} />}
      <UpdateReady />
      <UsageMeters />
    </nav>
  );
}

/** What to do with the chosen chats. */
function Chosen({ threads }: { threads: Head[] }) {
  const selecting = useStore((s) => s.selecting) ?? [];
  const chosen = threads.filter((t) => selecting.includes(t.id));
  // The archive has a box of its own, since what's in there usually isn't showing.
  const open = threads.filter((t) => !t.settled).map((t) => t.id);
  const all = open.length > 0 && open.every((id) => selecting.includes(id));
  const archived = chosen.length > 0 && chosen.every((t) => t.settled);

  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const { selecting, palette, menu, settingsOpen, deleting } = useStore.getState();
      if (palette || menu || settingsOpen || deleting || (e.target as Element).closest?.("input, textarea, .xterm, dialog")) return;
      if (e.key === "Escape") stopSelecting();
      else if (e.key === "Delete" && selecting?.length) useStore.setState({ deleting: selecting });
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, []);

  return (
    <section aria-label="Selected chats" className="shrink-0 border-t border-line px-3 pt-2 pb-3">
      <div className="flex items-center gap-1">
        <p role="status" className="flex-1 pl-1 text-sm font-medium tabular-nums">{chosen.length ? `${chosen.length} selected` : "Pick some chats"}</p>
        {open.length > 0 && <button type="button" onClick={() => toggleAll(open)} className="h-8 rounded-md px-2 text-[13px] font-medium text-soft hover:bg-ink/8 hover:text-ink">{all ? "Select none" : "Select all"}</button>}
        <IconButton label="Stop selecting (Esc)" onClick={stopSelecting}><X size={16} /></IconButton>
      </div>
      <div className="mt-1.5 flex gap-2">
        <Button className="flex-1" disabled={!chosen.length} onClick={() => (chosen.forEach((t) => patchThread(t.id, () => ({ settled: !archived }))), stopSelecting())}>{archived ? "Unarchive" : "Archive"}</Button>
        <button type="button" disabled={!chosen.length} onClick={() => useStore.setState({ deleting: chosen.map((t) => t.id) })} className="h-9 flex-1 rounded-lg bg-cut px-3.5 text-sm font-medium text-ground transition hover:opacity-85 active:translate-y-px disabled:pointer-events-none disabled:opacity-40">Delete</button>
      </div>
    </section>
  );
}

/** Only once it's downloaded, so there's never anything to wait for. */
function UpdateReady() {
  const update = useStore((s) => s.update);
  const busy = useHeads().filter((t) => t.status === "working").length;
  const updated = useStore((s) => s.updated);
  if (update.step !== "ready") return updated && (
    <div className="mx-3 mb-2 flex shrink-0 items-center rounded-lg bg-raised pr-1 ring-1 ring-line ring-inset">
      <button type="button" onClick={() => (openSettings("What's new"), useStore.setState({ updated: null }))} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-ink/6">
        <Check size={18} className="shrink-0" />
        <span className="min-w-0"><span className="block text-sm font-medium">Updated to {updated}</span><span className="block text-[13px] text-soft">See what's new</span></span>
      </button>
      <IconButton label="Dismiss" onClick={() => useStore.setState({ updated: null })}><X size={14} /></IconButton>
    </div>
  );
  return (
    <button type="button" onClick={() => relaunch()} className="mx-3 mb-2 flex shrink-0 items-center gap-3 rounded-lg bg-raised px-3 py-2 text-left ring-1 ring-line transition-colors ring-inset hover:bg-ink/6">
      <ArrowClockwise size={18} className="shrink-0" />
      <span className="min-w-0">
        <span className="block text-sm font-medium">Relaunch to update</span>
        <span className="block text-[13px] text-soft">{busy ? `Stops ${busy === 1 ? "the chat" : `${busy} chats`} still working` : `Version ${update.version} is ready`}</span>
      </span>
    </button>
  );
}

interface Cable { color: string; lit: boolean; /** Where in the list its working chats are. */ busy: number[] }

/** The cables come in from the left edge of the window, then turn up into the list. */
function Bend({ cables, gap }: { cables: Cable[]; gap: number }) {
  const busy = cables.some((c) => c.busy.length);
  const [bottom, setBottom] = useState(0);
  useEffect(() => {
    const list = document.querySelector("[data-threads]");
    if (!busy || !list) return;
    const measure = () => setBottom(list.scrollTop + list.clientHeight);
    const sizes = new ResizeObserver(measure);
    sizes.observe(list);
    list.addEventListener("scroll", measure, { passive: true });
    return () => (sizes.disconnect(), list.removeEventListener("scroll", measure));
  }, [busy]);
  const drop = 4;
  const path = (lane: number, lead = 2) => {
    const x = laneX(lane, gap);
    return `M${-lead} ${drop + x} H0 A${x} ${x} 0 0 0 ${x} ${drop} V0`;
  };
  return (
    <svg aria-hidden className="pointer-events-none absolute top-0 left-0 overflow-visible" width={1} height={1}>
      {cables.map((c, i) => <path key={i} d={path(i)} className="wire" stroke={c.lit ? c.color : `color-mix(in srgb, ${c.color} 38%, var(--ground))`} />)}
      {/* Each starts as far out as it takes for its glints to reach the list right where the ones there appear. */}
      {cables.flatMap((c, i) => c.busy.map((y) => {
        const apart = DEEP + y - bottom - drop - (laneX(i, gap) * Math.PI) / 2;
        return <path key={`${i} ${y}`} ref={inStep} d={path(i, 140 + (((apart % 140) + 140) % 140))} className="pulse" />;
      }))}
    </svg>
  );
}

function Footer({ cables, gap }: { cables: Cable[]; gap: number }) {
  const { view, dark } = usePick("view", "dark");
  return (
    <div className="relative flex h-14 shrink-0 items-center gap-1 pr-2" style={{ paddingLeft: cables.length ? edge() : 8 }}>
      <Bend cables={cables} gap={gap} />
      <button
        type="button"
        onClick={() => go({ page: "agents" })}
        aria-current={view.page === "agents" || undefined}
        className="flex h-9 flex-1 items-center gap-2 rounded-lg px-2.5 text-sm font-medium transition-colors hover:bg-ink/6 aria-[current]:bg-raised"
      >
        <Plugs size={18} /> Agents
      </button>
      <IconButton label={dark ? "Use light theme" : "Use dark theme"} onClick={() => useStore.setState({ theme: dark ? "light" : "dark" })}>
        {dark ? <Sun size={18} /> : <Moon size={18} />}
      </IconButton>
      <IconButton label="Settings (Ctrl+,)" onClick={() => useStore.setState({ settingsOpen: true })}><GearSix size={18} /></IconButton>
    </div>
  );
}
