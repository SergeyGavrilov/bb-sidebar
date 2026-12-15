import { Fragment, useEffect, useMemo, useState } from "react";
import {
  definePluginApp,
  experimental_usePluginId,
  experimental_useSidebarThreads,
  useSidebarThreadRowStatuses,
  useSidebarThreadDraftIds,
  type PluginThreadListProps,
} from "@get-bb/plugin-sdk/app";
import { Icon, colorNames, iconNames } from "./icons";
import { Activity, Focus, Pin } from "lucide-react";
import { ActivityPanel } from "./activity";
import { useSidebarScroll, useProjectDrag, ProjectRows } from "./navigation";
import { Row, WorktreeHeader } from "./row";
import { ProjectStatus, PulseEnabled, WorkingDot } from "./status";
import { useChoices } from "./appearance";
import { ProjectMenu } from "./project-menu";
import {
  visibleRows,
  buildList,
  orderProjects,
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
    "waiting",
    "Waiting for input",
    "bg-orange-500/10 text-[color-mix(in_oklab,var(--foreground)_42%,var(--color-orange-500))]",
    "bg-orange-500",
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

const moreClass =
  "ml-8 rounded px-1 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-foreground/5";

function Sidebar({
  activeThreadId,
  activeProjectId,
  onNavigate,
  isCompactViewport,
  experimental_scrollElement: scrollElement,
}: PluginThreadListProps) {
  const { status, threads, projects } = experimental_useSidebarThreads();
  const rowStatuses = useSidebarThreadRowStatuses();
  const drafts = useSidebarThreadDraftIds(threads);
  const [frozen, setFrozen] = useState<string[]>();
  useEffect(() => {
    const release = () => setFrozen(undefined);
    window.addEventListener("blur", release);
    return () => window.removeEventListener("blur", release);
  }, []);
  const { prefs, change } = usePreferences();
  const list = useMemo(
    () => buildList(threads, projects, rowStatuses, drafts, frozen, prefs.groupByWorktree),
    [threads, projects, rowStatuses, drafts, frozen, prefs.groupByWorktree],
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
  const [filter, setFilter] = useState<Filter | null>(null);
  const [activityAnchor, setActivityAnchor] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (filter === "waiting" && !list.waiting.length) setFilter(null);
  }, [filter, list.waiting.length]);
  const [settings, setSettings] = useState(false);
  const [projectLimits, setProjectLimits] = useState(new Map<string, number>());
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const currentProject =
    activeProjectId ?? list.sorted.find((t) => t.id === activeThreadId)?.projectId ?? null;
  const [expandedProject, setExpandedProject] = useState(currentProject);
  const [focusCollapsed, setFocusCollapsed] = useState(false);
  const view = JSON.stringify([currentProject, prefs.focus, prefs.autoCollapse]);
  const [previousView, setPreviousView] = useState(view);
  // Restore scroll against the destination tree, not the one being left.
  if (previousView !== view) {
    setExpandedProject(currentProject);
    setFocusCollapsed(false);
    setPreviousView(view);
  }
  const groups = prefs.focus
    ? list.groups.filter((group) => group.id === currentProject)
    : orderProjects(list.groups, prefs);
  const drag = useProjectDrag(
    groups.map((g) => g.id),
    prefs,
    change,
  );
  useSidebarScroll(
    scrollElement,
    view + ":" + (filter ?? "all") + (prefs.groupByWorktree ? ":worktrees" : ""),
    status === "ready" || list.sorted.length > 0,
  );
  const recent = !prefs.recentOpen
    ? []
    : filter
      ? list[filter]
      : prefs.focus
        ? list.important
        : list.sorted.slice(0, prefs.limit);
  const visibleChips = chips.filter(
    ([key]) => list[key].length || (key === filter && key !== "waiting"),
  );
  const recentIds = new Set(recent.map((t) => t.id));
  const common = { now, onNavigate, onError: setError, compact: isCompactViewport };
  const collapsed = new Set(prefs.collapsed);
  const collapsedWorktrees = new Set(prefs.groupByWorktree ? prefs.collapsedWorktrees : []);
  const [manuallyClosed, setManuallyClosed] = useState<{ threadId: string | null; keys: Set<string> }>({
    threadId: activeThreadId,
    keys: new Set(),
  });
  if (manuallyClosed.threadId !== activeThreadId)
    setManuallyClosed({ threadId: activeThreadId, keys: new Set() });
  function toggleWorktree(key: string, closed: boolean) {
    const keys = new Set(manuallyClosed.keys);
    if (closed) {
      keys.delete(key);
      collapsedWorktrees.delete(key);
    } else {
      keys.add(key);
      collapsedWorktrees.add(key);
    }
    setManuallyClosed({ threadId: activeThreadId, keys });
    change({ collapsedWorktrees: [...collapsedWorktrees] });
  }
  function toggleProject(id: string) {
    if (prefs.focus) {
      setFocusCollapsed(!focusCollapsed);
      return;
    }
    if (prefs.autoCollapse) {
      setExpandedProject(id === expandedProject ? null : id);
      return;
    }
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
  const content = (
    <div
      className="select-none py-1 text-[13px] leading-5 text-foreground"
      onMouseEnter={() => {
        if (!isCompactViewport) setFrozen(list.sorted.map((t) => t.id));
      }}
      onMouseLeave={() => setFrozen(undefined)}
    >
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
      <section aria-label="Recent threads" className="@container border-b border-border px-2 pb-2">
        <div className="flex min-h-8 flex-wrap items-center gap-0.5 px-1">
          <button
            className="mr-0.5 flex items-center gap-1 rounded py-1 text-xs font-medium text-foreground/80 hover:text-foreground"
            aria-label="Recent"
            title="Recent"
            aria-expanded={prefs.recentOpen}
            onClick={() => change({ recentOpen: !prefs.recentOpen })}
          >
            <Icon name={prefs.recentOpen ? "down" : "right"} size={13} />
            <span className={visibleChips.length >= 4 ? "@max-[235px]:hidden" : "@max-[205px]:hidden"}>
              Recent
            </span>
          </button>
          {visibleChips.map(([key, label, colors, dot]) => {
            const count = list[key].length;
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
                className={`inline-flex min-h-[18px] items-center gap-[3px] rounded-full px-1 text-[11px] font-medium leading-none hover:ring-1 aria-pressed:ring-1 ${colors}`}
              >
                {key === "working" && count > 0 ? (
                  <WorkingDot />
                ) : key === "pinned" ? (
                  <Icon name="star" size={11} filled />
                ) : (
                  <span className={`size-1.5 rounded-full ${dot}`} />
                )}
                {count}
              </button>
            );
          })}
          <div className="ml-auto flex items-center">
            <button
              title="Activity"
              aria-label="Activity"
              aria-haspopup="dialog"
              aria-expanded={!!activityAnchor}
              className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-foreground/5 aria-expanded:bg-foreground/5"
              onClick={(e) => setActivityAnchor(activityAnchor ? null : e.currentTarget)}
            >
              <Activity size={15} />
            </button>
            {activityAnchor && (
              <ActivityPanel
                anchor={activityAnchor}
                list={list}
                close={() => setActivityAnchor(null)}
                onNavigate={onNavigate}
                now={now}
              />
            )}
            <button
              title="Focus"
              aria-label="Focus"
              aria-pressed={prefs.focus}
              className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-foreground/5 aria-pressed:bg-blue-500/15 aria-pressed:text-blue-500"
              onClick={() => {
                setFilter(null);
                change({ focus: !prefs.focus, recentOpen: true });
              }}
            >
              <Focus size={15} />
            </button>
            <button
              className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-foreground/5"
              aria-expanded={settings}
              aria-label="Sidebar settings"
              title="Sidebar settings"
              onClick={() => setSettings(!settings)}
            >
              <Icon name="settings" />
            </button>
          </div>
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
            <label className="mt-2 flex items-center justify-between gap-2">
              Auto-collapse projects
              <input
                type="checkbox"
                checked={prefs.autoCollapse}
                onChange={(event) => change({ autoCollapse: event.target.checked })}
              />
            </label>
            <label className="mt-2 flex items-center justify-between gap-2">
              Group by worktree
              <input
                type="checkbox"
                checked={prefs.groupByWorktree}
                onChange={(event) => change({ groupByWorktree: event.target.checked })}
              />
            </label>
            <label className="mt-2 flex items-center justify-between gap-2">
              Pulse activity
              <input
                type="checkbox"
                checked={prefs.pulse}
                onChange={(event) => change({ pulse: event.target.checked })}
              />
            </label>
            {!!prefs.projectOrder.length && (
              <button className="mt-2 hover:underline" onClick={() => change({ projectOrder: [] })}>
                Reset project order
              </button>
            )}
            {!prefs.focus && (
              <div className="mt-2 flex justify-between">
                <button
                  className="hover:underline"
                  onClick={() =>
                    change({
                      collapsed: [],
                      autoCollapse: false,
                      ...(prefs.groupByWorktree && { collapsedWorktrees: [] }),
                    })
                  }
                >
                  Expand all
                </button>
                <button
                  className="hover:underline"
                  onClick={() =>
                    prefs.autoCollapse
                      ? setExpandedProject(null)
                      : change({ collapsed: list.groups.map((g) => g.id) })
                  }
                >
                  Collapse all
                </button>
              </div>
            )}
          </div>
        )}
        {prefs.recentOpen && !recent.length && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {filter || prefs.focus ? "No matching threads." : "No recent threads."}
          </p>
        )}
        {recent.map((thread) => (
          <Row
            key={thread.id}
            {...common}
            thread={thread}
            project={list.projectById.get(thread.projectId)?.name ?? thread.projectId}
            appearance={appearance(thread.projectId)}
            status={list.statuses.get(thread.id)!}
            current={activeThreadId === thread.id}
            shortcutTarget
          />
        ))}
      </section>
      {groups.map(({ id, name, href, rows }) => {
        const open = prefs.focus
          ? !focusCollapsed
          : prefs.autoCollapse
            ? id === expandedProject
            : !collapsed.has(id);
        const visible = open
          ? visibleRows(rows, collapsedWorktrees, activeThreadId, manuallyClosed.keys)
          : [];
        const currentIndex =
          id === currentProject && !recentIds.has(activeThreadId ?? "")
            ? visible.findIndex((row) => !row.closed && row.thread.id === activeThreadId)
            : -1;
        const limit = Math.max(projectLimits.get(id) ?? 6, currentIndex + 1);
        const remaining = visible.length - limit;
        const pinned = prefs.pinnedProjects.includes(id);
        const pinTitle = (pinned ? "Unpin project " : "Pin project ") + name;
        return (
          <section key={id} {...drag.destination(id)} aria-label={name} className="mt-2 px-2">
            <div
              {...drag.draggable(id)}
              className="group flex min-h-8 items-center rounded-md px-2 hover:bg-foreground/[0.045]"
            >
              <ProjectMenu
                open={open}
                name={name}
                toggle={() => toggleProject(id)}
                appearance={appearance(id)}
                chooseIcon={(value) => icons.choose(id, value)}
                chooseColor={(value) => colors.choose(id, value)}
              />
              {!open && <ProjectStatus rows={rows} statuses={list.statuses} />}
              <button
                type="button"
                aria-label={pinTitle}
                title={pinTitle}
                aria-pressed={pinned}
                className={`shrink-0 rounded p-1 text-muted-foreground hover:bg-foreground/10 ${pinned || isCompactViewport ? "" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
                onClick={() =>
                  change({
                    pinnedProjects: pinned
                      ? prefs.pinnedProjects.filter((key) => key !== id)
                      : [...prefs.pinnedProjects, id],
                  })
                }
              >
                {pinned ? <Pin size={13} fill="currentColor" /> : <Pin size={13} />}
              </button>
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
            <ProjectRows open={open} view={view}>
              {open &&
                visible.slice(0, limit).map(({ thread, branches, header, closed = false }) => (
                  <Fragment key={thread.id}>
                    {header && (
                      <WorktreeHeader
                        group={header}
                        closed={closed}
                        statuses={list.statuses}
                        rows={rows}
                        toggle={() => toggleWorktree(header.key, closed)}
                      />
                    )}
                    {!closed && (
                      <Row
                        {...common}
                        thread={thread}
                        branches={branches}
                        appearance={appearance(id)}
                        status={list.statuses.get(thread.id)!}
                        current={activeThreadId === thread.id && !recentIds.has(thread.id)}
                        shortcutTarget={!recentIds.has(thread.id)}
                      />
                    )}
                  </Fragment>
                ))}
              {(remaining > 0 || limit > Math.max(6, currentIndex + 1)) && (
                <button
                  className={moreClass}
                  onClick={() => {
                    setProjectLimits(new Map(projectLimits).set(id, remaining > 0 ? limit + 30 : 6));
                  }}
                >
                  {remaining > 0 ? `Show ${Math.min(remaining, 30)} more` : "Show less"}
                </button>
              )}
            </ProjectRows>
          </section>
        );
      })}
    </div>
  );
  return <PulseEnabled.Provider value={prefs.pulse}>{content}</PulseEnabled.Provider>;
}

export default definePluginApp((app) => {
  app.slots.experimental_threadList({ id: "projects", title: "Project Sidebar", component: Sidebar });
});
