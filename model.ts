import {
  experimental_resolveThreadStatus as resolveStatus,
  type PluginSidebarThreadRowStatus,
} from "@get-bb/plugin-sdk/app";
import type {
  PluginSidebarThread as Thread,
  PluginSidebarProject as Project,
} from "@get-bb/plugin-sdk/app";

export type Filter = "working" | "unread" | "pinned";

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
    const stack = [{ thread: root, depth: 0 }];
    while (stack.length) {
      const row = stack.pop()!;
      if (seen.has(row.thread.id)) continue;
      seen.add(row.thread.id);
      rows.push(row);
      const descendants = children.get(row.thread.id) ?? [];
      for (let i = descendants.length - 1; i >= 0; i--) {
        stack.push({ thread: descendants[i], depth: row.depth + 1 });
      }
    }
  }
  return rows;
}

export function buildList(
  threads: readonly Thread[],
  projects: readonly Project[],
  rowStatuses?: ReadonlyMap<string, PluginSidebarThreadRowStatus>,
) {
  const sorted = threads
    .filter((t) => !t.isHidden && !t.isArchived)
    .sort((a, b) => activityTime(b) - activityTime(a));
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
  return {
    sorted,
    projectById,
    groups,
    working: sorted.filter(
      (thread) =>
        resolveStatus({
          thread,
          hiddenThreads: [],
          hasUnsubmittedDraft: false,
          rowStatus: rowStatuses?.get(thread.id) ?? null,
        }).isWorking,
    ),
    unread: sorted.filter((t) => t.isUnread),
    pinned: sorted.filter((t) => t.isPinned),
  };
}

export interface Preferences {
  recentOpen: boolean;
  limit: number;
  collapsed: string[];
}

export const limits = [3, 6, 10, 20];

export function preferences(raw: string | null): Preferences {
  const defaults = { recentOpen: true, limit: 6, collapsed: [] };
  try {
    const value = JSON.parse(raw ?? "null");
    return {
      recentOpen: value?.recentOpen !== false,
      limit: limits.includes(value?.limit) ? value.limit : defaults.limit,
      collapsed: Array.isArray(value?.collapsed)
        ? value.collapsed.filter((id: unknown) => typeof id === "string")
        : [],
    };
  } catch {
    return defaults;
  }
}
