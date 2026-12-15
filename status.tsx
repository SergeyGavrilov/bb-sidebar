import { createContext, useContext, useEffect, useRef } from "react";
import { Pencil } from "lucide-react";
import {
  experimental_ThreadStatusGlyph as StatusGlyph,
  experimental_resolveThreadStatus as resolveStatus,
  type PluginSidebarThread as Thread,
  type PluginSidebarThreadRowStatus,
} from "@get-bb/plugin-sdk/app";

const signals = {
  input: ["Waiting for input", "bg-orange-500"],
  error: ["Failed", "bg-red-500"],
  working: ["Working", "bg-blue-500"],
  queued: ["Queued", "bg-violet-500"],
  unread: ["Unread", "bg-green-500"],
  draft: ["Draft", "text-muted-foreground"],
} as const;
type Signal = keyof typeof signals;

export function threadStatus(thread: Thread, draft: boolean, rowStatus?: PluginSidebarThreadRowStatus) {
  const resolved = resolveStatus({
    thread,
    hiddenThreads: [],
    hasUnsubmittedDraft: draft,
    rowStatus: rowStatus ?? null,
  });
  const flags: Signal[] = [];
  if (thread.hasPendingInteraction) flags.push("input");
  if (thread.status === "error" || thread.runtimeStatus === "error" || thread.queuedWork === "failed")
    flags.push("error");
  if (resolved.isWorking && !thread.hasPendingInteraction) flags.push("working");
  if (thread.queuedWork === "waiting") flags.push("queued");
  if (thread.isUnread && !flags.includes("error")) flags.push("unread");
  if (draft) flags.push("draft");
  return { flags, resolved };
}

export type RowStatus = ReturnType<typeof threadStatus>;

export const PulseEnabled = createContext(true);

export function WorkingDot({ small = false }: { small?: boolean }) {
  const pulse = useContext(PulseEnabled);
  const dot = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!pulse) return;
    // Change luminance only, without moving or scaling the indicator.
    const animation = dot.current?.animate?.([{ opacity: 1 }, { opacity: 0.32 }], {
      duration: 750,
      direction: "alternate",
      easing: "ease-in-out",
      iterations: Infinity,
    });
    return () => animation?.cancel();
  }, [pulse]);
  return (
    <span
      aria-hidden
      ref={dot}
      className={`inline-block shrink-0 rounded-full bg-blue-500 ${small ? "size-[6px]" : "size-[7px] ring-2 ring-blue-500/20"}`}
    />
  );
}

function Mark({ kind, count, small = false }: { kind: Signal; count?: number; small?: boolean }) {
  const [name, style] = signals[kind];
  const label = count ? name + " (" + count + ")" : name;
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex items-center">
      {kind === "working" ? (
        <WorkingDot small={small} />
      ) : kind === "draft" ? (
        <Pencil size={small ? 7 : 11} className={style} />
      ) : (
        <span className={`${small ? "size-[6px]" : "size-[7px]"} rounded-full ${style}`} />
      )}
    </span>
  );
}

export function Status({ status }: { status: RowStatus }) {
  const { flags, resolved } = status;
  return (
    <span className="flex w-4 flex-wrap items-center justify-center gap-[2px]">
      {flags.map((kind) => (
        <Mark key={kind} kind={kind} small={flags.length > 1} />
      ))}
      {!flags.length && (
        <StatusGlyph indicator={resolved.indicator} rowStatus={resolved.rowStatus} size="compact" />
      )}
    </span>
  );
}

export function ProjectStatus({
  rows,
  statuses,
}: {
  rows: { thread: Thread }[];
  statuses: Map<string, RowStatus>;
}) {
  const counts = new Map<Signal, number>();
  for (const { thread } of rows) {
    for (const kind of statuses.get(thread.id)!.flags) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  if (!counts.size) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      {(Object.keys(signals) as Signal[])
        .filter((kind) => counts.has(kind))
        .map((kind) => (
          <Mark key={kind} kind={kind} count={counts.get(kind)} />
        ))}
    </span>
  );
}
