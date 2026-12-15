import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Operation, RunDetails } from "./activity";
import { WorkingDot } from "./status";
import { Bot, GitBranch } from "lucide-react";
import {
  experimental_useConversationOutline as useOutline,
  useSdk,
  type PluginSidebarThread as Thread,
} from "@get-bb/plugin-sdk/app";

export function usePreview() {
  const timer = useRef<number | undefined>(undefined);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => {
    window.clearTimeout(timer.current);
    setAnchor(null);
  }, []);
  function schedule(target: HTMLElement) {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setAnchor(target), 500);
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { anchor, schedule, close };
}

export function Preview({
  thread,
  working,
  anchor,
  close,
}: {
  thread: Thread;
  working: boolean;
  anchor: HTMLElement;
  close: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const sdk = useSdk();
  const [model, setModel] = useState("");
  const user = useOutline(thread.id, "user");
  const assistant = useOutline(thread.id, "assistant");
  const prompt = user.items.at(-1);
  const reply = assistant.items.at(-1);
  const last = reply && (!prompt || reply.messageSeq > prompt.messageSeq) ? reply : prompt;
  const branch = thread.environment?.branchName;

  useEffect(() => {
    const controller = new AbortController();
    sdk.threads
      .experimental_headState({ threadId: thread.id, signal: controller.signal })
      .then((state) => {
        if (controller.signal.aborted) return;
        const option = state.sessionOptions?.find(
          (item) => item.id === "model" || item.category === "model",
        );
        const selected =
          option?.type === "select"
            ? option.values.find((item) => item.id === option.value)?.label || option.value
            : "";
        setModel(
          state.modelFallback?.fallbackModel ||
            selected ||
            state.contextWindowUsage?.snapshot?.model ||
            "",
        );
      })
      .catch(() => {
        /* Keep the provider name when model details are unavailable. */
      });
    return () => controller.abort();
  }, [sdk, thread.id]);

  useLayoutEffect(() => {
    const el = panel.current!;
    el.showPopover?.();
    const position = () => {
      const row = anchor.getBoundingClientRect();
      const right = row.right + 12;
      const fits = right + el.offsetWidth <= window.innerWidth - 8;
      const top = fits
        ? row.top
        : row.bottom + el.offsetHeight + 12 < window.innerHeight
          ? row.bottom + 5
          : row.top - el.offsetHeight - 5;
      el.style.left = (fits ? right : Math.max(8, window.innerWidth - el.offsetWidth - 8)) + "px";
      el.style.top = Math.max(8, Math.min(top, window.innerHeight - el.offsetHeight - 8)) + "px";
    };
    position();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(position) : null;
    observer?.observe(el);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      observer?.disconnect();
      window.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [anchor, close]);

  return (
    <div
      ref={panel}
      role="tooltip"
      popover="manual"
      className="pointer-events-none fixed inset-auto m-0 w-[312px] max-w-[calc(100vw-16px)] max-h-[calc(100dvh-16px)] overflow-hidden rounded-xl border border-border bg-background p-3 text-xs leading-5 text-foreground shadow-lg"
    >
      <div className="text-[13px] font-medium [overflow-wrap:anywhere]">{thread.displayTitle}</div>
      <div className="mt-1 flex items-center gap-1.5 text-muted-foreground">
        <Bot size={14} className="shrink-0" />
        <span className="truncate">{model || thread.providerId}</span>
      </div>
      {branch && (
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <GitBranch size={13} className="shrink-0" />
          <span className="truncate">{branch}</span>
        </div>
      )}
      {working && (
        <div className="mt-1 flex items-center gap-1.5">
          <WorkingDot small />
          <Operation id={thread.id} />
          <span className="ml-auto" />
          <RunDetails thread={thread} />
        </div>
      )}
      {last && (
        <p className="mt-2 line-clamp-4 border-t border-border pt-2 [overflow-wrap:anywhere]">
          <span className="font-medium">{last.role === "user" ? "You" : "Agent"} · </span>
          {last.preview || (last.attachmentSummary ? "Attachment" : "…")}
        </p>
      )}
    </div>
  );
}
