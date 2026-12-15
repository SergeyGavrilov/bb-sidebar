import { useEffect, useMemo, useState } from "react";
import {
  definePluginApp,
  experimental_ThreadActionsContextMenu as ContextMenu,
  experimental_ThreadStatusGlyph as StatusGlyph,
  experimental_resolveThreadStatus as resolveStatus,
  experimental_usePluginId,
  experimental_useSidebarThreads,
  experimental_useSidebarThreadSplit,
  useSidebarThreadDraft,
  useSidebarThreadRowStatus,
  useSidebarThreadRowStatuses,
  useSidebarThreadShortcut,
  useSdk,
  type PluginSidebarThread as Thread,
  type PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import { Badge, Icon, colorNames, iconNames, type Appearance } from "./icons";
import { useChoices } from "./appearance";
import { ProjectMenu } from "./project-menu";
import {
  activityTime,
  buildList,
  elapsed,
  limits,
  preferences,
  type Filter,
  type Preferences,
} from "./model";

const chips = [
  [
    "working",
    "Working",
    "bg-blue-500/10 text-[color-mix(in_oklab,var(--foreground)_42%,var(--color-blue-500))]",
    "bg-blue-500",
  ],
  [
    "unread",
    "Unread",
    "bg-green-500/10 text-[color-mix(in_oklab,var(--foreground)_42%,var(--color-green-500))]",
    "bg-green-500",
  ],
  [
    "pinned",
    "Pinned",
    "bg-amber-500/10 text-[color-mix(in_oklab,var(--foreground)_42%,var(--color-amber-500))]",
    "",
  ],
] as const;

function usePreferences() {
  const key = experimental_usePluginId() + ":preferences:v1";
  const [prefs, setPrefs] = useState(() => {
    try {
      return preferences(localStorage.getItem(key));
    } catch {
      return preferences(null);
    }
  });
  function change(patch: Partial<Preferences>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Still usable when storage is disabled. */
    }
  }
  return { prefs, change };
}

function Status({ thread }: { thread: Thread }) {
  const { hasUnsubmittedDraft } = useSidebarThreadDraft(thread.id);
  const rowStatus = useSidebarThreadRowStatus(thread.id);
  const {
    indicator,
    label,
    rowStatus: resolved,
    isWorking,
  } = resolveStatus({
    thread,
    hasUnsubmittedDraft,
    rowStatus,
    hiddenThreads: [],
  });
  if (!resolved && (indicator === "unread-success" || (indicator === "runtime" && isWorking))) {
    const color = indicator === "unread-success" ? "bg-green-500" : "bg-blue-500";
    return (
      <span
        role="img"
        aria-label={label ?? undefined}
        title={label ?? undefined}
        className={`mx-0.5 size-[7px] shrink-0 rounded-full ring-2 ring-current/5 ${color}`}
      />
    );
  }
  if (indicator === "none" && !resolved) return null;
  return <StatusGlyph indicator={indicator} rowStatus={resolved} size="compact" />;
}

interface RowProps {
  thread: Thread;
  project?: { name: string; appearance: Appearance };
  depth?: number;
  now: number;
  current: boolean;
  shortcutTarget: boolean;
  onNavigate: () => void;
  onError: (message: string) => void;
}

function Row({
  thread,
  project,
  depth = 0,
  current,
  now,
  shortcutTarget,
  onNavigate,
  onError,
}: RowProps) {
  const sdk = useSdk();
  const [pending, setPending] = useState(false);
  const { splitProps } = experimental_useSidebarThreadSplit(thread.id);
  const shortcut = useSidebarThreadShortcut(thread.id);
  const title = thread.displayTitle;
  const time = activityTime(thread);
  const pin = thread.isPinned ? "Unpin" : "Pin";
  async function togglePin() {
    setPending(true);
    try {
      const args = { threadId: thread.id };
      if (thread.isPinned) await sdk.threads.unpin(args);
      else await sdk.threads.pin(args);
    } catch {
      onError(`Could not ${pin.toLowerCase()} “${title}”. Try again.`);
    } finally {
      setPending(false);
    }
  }
  return (
    <div
      style={depth ? { marginLeft: Math.min(depth, 4) * 22 - 6 } : undefined}
      className={depth ? "border-l border-border pl-1.5" : ""}
    >
      <ContextMenu thread={thread}>
        <div
          className={`flex min-h-[30px] items-center gap-1 rounded-md px-1.5 ${current ? "bg-foreground/[0.065]" : "hover:bg-foreground/[0.045]"}`}
        >
          {project !== undefined && <Badge {...project} />}
          <button
            type="button"
            aria-label={pin + " " + title}
            title={pin}
            className={`inline-flex size-[22px] shrink-0 items-center justify-center rounded hover:bg-amber-500/10 hover:text-amber-500 ${thread.isPinned ? "text-amber-500" : "text-foreground/30"}`}
            disabled={pending}
            onClick={togglePin}
          >
            <Icon name="star" filled={thread.isPinned} />
          </button>
          <a
            {...splitProps}
            href={thread.href}
            aria-current={current ? "page" : undefined}
            data-sidebar-thread-id={thread.id}
            data-sidebar-thread-shortcut-target={shortcutTarget ? "" : undefined}
            aria-keyshortcuts={shortcutTarget ? shortcut?.ariaKeyshortcuts : undefined}
            onClick={(event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate();
            }}
            className="flex min-h-[30px] min-w-0 flex-1 items-center gap-1.5 rounded text-inherit no-underline"
          >
            <Status thread={thread} />
            <span
              title={title}
              className={`flex-1 truncate ${thread.isUnread || current ? "font-medium" : ""}`}
            >
              {title}
            </span>
            {shortcut && shortcutTarget ? (
              <kbd className="text-xs">{shortcut.label}</kbd>
            ) : (
              project !== undefined && (
                <time
                  className="shrink-0 text-[11px] tabular-nums text-muted-foreground"
                  title={new Date(time).toLocaleString()}
                >
                  {elapsed(time, now)}
                </time>
              )
            )}
          </a>
        </div>
      </ContextMenu>
    </div>
  );
}

const moreClass =
  "ml-8 rounded px-1 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-foreground/5";

function Sidebar({ activeThreadId, onNavigate }: PluginThreadListProps) {
  const { status, threads, projects } = experimental_useSidebarThreads();
  const rowStatuses = useSidebarThreadRowStatuses();
  const list = useMemo(
    () => buildList(threads, projects, rowStatuses),
    [threads, projects, rowStatuses],
  );
  const projectIds = useMemo(
    () => Array.from(new Set([...list.projectById.keys(), ...list.groups.map((group) => group.id)])),
    [list],
  );
  const icons = useChoices(projectIds, "icons", iconNames);
  const colors = useChoices(projectIds, "colors", colorNames);
  function appearance(id: string) {
    return {
      icon: icons.choices.get(id)?.value ?? iconNames[0],
      color: colors.choices.get(id)?.value ?? colorNames[0],
    };
  }
  const { prefs, change } = usePreferences();
  const [filter, setFilter] = useState<Filter | null>(null);
  const [settings, setSettings] = useState(false);
  const [projectLimits, setProjectLimits] = useState(new Map<string, number>());
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const recent = !prefs.recentOpen ? [] : filter ? list[filter] : list.sorted.slice(0, prefs.limit);
  const recentIds = new Set(recent.map((t) => t.id));
  const common = { now, onNavigate, onError: setError };
  const collapsed = new Set(prefs.collapsed);
  function toggleProject(id: string) {
    change({
      collapsed: collapsed.has(id)
        ? prefs.collapsed.filter((key) => key !== id)
        : [...prefs.collapsed, id],
    });
  }
  if (status !== "ready" && !list.sorted.length) {
    return (
      <p className="p-3 text-xs text-muted-foreground">
        {status === "loading" ? "Loading threads…" : "Could not load threads."}
      </p>
    );
  }
  return (
    <div className="select-none py-1 text-[13px] leading-5 text-foreground">
      {status === "error" && (
        <p role="alert" className="p-2 text-xs text-destructive">
          Could not refresh threads.
        </p>
      )}
      {error && (
        <button className="w-full p-2 text-left text-xs text-destructive" onClick={() => setError("")}>
          <span role="alert">{error}</span> Dismiss
        </button>
      )}
      <section aria-label="Recent threads" className="border-b border-border px-2 pb-2">
        <div className="flex min-h-8 flex-wrap items-center gap-1 px-1.5">
          <button
            className="mr-0.5 flex items-center gap-1 rounded py-1 text-xs font-medium text-foreground/80 hover:text-foreground"
            aria-expanded={prefs.recentOpen}
            onClick={() => change({ recentOpen: !prefs.recentOpen })}
          >
            <Icon name={prefs.recentOpen ? "down" : "right"} size={13} />
            Recent
          </button>
          {chips.map(([key, label, colors, dot]) => {
            const count = list[key].length;
            if (!count && key !== filter) return null;
            return (
              <button
                key={key}
                title={label}
                aria-label={label + " (" + count + ")"}
                aria-pressed={key === filter}
                onClick={() => {
                  setFilter(key === filter ? null : key);
                  if (!prefs.recentOpen) change({ recentOpen: true });
                }}
                className={`inline-flex min-h-[18px] items-center gap-1 rounded-full px-1.5 text-[11px] font-medium leading-none hover:ring-1 aria-pressed:ring-1 ${colors}`}
              >
                {key === "pinned" ? (
                  <Icon name="star" size={11} filled />
                ) : (
                  <span className={`size-1.5 rounded-full ${dot}`} />
                )}
                {count}
              </button>
            );
          })}
          <button
            className="ml-auto inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-foreground/5"
            aria-expanded={settings}
            aria-label="Sidebar settings"
            title="Sidebar settings"
            onClick={() => setSettings(!settings)}
          >
            <Icon name="settings" />
          </button>
        </div>
        {settings && (
          <div className="mb-1 rounded-md bg-foreground/5 p-2 text-xs">
            <label className="flex items-center justify-between">
              Recent threads
              <select
                className="rounded border border-border bg-background px-1"
                value={prefs.limit}
                onChange={(event) => change({ limit: Number(event.target.value) })}
              >
                {limits.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <div className="mt-2 flex justify-between">
              <button className="hover:underline" onClick={() => change({ collapsed: [] })}>
                Expand all
              </button>
              <button
                className="hover:underline"
                onClick={() => change({ collapsed: list.groups.map((g) => g.id) })}
              >
                Collapse all
              </button>
            </div>
          </div>
        )}
        {prefs.recentOpen && !recent.length && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {filter ? "No matching threads." : "No recent threads."}
          </p>
        )}
        {recent.map((thread) => (
          <Row
            key={thread.id}
            {...common}
            thread={thread}
            project={{
              name: list.projectById.get(thread.projectId)?.name ?? thread.projectId,
              appearance: appearance(thread.projectId),
            }}
            current={activeThreadId === thread.id}
            shortcutTarget
          />
        ))}
      </section>
      {list.groups.map(({ id, name, href, rows }) => {
        const open = !collapsed.has(id);
        const limit = projectLimits.get(id) ?? 6;
        const remaining = rows.length - limit;
        return (
          <section key={id} aria-label={name} className="mt-2 px-2">
            <div className="group flex min-h-8 items-center rounded-md px-2 hover:bg-foreground/[0.045]">
              <ProjectMenu
                open={open}
                name={name}
                toggle={() => toggleProject(id)}
                appearance={appearance(id)}
                chooseIcon={(value) => icons.choose(id, value)}
                chooseColor={(value) => colors.choose(id, value)}
              />
              {href && (
                <a
                  className="rounded p-1 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-foreground/10"
                  href={href}
                  aria-label={"New thread in " + name}
                  title="New thread"
                  onClick={onNavigate}
                >
                  <Icon name="plus" />
                </a>
              )}
            </div>
            {open &&
              rows
                .slice(0, limit)
                .map(({ thread, depth }) => (
                  <Row
                    key={thread.id}
                    {...common}
                    thread={thread}
                    depth={depth}
                    current={activeThreadId === thread.id && !recentIds.has(thread.id)}
                    shortcutTarget={!recentIds.has(thread.id)}
                  />
                ))}
            {open && rows.length > 6 && (
              <button
                className={moreClass}
                onClick={() => {
                  setProjectLimits(new Map(projectLimits).set(id, remaining > 0 ? limit + 30 : 6));
                }}
              >
                {remaining > 0 ? `Show ${Math.min(remaining, 30)} more` : "Show less"}
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_threadList({ id: "projects", title: "Project Sidebar", component: Sidebar });
});
