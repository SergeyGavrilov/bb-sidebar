import { useEffect, useLayoutEffect, useState } from "react";
import { experimental_usePluginId } from "@get-bb/plugin-sdk/app";

export interface Choice {
  value: string;
  manual: boolean;
}

export type Choices = Map<string, Choice>;

function load(key: string, options: string[]): Choices {
  const saved: Choices = new Map();
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "{}");
    for (const [id, choice] of Object.entries(data)) {
      if (
        choice &&
        typeof choice === "object" &&
        "value" in choice &&
        typeof choice.value === "string" &&
        options.includes(choice.value)
      ) {
        saved.set(id, { value: choice.value, manual: "manual" in choice && choice.manual === true });
      }
    }
  } catch {
    // Invalid or unavailable storage starts with automatic choices.
  }
  return saved;
}

// Keep manual choices, then existing automatic choices, before drawing new ones.
// Keep inactive projects' settings on disk without reserving their options.
export function assign(
  ids: readonly string[],
  options: readonly string[],
  saved: Choices,
  shuffleId?: string,
): Choices {
  const next = new Map(saved);
  const uses = new Map(options.map((option) => [option, 0]));
  const reserve = (value: string) => uses.set(value, (uses.get(value) ?? 0) + 1);
  const pending: string[] = [];
  const duplicates: string[] = [];
  for (const id of ids) {
    const choice = saved.get(id);
    if (choice?.manual && id !== shuffleId) reserve(choice.value);
  }
  for (const id of ids) {
    const choice = saved.get(id);
    if (id === shuffleId || !choice) pending.push(id);
    else if (!choice.manual) {
      if (uses.get(choice.value) === 0) reserve(choice.value);
      else duplicates.push(id);
    }
  }
  // Only move duplicates when a free option exists, even after reordering.
  const free = [...uses.values()].filter((count) => count === 0).length;
  pending.unshift(...duplicates.slice(0, free));
  for (const id of duplicates.slice(free)) reserve(saved.get(id)!.value);
  for (const id of pending) {
    const min = Math.min(...uses.values());
    const candidates = options.filter((option) => uses.get(option) === min);
    const previous = saved.get(id)?.value;
    const available =
      candidates.length > 1 ? candidates.filter((option) => option !== previous) : candidates;
    const value = available[Math.floor(Math.random() * available.length)];
    next.set(id, { value, manual: false });
    reserve(value);
  }
  return pending.length ? next : saved;
}

export function useChoices(ids: string[], field: string, options: string[]) {
  const key = experimental_usePluginId() + ":appearance:v1:" + field;
  const [choices, setChoices] = useState(() => load(key, options));

  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === key) setChoices(load(key, options));
    }
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, [key, options]);

  function save(next: Choices) {
    setChoices(next);
    try {
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(next)));
    } catch {
      // Continue with the in-memory choices if storage is disabled.
    }
  }

  useLayoutEffect(() => {
    const next = assign(ids, options, choices);
    if (next !== choices) save(next);
  }, [ids, choices, options, key]);

  function choose(id: string, value?: string) {
    if (value === undefined) save(assign(ids, options, choices, id));
    else save(assign(ids, options, new Map(choices).set(id, { value, manual: true })));
  }
  return { choices, choose };
}
