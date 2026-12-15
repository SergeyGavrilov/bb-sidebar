import { threadStatus } from "./status";
import type {
  PluginSidebarThread as Thread,
  PluginSidebarProject as Project,
  PluginSidebarThreadRowStatus,
} from "@get-bb/plugin-sdk/app";

export type Filter = "working" | "waiting" | "unread" | "pinned";

export function activityTime(t: Thread) {
  return Math.max(t.experimental_statusChangedAt || t.updatedAt, t.latestAttentionAt, t.createdAt);
}

export function elapsed(time: number, now: number) {
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return minutes + "m";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h";
  return Math.floor(minutes / 1440) + "d";
}

export interface TreeRow {
  thread: Thread;
  depth: number;
  branches: boolean[];
}

// Walk iteratively so long chains and missing or cyclic parents cannot break the sidebar.
function flatten(threads: Thread[]): TreeRow[] {
  const ids = new Set(threads.map((t) => t.id));
  const children = new Map<string, Thread[]>();
  const roots: Thread[] = [];
  for (const t of threads) {
    if (!t.parentThreadId || !ids.has(t.parentThreadId)) {
      roots.push(t);
      continue;
    }
    const siblings = children.get(t.parentThreadId) ?? [];
    siblings.push(t);
    children.set(t.parentThreadId, siblings);
  }
  const seen = new Set<string>();
  const rows: TreeRow[] = [];
  for (const root of [...roots, ...threads]) {
    if (seen.has(root.id)) continue;
    const stack: TreeRow[] = [{ thread: root, depth: 0, branches: [] }];
    while (stack.length) {
      const row = stack.pop()!;
      if (seen.has(row.thread.id)) continue;
      seen.add(row.thread.id);
      rows.push(row);
      const descendants = children.get(row.thread.id) ?? [];
      for (let i = descendants.length - 1; i >= 0; i--) {
        // Each level records whether the branch continues to another sibling.
        const branches = [...row.branches.slice(0, 3), i < descendants.length - 1];
        stack.push({ thread: descendants[i], depth: row.depth + 1, branches });
      }
    }
  }
  return rows;
}

export function buildList(
  threads: readonly Thread[],
  projects: readonly Project[],
  rowStatuses?: ReadonlyMap<string, PluginSidebarThreadRowStatus>,
  drafts?: ReadonlySet<string>,
  frozen?: readonly string[],
) {
  const rank = new Map(frozen?.map((id, i) => [id, i]));
  const sorted = threads
    .filter((t) => !t.isHidden && !t.isArchived)
    .sort(
      (a, b) =>
        (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size) ||
        activityTime(b) - activityTime(a),
    );
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const grouped = new Map<string, Thread[]>();
  for (const t of sorted) {
    const group = grouped.get(t.projectId) ?? [];
    group.push(t);
    grouped.set(t.projectId, group);
  }
  const groups = Array.from(grouped, ([id, group]) => ({
    id,
    name: projectById.get(id)?.name ?? id,
    href: projectById.get(id)?.href,
    rows: flatten(group),
  }));
  const statuses = new Map(
    sorted.map((thread) => [
      thread.id,
      threadStatus(thread, drafts?.has(thread.id) ?? false, rowStatuses?.get(thread.id)),
    ]),
  );
  const working = sorted.filter((thread) => statuses.get(thread.id)!.flags.includes("working"));
  const important = sorted.filter(
    (thread) =>
      thread.isPinned ||
      thread.isUnread ||
      thread.hasPendingInteraction ||
      statuses.get(thread.id)!.flags.includes("working"),
  );
  return {
    sorted,
    statuses,
    important,
    projectById,
    groups,
    working,
    waiting: sorted.filter((t) => t.hasPendingInteraction),
    unread: sorted.filter((t) => t.isUnread),
    pinned: sorted.filter((t) => t.isPinned),
  };
}

export interface Preferences {
  recentOpen: boolean;
  focus: boolean;
  autoCollapse: boolean;
  pulse: boolean;
  limit: number;
  collapsed: string[];
  projectOrder: string[];
  pinnedProjects: string[];
}

export const limits = [3, 6, 10, 20];

export function preferences(raw: string | null): Preferences {
  const defaults = {
    recentOpen: true,
    focus: false,
    autoCollapse: false,
    pulse: true,
    limit: 6,
    collapsed: [],
    projectOrder: [],
    pinnedProjects: [],
  };
  function ids(raw: unknown): string[] {
    return Array.isArray(raw)
      ? [...new Set(raw.filter((v): v is string => typeof v === "string" && !!v))]
      : [];
  }
  try {
    const value = JSON.parse(raw ?? "null");
    return {
      recentOpen: value?.recentOpen !== false,
      focus: value?.focus === true,
      autoCollapse: value?.autoCollapse === true,
      pulse: value?.pulse !== false,
      limit: limits.includes(value?.limit) ? value.limit : defaults.limit,
      collapsed: ids(value?.collapsed),
      projectOrder: ids(value?.projectOrder),
      pinnedProjects: ids(value?.pinnedProjects),
    };
  } catch {
    return defaults;
  }
}

export function orderProjects<T extends { id: string }>(groups: T[], prefs: Preferences) {
  const pins = new Set(prefs.pinnedProjects);
  const rank = new Map(prefs.projectOrder.map((id, i) => [id, i]));
  return [...groups].sort(
    (a, b) =>
      Number(pins.has(b.id)) - Number(pins.has(a.id)) ||
      (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size),
  );
}

export function moveProject(ordered: string[], from: string, to: string, after: boolean) {
  const next = ordered.filter((id) => id !== from);
  const index = next.indexOf(to);
  if (index < 0 || !ordered.includes(from)) return ordered;
  next.splice(index + Number(after), 0, from);
  return next;
}
