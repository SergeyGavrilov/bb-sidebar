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
  working: ["Working", "bg-blue-500 motion-safe:animate-pulse"],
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

function Mark({ kind, count }: { kind: Signal; count?: number }) {
  const [name, style] = signals[kind];
  const label = count ? name + " (" + count + ")" : name;
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex items-center">
      {kind === "draft" ? (
        <Pencil size={11} className={style} />
      ) : (
        <span className={`size-[7px] rounded-full ${style}`} />
      )}
    </span>
  );
}

export function Status({ status }: { status: RowStatus }) {
  const { flags, resolved } = status;
  if (!flags.length && !resolved.rowStatus && resolved.indicator === "none") return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-[3px]">
      {flags.map((kind) => (
        <Mark key={kind} kind={kind} />
      ))}
      {(resolved.rowStatus || !flags.length) && (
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
