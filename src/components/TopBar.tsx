import { Archive, Browser, CaretDown, CaretRight, ChatCircleDots, GitDiff, Minus, SidebarSimple, Square, TreeStructure, TerminalWindow, Trash, X } from "@phosphor-icons/react";
import { helpersIn } from "../lib/helpers";
import { isSpace, partsOf } from "../lib/spaces";
import { desktop, win } from "../lib/native";
import { archive, familyOf, flush, go, panesOf, showSubagents, togglePanel, togglePreview, toggleTerminal, useStore, usePick, useHeads } from "../lib/store";
import { RenameInput } from "./ThreadMenu";
import { TokenCounter } from "./Usage";
import { IconButton } from "./ui";

export function TopBar() {
  const { preview, view, projects, sidebar, panel, aside, subagents, agents, terminals, shells, renaming, menu } = usePick("preview", "view", "projects", "sidebar", "panel", "aside", "subagents", "agents", "terminals", "shells", "renaming", "menu");
  const threads = useHeads();
  const thread = view.page === "thread" ? threads.find((t) => t.id === view.id) : undefined;
  const parent = threads.find((t) => t.id === thread?.parentId);
  const project = projects.find((p) => p.id === thread?.projectId);
  // Only the numbers, or this would be drawn again for every word an agent writes.
  const helpers = useStore((s) => helpersIn(s.threads.find((t) => t.id === thread?.id)?.items).length);
  const working = useStore((s) => helpersIn(s.threads.find((t) => t.id === thread?.id)?.items).filter((p) => p.helper.state === "running").length);
  const showing = !!thread && subagents?.threadId === thread.id;

  return (
    <header data-bar className="flex h-[52px] shrink-0 items-center gap-1 pr-2 pl-4">
      {!sidebar && (
        <IconButton label="Show sidebar (Ctrl+B)" className="-ml-2" onClick={() => useStore.setState({ sidebar: true })}>
          <SidebarSimple size={18} />
        </IconButton>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
        {thread && (
          <>
            {parent && <><button type="button" data-pull title={`Under ${parent.title}`} onClick={() => go({ page: "thread", id: parent.id })} className="h-8 max-w-[30%] min-w-0 shrink truncate rounded-md px-2 text-[15px] text-soft transition-colors hover:bg-ink/8 hover:text-ink">{parent.title}</button><CaretRight aria-hidden size={11} weight="bold" className="-mx-1 shrink-0 text-soft" /></>}
            {renaming?.id === thread.id && renaming.place === "title" ? (
              <RenameInput thread={thread} className="h-8 w-full max-w-[420px] text-[15px] font-semibold" />
            ) : (
              <h1 className="min-w-0">
                <button
                  type="button"
                  data-pull
                  aria-haspopup="menu"
                  aria-expanded={menu?.id === thread.id && menu.place === "title"}
                  title="Rename, pin, archive or delete"
                  onClick={(e) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    useStore.setState({ menu: { id: thread.id, x: box.left, y: box.bottom + 4, place: "title" } });
                  }}
                  className="flex h-8 max-w-full items-center gap-1.5 rounded-md px-2 text-[15px] font-semibold transition-colors hover:bg-ink/8 aria-expanded:bg-ink/8"
                >
                  <span className="truncate">{thread.title}</span>
                  <CaretDown size={12} className="shrink-0 text-soft" />
                </button>
              </h1>
            )}
            <span className={`${isSpace(project) ? "" : "pointer-events-none "}hidden max-w-[45%] shrink-0 truncate text-sm text-soft sm:block`} title={isSpace(project) ? partsOf(thread).map((p) => p.path).join("\n") : undefined}>
              {project?.name}
              {thread.branch && !isSpace(project) && ` on ${thread.branch}`}
            </span>
          </>
        )}
      </div>
      {thread && (
        <>
          {/* In split view each chat has its own. */}
          {panesOf(thread.id, threads).length < 2 && <TokenCounter thread={thread} />}
          <IconButton label="Delete chat" onClick={() => useStore.setState({ deleting: familyOf(thread.id) })}>
            <Trash size={18} />
          </IconButton>
          <IconButton label={thread.settled ? "Take out of archive" : "Archive"} aria-pressed={thread.settled} onClick={() => archive(thread.id, !thread.settled)}>
            <Archive size={18} weight={thread.settled ? "fill" : "regular"} />
          </IconButton>
          <IconButton label={shells[thread.id] && !terminals[thread.id] ? "Terminal (Ctrl+J), still running" : "Terminal (Ctrl+J)"} aria-pressed={!!terminals[thread.id]} className="relative" onClick={() => toggleTerminal(thread.id)}>
            <TerminalWindow size={18} />
            {shells[thread.id] && !terminals[thread.id] && <span aria-hidden className="absolute top-1 right-1 size-2 rounded-full bg-add ring-2 ring-ground" />}
          </IconButton>
          <IconButton label="Preview" aria-pressed={preview === thread.id} onClick={() => togglePreview(thread.id)}>
            <Browser size={18} />
          </IconButton>
          {agents.some((a) => a.id === thread.agentId) && (
            <IconButton label="Side chat" aria-pressed={aside === thread.id} onClick={() => useStore.setState({ aside: aside === thread.id ? null : thread.id, subagents: null, preview: null })}>
              <ChatCircleDots size={18} />
            </IconButton>
          )}
          {(helpers > 0 || showing) && (
            <IconButton label={working ? `Subagents, ${working} working` : "Subagents"} aria-pressed={showing} className="relative" onClick={() => showSubagents(showing ? null : thread.id)}>
              <TreeStructure size={18} />
              {working > 0 && <span aria-hidden className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 text-[10px] font-semibold text-on-accent tabular-nums">{working}</span>}
            </IconButton>
          )}
          <IconButton label="Changes (Ctrl+D)" aria-pressed={panel && aside !== thread.id && subagents?.threadId !== thread.id} onClick={togglePanel}>
            <GitDiff size={18} />
          </IconButton>
        </>
      )}
      {desktop && (
        <div className="ml-2 flex">
          <IconButton label="Minimize" onClick={win.minimize}><Minus size={16} /></IconButton>
          <IconButton label="Maximize" onClick={win.maximize}><Square size={14} /></IconButton>
          <IconButton label="Close" onClick={() => flush().finally(win.close)}><X size={16} /></IconButton>
        </div>
      )}
    </header>
  );
}
