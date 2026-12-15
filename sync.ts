import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  experimental_usePluginId,
  useRealtime,
  useRealtimeConnectionState,
  useRpc,
} from "@get-bb/plugin-sdk/app";
import { assign, type Choices } from "./appearance";
import { colorNames, iconNames } from "./catalog";
import { preferences, type Preferences } from "./model";
import { pending, snapshot, type Patch, type Pending, type Snapshot } from "./shared";
import type { rpcContract } from "./server";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function cache(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The in-memory sidebar and RPC still work without browser storage.
  }
}

function load(key: string, field: "icons" | "colors"): Choices {
  const result: Choices = new Map();
  try {
    const data = JSON.parse(read(key) ?? "{}");
    for (const [id, choice] of Object.entries(data)) {
      const entry = snapshot.shape[field].safeParse({ [id]: choice });
      if (entry.success && Object.hasOwn(entry.data, id)) result.set(id, entry.data[id]);
    }
  } catch {
    // Ignore damaged legacy entries.
  }
  return result;
}

function shared({ focus, collapsed, collapsedWorktrees, ...settings }: Partial<Preferences>) {
  return settings;
}

function empty(): Patch {
  return { settings: {}, icons: {}, colors: {} };
}

function merge(a: Patch, b: Patch): Patch {
  return {
    settings: { ...a.settings, ...b.settings },
    icons: { ...a.icons, ...b.icons },
    colors: { ...a.colors, ...b.colors },
  };
}

type Send = (input: Pending & { ids: string[] }) => Promise<Snapshot>;

function createStore(plugin: string) {
  const keys = {
    settings: plugin + ":preferences:v1",
    icons: plugin + ":appearance:v1:icons",
    colors: plugin + ":appearance:v1:colors",
    pending: plugin + ":sync:v1",
  };
  const raw = read(keys.settings);
  let state = {
    prefs: preferences(raw),
    icons: load(keys.icons, "icons"),
    colors: load(keys.colors, "colors"),
    offline: false,
  };

  // Capture pre-upgrade data before assigning any new random badges. Keep the
  // original seed across failed requests, even if the client restarts offline.
  function restore(): Pending {
    const stored = read(keys.pending);
    if (stored !== null) {
      try {
        return pending.parse(JSON.parse(stored));
      } catch {
        return { seed: null, changes: empty() };
      }
    }
    const legacy = snapshot.safeParse({
      settings: shared(state.prefs),
      icons: Object.fromEntries(state.icons),
      colors: Object.fromEntries(state.colors),
    });
    const mac =
      (navigator.platform?.startsWith("Mac") || navigator.userAgent.includes("Macintosh")) &&
      !(navigator.maxTouchPoints > 1);
    const seed =
      legacy.success && (raw || state.icons.size || state.colors.size) ? { mac, ...legacy.data } : null;
    return { seed, changes: empty() };
  }

  let { seed, changes } = restore();
  let ids: string[] = [];
  let send: Send | undefined;
  let sending: Patch | undefined;
  let again = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function publish() {
    cache(keys.pending, { seed, changes: sending ? merge(sending, changes) : changes });
    cache(keys.settings, state.prefs);
    cache(keys.icons, Object.fromEntries(state.icons));
    cache(keys.colors, Object.fromEntries(state.colors));
    for (const notify of listeners) notify();
  }

  // Only one request at a time. Edits made while waiting are layered over
  // the response and sent separately, never replaced by a stale snapshot.
  async function refresh() {
    if (!send) return;
    if (sending) {
      again = true;
      return;
    }
    clearTimeout(retry);
    again = false;
    sending = changes;
    changes = empty();
    try {
      const data = await send({ seed, changes: sending, ids });
      seed = null;
      const next = merge(data, changes);
      state = {
        prefs: { ...state.prefs, ...next.settings },
        icons: new Map(Object.entries(next.icons)),
        colors: new Map(Object.entries(next.colors)),
        offline: false,
      };
    } catch {
      changes = merge(sending, changes);
      state = { ...state, offline: true };

      again = false;
    }
    sending = undefined;
    if (!send) return;
    if (state.offline) retry = setTimeout(refresh, 15000);
    publish();
    if (again) void refresh();
  }

  function change(patch: Partial<Preferences>) {
    const settings = shared(patch);
    changes.settings = { ...changes.settings, ...settings };
    state = { ...state, prefs: { ...state.prefs, ...patch } };
    publish();
    if (Object.keys(settings).length) void refresh();
  }

  function choose(field: "icons" | "colors", id: string, value?: string) {
    const options = field === "icons" ? iconNames : colorNames;
    const saved = state[field];
    const next =
      value === undefined
        ? assign(ids, options, saved, id)
        : assign(ids, options, new Map(saved).set(id, { value, manual: true }));
    // Leave conflict resolution for other projects to the server.
    changes[field][id] = next.get(id)!;
    state = { ...state, [field]: next };
    publish();
    void refresh();
  }

  return {
    change,
    choose,
    refresh,
    getSnapshot: () => state,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    projects(next: string[]) {
      if (next.length === ids.length && next.every((id, i) => ids[i] === id)) return;
      ids = next;
      state = {
        ...state,
        icons: assign(ids, iconNames, state.icons),
        colors: assign(ids, colorNames, state.colors),
      };
      publish();
      void refresh();
    },
    connect(call: Send) {
      send = call;
      window.addEventListener("focus", refresh);
      window.addEventListener("online", refresh);
      void refresh();
      return () => {
        send = undefined;
        clearTimeout(retry);
        window.removeEventListener("focus", refresh);
        window.removeEventListener("online", refresh);
      };
    },
  };
}

export function usePreferences(projectIds: string[]) {
  const plugin = experimental_usePluginId();
  const [store] = useState(() => createStore(plugin));
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const rpc = useRpc<typeof rpcContract>();
  const client = useRef(rpc);
  useLayoutEffect(() => {
    client.current = rpc;
  }, [rpc]);
  const connection = useRealtimeConnectionState();
  useRealtime("preferences", store.refresh);
  useLayoutEffect(() => store.projects(projectIds), [store, projectIds]);
  useEffect(() => store.connect((input) => client.current.call("sync", input)), [store, connection]);
  return { ...state, change: store.change, choose: store.choose };
}
