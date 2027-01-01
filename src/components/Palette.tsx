import { AnimatePresence, motion } from "motion/react";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { searchMessages } from "../lib/search";
import { LOOKS } from "../lib/looks";
import { openSettings } from "./Settings";
import { pickLook } from "./ThemesPage";
import { addProject, go, sortThreads, togglePanel, toggleTerminal, useHeads, usePick, useStore } from "../lib/store";
import { Dot } from "./ui";

export function Palette() {
  const open = useStore((s) => s.palette);
  return <AnimatePresence>{open && <Panel />}</AnimatePresence>;
}

interface Result { id: string; name: string; side: string; color?: string; run: () => void; /** What was found in a message. */ text?: [string, string, string] }

function Panel() {
  const { projects, agents } = usePick("projects", "agents");
  const threads = useHeads();
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const before = useRef(document.activeElement as HTMLElement | null);
  const close = () => useStore.setState({ palette: false });

  const words = useDeferredValue(query);
  const said = useMemo(() => {
    const sorted = sortThreads(useStore.getState().threads);
    return searchMessages([...sorted.open, ...sorted.settled], words).map((h): Result => {
      const thread = threads.find((t) => t.id === h.threadId);
      return {
        id: `${h.threadId}-${h.itemId}`, name: thread?.title ?? "", side: h.mine ? "You" : (agents.find((a) => a.id === thread?.agentId)?.name ?? ""), color: agents.find((a) => a.id === thread?.agentId)?.color, text: h.text,
        run: () => (go({ page: "thread", id: h.threadId }), useStore.setState({ jump: { threadId: h.threadId, itemId: h.itemId, phrase: h.text[1] } })),
      };
    });
  }, [threads, agents, words]);
  const named = useMemo(() => {
    const sorted = sortThreads(threads);
    const all = [
      ...[...sorted.open, ...sorted.settled].map((t) => ({
        id: t.id, name: t.title, side: projects.find((p) => p.id === t.projectId)?.name ?? "", color: agents.find((a) => a.id === t.agentId)?.color,
        run: () => go({ page: "thread", id: t.id }),
      })),
      { id: "new", name: "New chat", side: "Ctrl N", run: () => go({ page: "home" }) },
      { id: "folder", name: "Add a project folder", side: "", run: () => (go({ page: "home" }), void addProject()) },
      { id: "clone", name: "Clone a repository from GitHub", side: "", run: () => useStore.setState({ cloning: true }) },
      { id: "space", name: "New workspace", side: "", run: () => useStore.setState({ spacing: {} }) },
      { id: "agents", name: "Manage agents", side: "", run: () => go({ page: "agents" }) },
      { id: "settings", name: "Settings", side: "Ctrl ,", run: () => useStore.setState({ settingsOpen: true }) },
      { id: "changelog", name: "What's new", side: "", run: () => openSettings("What's new") },
      { id: "import", name: "Import chats from Claude Desktop", side: "", run: () => openSettings("Import") },
      { id: "changes", name: "Show or hide changes", side: "Ctrl D", run: togglePanel },
      { id: "terminal", name: "Show or hide the terminal", side: "Ctrl J", run: () => {
        const { view } = useStore.getState();
        if (view.page === "thread") toggleTerminal(view.id);
      } },
      ...(["light", "dark", "system"] as const).map((theme) => ({ id: theme, name: theme === "system" ? "Match the system theme" : `Use ${theme} theme`, side: "", run: () => useStore.setState({ theme }) })),
      { id: "memory", name: "See what your agents remember", side: "Memory", run: () => openSettings("Memory") },
      { id: "themes", name: "Change or make a theme", side: "", run: () => openSettings("Themes") },
      ...[...LOOKS, ...useStore.getState().settings.ownLooks].map((look) => ({ id: `look-${look.id}`, name: `Theme: ${look.name}`, side: look.side === "dark" ? "Dark" : "Light", run: () => (useStore.setState({ theme: look.side }), pickLook(look)) })),
    ] as Result[];
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((r) => words.every((w) => `${r.name} ${r.side}`.toLowerCase().includes(w)));
  }, [threads, projects, agents, query]);
  const results = [...named, ...said];

  useEffect(() => {
    list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
  }, [at]);
  useEffect(() => {
    const last = before.current;
    input.current?.focus();
    return () => last?.focus();
  }, []);

  const choose = (i: number) => {
    const r = results[i];
    if (!r) return;
    close();
    r.run();
  };

  return (
    <motion.div data-cover className="fixed inset-0 z-50 flex justify-center bg-ground/60 px-6 pt-[16vh]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <motion.div role="dialog" aria-modal aria-label="Search" initial={{ y: -10, scale: 0.98 }} animate={{ y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 520, damping: 34 }} className="flex h-fit max-h-[56vh] w-full max-w-[600px] flex-col overflow-hidden rounded-2xl bg-raised shadow-lift ring-1 ring-line">
        <input
          ref={input}
          role="combobox"
          aria-expanded
          aria-controls="results"
          aria-activedescendant={results[at] && `result-${results[at].id}`}
          aria-label="Search chats, messages and actions"
          placeholder="Search chats, messages and actions"
          value={query}
          onChange={(e) => (setQuery(e.target.value), setAt(0))}
          onKeyDown={(e) => {
            if (e.key === "Escape") close();
            else if (e.key === "Enter") choose(at);
            else if (e.key === "ArrowDown") setAt((at + 1) % Math.max(results.length, 1));
            else if (e.key === "ArrowUp") setAt((at - 1 + results.length) % Math.max(results.length, 1));
            else if (e.key !== "Tab") return;
            e.preventDefault();
          }}
          className="h-16 shrink-0 bg-transparent px-6 text-xl font-light tracking-tight select-text"
        />
        <ul ref={list} id="results" role="listbox" aria-label="Results" className="min-h-0 overflow-y-auto border-t border-line p-2">
          {results.map((r, i) => (
            <li key={r.id} id={`result-${r.id}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => choose(i)} className={`relative flex items-center gap-3 px-4 text-sm ${r.text ? "h-14" : "h-10"} ${i === named.length && i ? "mt-2 before:absolute before:inset-x-4 before:-top-1 before:h-px before:bg-line" : ""}`}>
              {i === at && <motion.span layoutId="palette-at" className="absolute inset-0 rounded-lg bg-ink/8" transition={{ type: "spring", stiffness: 700, damping: 45 }} />}
              <span className="grid w-2 place-items-center">{r.color && <Dot color={r.color} />}</span>
              <span className="relative min-w-0 flex-1">
                <span className="block truncate font-medium">{r.name}</span>
                {r.text && <span className="block truncate text-[13px] text-soft">{r.text[0]}<mark className="bg-transparent font-semibold text-ink">{r.text[1]}</mark>{r.text[2]}</span>}
              </span>
              <span className="relative shrink-0 text-[13px] text-soft">{r.side}</span>
            </li>
          ))}
          {!results.length && <li className="px-4 py-3 text-sm text-soft">Nothing matches "{query}".</li>}
        </ul>
      </motion.div>
    </motion.div>
  );
}
