import { limits } from "./catalog";
import { defaults as sharedDefaults } from "./shared";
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

export interface Worktree {
  key: string;
  projectId: string;
  environmentId: string;
  label: string;
  branches: boolean[];
  // Slice of the project tree covered by this header, including descendants.
  start: number;
  end: number;
}

export interface TreeRow {
  thread: Thread;
  depth: number;
  header?: Worktree;
  branches: boolean[];
}

export type RecentRow = { thread: Thread; branches?: boolean[] };

// Keep the activity order (including the hover freeze) at both levels.
// A child's activity never promotes its parent or uses a Recent slot.
export function recentRows(sorted: readonly Thread[], limit: number): RecentRow[] {
  const parents = new Map<string, { thread: Thread; children: Thread[] }>();
  for (const thread of sorted) {
    if (thread.parentThreadId) continue;
    parents.set(thread.id, { thread, children: [] });
    if (parents.size === limit) break;
  }
  for (const thread of sorted) {
    if (!thread.parentThreadId) continue;
    const parent = parents.get(thread.parentThreadId);
    if (parent && parent.thread.projectId === thread.projectId && parent.children.length < 2) {
      parent.children.push(thread);
    }
  }
  const rows: RecentRow[] = [];
  for (const { thread, children } of parents.values()) {
    rows.push({ thread });
    children.forEach((child, i) => rows.push({ thread: child, branches: [i < children.length - 1] }));
  }
  return rows;
}

function worktreeId(t: Thread) {
  const env = t.environment;
  return env?.isWorktree ? env.id : null;
}

type Cluster = Pick<Worktree, "key" | "label" | "projectId" | "environmentId"> & { members: Thread[] };

// Cluster siblings only. A child in its parent's worktree needs no second header.
function clusterSiblings(siblings: Thread[], parent?: Thread): (Thread | Cluster)[] {
  if (siblings.length < 2) return siblings;
  const own = parent && worktreeId(parent);
  const groups = new Map<string, Cluster>();
  const result: (Thread | Cluster)[] = [];
  for (const t of siblings) {
    const id = worktreeId(t);
    if (!id || id === own) {
      result.push(t);
      continue;
    }
    let group = groups.get(id);
    if (!group) {
      const env = t.environment!;
      group = {
        key: JSON.stringify([t.projectId, parent?.id, id]),
        projectId: t.projectId,
        environmentId: id,
        label: env.branchName || env.name || env.path?.split(/[\\/]/).filter(Boolean).pop() || id,
        members: [],
      };
      groups.set(id, group);
      result.push(group);
    }
    group.members.push(t);
  }
  return result.map((node) => ("members" in node && node.members.length === 1 ? node.members[0] : node));
}

// Walk iteratively so long chains and missing or cyclic parents cannot break the sidebar.
function flatten(threads: Thread[], groupByWorktree: boolean): TreeRow[] {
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
  type Visit = { node: Thread | Cluster; depth: number; branches: boolean[] };
  const stack: (Visit | { finish: Worktree })[] = [];
  function enqueue(siblings: Thread[], parent?: Visit) {
    const owner = parent?.node;
    const nodes =
      groupByWorktree && (!owner || !("members" in owner)) ? clusterSiblings(siblings, owner) : siblings;
    // Reserve a blank tree column for the worktree icon without extending a connector through it.
    const prefix = parent?.branches.slice(0, 3) ?? [];
    if (owner && "members" in owner && prefix.length < 3) prefix.push(false);
    for (let i = nodes.length - 1; i >= 0; i--) {
      const branches = parent ? [...prefix, i < nodes.length - 1] : [];
      stack.push({ node: nodes[i], depth: parent ? parent.depth + 1 : 0, branches });
    }
  }
  function walk(roots: Thread[]) {
    enqueue(roots);
    while (stack.length) {
      const visit = stack.pop()!;
      if ("finish" in visit) {
        const header = visit.finish;
        header.end = rows.length;
        if (header.end > header.start) rows[header.start].header = header;
        continue;
      }
      const { node, depth, branches } = visit;
      if ("members" in node) {
        const { members, ...header } = node;
        stack.push({ finish: { ...header, branches, start: rows.length, end: 0 } });
        enqueue(members, visit);
        continue;
      }
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      rows.push({ thread: node, depth, branches });
      const descendants = children.get(node.id);
      if (descendants) enqueue(descendants, visit);
    }
  }
  walk(roots);
  // Components without roots (cycles) are visited last.
  for (const thread of threads) if (!seen.has(thread.id)) walk([thread]);
  return rows;
}

// A collapsed worktree uses one slot. An expanded header shares the first
// thread's slot, so a page never ends with an orphaned header.
export function visibleRows(
  rows: TreeRow[],
  collapsed: Set<string>,
  reveal: string | null,
  manual: Set<string>,
): (TreeRow & { closed?: boolean })[] {
  if (!collapsed.size) return rows;
  const active = reveal ? rows.findIndex((row) => row.thread.id === reveal) : -1;
  const result: (TreeRow & { closed?: boolean })[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const group = row.header;
    if (
      group &&
      collapsed.has(group.key) &&
      (manual.has(group.key) || active < i || active >= group.end)
    ) {
      result.push({ ...row, closed: true });
      i = group.end - 1;
    } else result.push(row);
  }
  return result;
}

export function buildList(
  threads: readonly Thread[],
  projects: readonly Project[],
  rowStatuses?: ReadonlyMap<string, PluginSidebarThreadRowStatus>,
  drafts?: ReadonlySet<string>,
  frozen?: readonly string[],
  groupByWorktree = false,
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
    rows: flatten(group, groupByWorktree),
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
  groupByWorktree: boolean;
  collapsedWorktrees: string[];
  limit: number;
  collapsed: string[];
  projectOrder: string[];
  pinnedProjects: string[];
}

export { limits };

export function preferences(raw: string | null): Preferences {
  const defaults = {
    ...sharedDefaults,
    focus: false,
    collapsedWorktrees: [],
    collapsed: [],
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
      groupByWorktree: value?.groupByWorktree === true,
      collapsedWorktrees: ids(value?.collapsedWorktrees),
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
