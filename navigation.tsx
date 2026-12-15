import { useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { experimental_usePluginId } from "@get-bb/plugin-sdk/app";
import { moveProject, type Preferences } from "./model";

export function useSidebarScroll(element: HTMLElement, view: string, ready: boolean) {
  const key = experimental_usePluginId() + ":scroll:" + view;
  useLayoutEffect(() => {
    if (!ready) return;
    let position = 0;
    try {
      position = Number(sessionStorage.getItem(key)) || 0;
    } catch {
      /* Storage is optional. */
    }
    element.scrollTop = position;
    // Keep the last user position, before React replaces a long list with a short one.
    function record() {
      position = element.scrollTop;
    }
    function save() {
      try {
        sessionStorage.setItem(key, String(position));
      } catch {
        /* Storage is optional. */
      }
    }
    element.addEventListener("scroll", record);
    window.addEventListener("pagehide", save);
    return () => {
      element.removeEventListener("scroll", record);
      window.removeEventListener("pagehide", save);
      save();
    };
  }, [element, key, ready]);
}

export function useProjectDrag(
  ids: string[],
  prefs: Preferences,
  change: (patch: Partial<Preferences>) => void,
) {
  const source = useRef<string | null>(null);
  const [target, setTarget] = useState<{ id: string; after: boolean } | null>(null);
  function clear() {
    source.current = null;
    setTarget(null);
  }
  useEffect(() => {
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, []);
  function draggable(id: string) {
    return {
      draggable: !prefs.focus,
      onDragStart(e: DragEvent) {
        if ((e.target as HTMLElement).closest("a,[role=dialog]")) return;
        source.current = id;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("application/x-bb-sidebar-project", id);
      },
      onDragEnd: clear,
    };
  }
  function destination(id: string) {
    function allowed() {
      const from = source.current;
      return (
        from && from !== id && prefs.pinnedProjects.includes(from) === prefs.pinnedProjects.includes(id)
      );
    }
    function after(e: DragEvent<HTMLElement>) {
      const rect = e.currentTarget.firstElementChild!.getBoundingClientRect();
      return e.clientY >= rect.top + rect.height / 2;
    }
    return {
      onDragOver(e: DragEvent<HTMLElement>) {
        if (!allowed()) {
          if (target) setTarget(null);
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        const below = after(e);
        if (target?.id !== id || target.after !== below) setTarget({ id, after: below });
      },
      onDrop(e: DragEvent<HTMLElement>) {
        if (!allowed()) return;
        e.preventDefault();
        // Keep positions of projects with no visible threads for when they reappear.
        const order = Array.from(new Set([...ids, ...prefs.projectOrder]));
        change({ projectOrder: moveProject(order, source.current!, id, after(e)) });
        clear();
      },
      style:
        target?.id === id
          ? { boxShadow: "inset 0 " + (target.after ? "-2px" : "2px") + " var(--color-blue-500)" }
          : undefined,
    };
  }
  return { draggable, destination };
}

export function ProjectRows({
  open,
  view,
  children,
}: {
  open: boolean;
  view: string;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  const previous = useRef({ open, view });
  useLayoutEffect(() => {
    // Switching views needs the full height immediately for scroll restoration.
    const animate = open && !previous.current.open && previous.current.view === view;
    previous.current = { open, view };
    const el = body.current;
    if (!animate || !el) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const animation = el.animate?.(
      reduced
        ? [{ opacity: 0.6 }, { opacity: 1 }]
        : [
            { height: "0px", opacity: 0.4, overflow: "hidden" },
            { height: el.scrollHeight + "px", opacity: 1, overflow: "hidden" },
          ],
      { duration: reduced ? 80 : 150, easing: "ease-out" },
    );
    return () => animation?.cancel();
  }, [open, view]);
  return open ? <div ref={body}>{children}</div> : null;
}
