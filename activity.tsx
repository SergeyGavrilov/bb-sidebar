import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSdk, type PluginSidebarThread as Thread } from "@get-bb/plugin-sdk/app";
import { activityTime, elapsed, type buildList } from "./model";
import { WorkingDot } from "./status";

type SDK = ReturnType<typeof useSdk>;
type Events = Awaited<ReturnType<SDK["threads"]["events"]["list"]>>;

export function duration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return Math.floor(minutes / 60) + "h " + (minutes % 60) + "m";
  return minutes ? minutes + "m " + (seconds % 60) + "s" : seconds + "s";
}

function poll(delay: number, read: (signal: AbortSignal) => Promise<void>) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: number;
  async function refresh() {
    if (signal.aborted) return;
    if (!document.hidden) {
      try {
        await read(signal);
      } catch {
        /* Metadata can be unavailable for an offline host. */
      }
    }
    if (!signal.aborted) timer = window.setTimeout(refresh, delay);
  }
  void refresh();
  return () => {
    controller.abort();
    window.clearTimeout(timer);
  };
}

async function latestTurn(sdk: SDK, threadId: string, signal: AbortSignal) {
  const events = await sdk.threads.events.list({
    threadId,
    signal,
    types: ["turn/started", "turn/completed"],
    order: "desc",
    limit: 1,
  });
  return events[0];
}

type Run = { start?: number; percent?: number };
type Listener = (run: Run) => void;
// Recent, the tree and the activity panel can all display the same run.
function watchRun(sdk: SDK, threadId: string, since: number) {
  const listeners = new Set<Listener>();
  let snapshot: Run = { start: since || undefined };
  function update(patch: Run) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener(snapshot));
  }
  let started = false;
  const stop = poll(20000, async (signal) => {
    // A provider can publish the durable status before its start event.
    const start = started
      ? undefined
      : latestTurn(sdk, threadId, signal).then((event) => {
          if (!signal.aborted && event?.type === "turn/started") {
            started = true;
            update({ start: event.createdAt });
          }
        });
    const refreshUsage = async () => {
      const { usage } = await sdk.threads.context({ threadId, signal });
      if (signal.aborted) return;
      const percent =
        usage && usage.modelContextWindow > 0
          ? Math.min(100, (usage.usedTokens * 100) / usage.modelContextWindow)
          : undefined;
      if (snapshot.percent !== percent) update({ percent });
    };
    await Promise.allSettled([start, refreshUsage()]);
  });
  return { listeners, stop, current: () => snapshot };
}
const subscriptions = new WeakMap<SDK, Map<string, ReturnType<typeof watchRun>>>();

export function RunDetails({ thread, bar = false }: { thread: Thread; bar?: boolean }) {
  const sdk = useSdk();
  const { id } = thread;
  const since = thread.status === "idle" ? 0 : thread.experimental_statusChangedAt;
  const [run, setRun] = useState<Run>({});
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const key = JSON.stringify([id, since]);
    let runs = subscriptions.get(sdk);
    if (!runs) {
      runs = new Map();
      subscriptions.set(sdk, runs);
    }
    const monitor = runs.get(key) ?? watchRun(sdk, id, since);
    runs.set(key, monitor);
    monitor.listeners.add(setRun);
    setRun(monitor.current());
    return () => {
      monitor.listeners.delete(setRun);
      if (!monitor.listeners.size) {
        monitor.stop();
        runs.delete(key);
      }
    };
  }, [sdk, id, since]);
  useEffect(() => {
    if (!run.start) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [run.start]);
  const percent = run.percent ?? 0;
  const label = "Context used · " + Math.round(percent) + "%";
  return (
    <>
      {run.start && (
        <time
          className={`shrink-0 text-[11px] tabular-nums text-muted-foreground ${bar ? "group-hover/row:hidden group-focus-within/row:hidden" : ""}`}
          title={"Started " + new Date(run.start).toLocaleTimeString()}
        >
          {duration(now - run.start)}
        </time>
      )}
      {bar && percent > 70 && (
        <span
          role="meter"
          aria-label="Context used"
          aria-valuenow={Math.round(percent)}
          aria-valuemin={0}
          aria-valuemax={100}
          title={label}
          className="absolute inset-x-0 bottom-px h-[2px] rounded-full bg-foreground/5"
        >
          <span
            className={`block h-full rounded-full ${percent >= 90 ? "bg-orange-500/70" : "bg-blue-500/45"}`}
            style={{ width: percent + "%" }}
          />
        </span>
      )}
    </>
  );
}

const operations: Record<string, string> = {
  fileChange: "Editing files",
  fileRead: "Reading files",
  webSearch: "Searching the web",
  webFetch: "Reading a web page",
  imageView: "Viewing an image",
  imageGeneration: "Generating an image",
  search: "Searching",
  toolCall: "Using a tool",
  reasoning: "Thinking",
  agentMessage: "Writing a reply",
  plan: "Planning",
  planSteps: "Updating the plan",
  contextCompaction: "Compacting context",
  backgroundTask: "Running a background task",
  delegation: "Delegating work",
};

export function currentOperation(events: Events) {
  const finished = new Set<string>();
  for (const event of events) {
    if (event.type === "turn/started" || event.type === "turn/completed") break;
    if (event.type === "item/completed") finished.add(event.data.item.id);
    if (event.type !== "item/started") continue;
    const item = event.data.item;
    if (finished.has(item.id) || ("presentation" in item && item.presentation?.suppress)) continue;
    if (item.type === "commandExecution") {
      if (
        /\b(vitest|jest|pytest|go test|cargo test|(?:npm|yarn|pnpm)(?: run)? test)\b/.test(item.command)
      )
        return "Running tests";
      return "Running a command";
    }
    if (operations[item.type]) return operations[item.type];
  }
  return "Working";
}

export function Operation({ id }: { id: string }) {
  const sdk = useSdk();
  const [label, setLabel] = useState("Working");
  useEffect(
    () =>
      poll(4000, async (signal) => {
        const events = await sdk.threads.events
          .list({
            threadId: id,
            signal,
            types: ["turn/started", "turn/completed", "item/started", "item/completed"],
            order: "desc",
            limit: 12,
          })
          .catch(() => []);
        if (!signal.aborted) setLabel(currentOperation(events));
      }),
    [sdk, id],
  );
  return <span className="truncate">{label}</span>;
}

// Idle also covers new and interrupted threads. Verify completions only for
// the few most recent candidates, and only while the panel is open.
function useFinished(list: ReturnType<typeof buildList>) {
  const sdk = useSdk();
  const candidates = list.sorted
    .filter(
      (t) =>
        t.status === "idle" &&
        !t.hasPendingInteraction &&
        !list.statuses.get(t.id)!.flags.some((f) => f === "working" || f === "error" || f === "queued"),
    )
    .slice(0, 3);
  const key = JSON.stringify(candidates.map((t) => [t.id, activityTime(t)]));
  const [results, setResults] = useState<{ key: string; ids: Set<string> }>();
  useEffect(() => {
    const controller = new AbortController();
    const ids: [string, number][] = JSON.parse(key);
    void Promise.all(
      ids.map(async ([id]) => {
        const event = await latestTurn(sdk, id, controller.signal).catch(() => null);
        return event?.type === "turn/completed" && event.data.status === "completed" ? id : "";
      }),
    ).then((ids) => {
      if (!controller.signal.aborted) setResults({ key, ids: new Set(ids) });
    });
    return () => controller.abort();
  }, [key, sdk]);
  return { finished: candidates.filter((t) => results?.ids.has(t.id)), loading: results?.key !== key };
}

export function ActivityPanel({
  list,
  anchor,
  close,
  onNavigate,
  now,
}: {
  list: ReturnType<typeof buildList>;
  anchor: HTMLElement;
  close: () => void;
  onNavigate: () => void;
  now: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const place = () => {
      const box = anchor.getBoundingClientRect();
      el.style.left =
        Math.max(6, Math.min(window.innerWidth - el.offsetWidth - 6, box.right - el.offsetWidth / 2)) +
        "px";
      el.style.top =
        Math.max(6, Math.min(window.innerHeight - el.offsetHeight - 6, box.bottom + 5)) + "px";
    };
    el.showPopover?.();
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    observer?.observe(el);
    window.addEventListener("resize", place);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [anchor]);
  const { finished, loading } = useFinished(list);
  const sections = [
    ["Waiting for input", list.waiting],
    ["Working", list.working],
    ["Recently finished", finished],
  ] as const;
  return (
    <div
      ref={ref}
      popover="auto"
      role="dialog"
      aria-label="Activity"
      onToggle={(e) => {
        if (e.newState === "closed") close();
      }}
      className="fixed inset-auto m-0 w-[288px] max-w-[calc(100vw-12px)] max-h-[min(60dvh,420px)] overflow-y-auto rounded-xl border border-border bg-background p-2 text-xs text-foreground shadow-lg"
    >
      {!sections.some(([, rows]) => rows.length) && (
        <p className="p-2 text-muted-foreground">
          {loading ? "Loading activity…" : "No recent activity."}
        </p>
      )}
      {sections.map(
        ([title, rows]) =>
          rows.length > 0 && (
            <section key={title} className="mb-1 last:mb-0">
              <h3 className="flex items-center gap-1.5 px-1.5 py-1 text-[11px] font-medium text-muted-foreground">
                {rows === list.working ? (
                  <WorkingDot small />
                ) : (
                  <span
                    className={`size-1.5 rounded-full ${rows === list.waiting ? "bg-orange-500" : "bg-green-500"}`}
                  />
                )}
                {title} · {rows.length}
              </h3>
              {rows.map((t) => (
                <a
                  key={t.id}
                  href={t.href}
                  className="block rounded-md px-1.5 py-1 text-inherit no-underline hover:bg-foreground/5"
                  onClick={() => {
                    close();
                    onNavigate();
                  }}
                >
                  <div className="truncate font-medium">{t.displayTitle}</div>
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <span className="truncate">
                      {list.projectById.get(t.projectId)?.name ?? t.projectId}
                    </span>
                    {rows === list.working && (
                      <>
                        · <Operation id={t.id} />
                      </>
                    )}
                    <span className="ml-auto" />
                    {rows === list.working ? <RunDetails thread={t} /> : elapsed(activityTime(t), now)}
                  </div>
                </a>
              ))}
            </section>
          ),
      )}
    </div>
  );
}
