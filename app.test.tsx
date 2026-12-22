import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { duration, currentOperation } from "./activity";
import type { PluginSidebarThread as Thread } from "@get-bb/plugin-sdk/app";
import { buildList, elapsed, preferences } from "./model";

function thread(id: string, patch: Partial<Thread> = {}): Thread {
  return {
    id,
    title: id,
    titleFallback: null,
    displayTitle: id,
    href: "#" + id,
    projectId: "alpha",
    status: "idle",
    runtimeStatus: "idle",
    parentThreadId: null,
    isArchived: false,
    isHidden: false,
    isPinned: false,
    isUnread: false,
    hasPendingInteraction: false,
    queuedWork: "none",
    indicator: "none",
    indicatorLabel: null,
    parentNotifications: "auto",
    lifecycleOwnerThreadId: null,
    sourceThreadId: null,
    sectionId: null,
    originKind: null,
    originPluginId: null,
    providerId: "example",
    activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 0, planMode: 0 },
    pinnedAt: null,
    pinSortKey: null,
    archivedAt: null,
    environment: null,
    host: null,
    experimental_workEnvironmentIds: [],
    createdAt: 1,
    updatedAt: 1,
    latestAttentionAt: 0,
    experimental_statusChangedAt: 0,
    lastReadAt: null,
    ...patch,
  };
}

const projects = [
  { id: "alpha", name: "Alpha", href: "#new", settingsHref: "#settings", isPersonal: false },
];
const threads = [
  thread("Running", { runtimeStatus: "active", status: "active", updatedAt: 10 }),
  thread("Reply", { isUnread: true, updatedAt: 7 }),
  thread("Favorite", { isPinned: true, updatedAt: 9 }),
  thread("Child", { parentThreadId: "Running" }),
  thread("Hidden", { isHidden: true, isPinned: true }),
  thread("Archived", { isArchived: true, isUnread: true }),
];

const app = await loadPluginApp(() => import("./app"));
const unmounts: (() => void)[] = [];
function mount(
  rows = threads,
  compact = false,
  usage = 0,
  activeThreadId: string | null = "Running",
  sync: (input: unknown) => Promise<unknown> = () => new Promise(() => {}),
) {
  const scrollElement = document.createElement("div");
  const context = vi.fn(async () => ({
    usage: usage ? { usedTokens: usage, modelContextWindow: 100, estimated: false } : null,
  }));
  const started = Date.now() - 222000;
  const list = vi.fn(async ({ threadId, limit }: { threadId: string; limit?: number | string }) => {
    if (!usage) return [];
    const base = {
      threadId,
      id: "evt",
      createdAt: started,
      seq: 4,
      scope: { kind: "turn" as const, turnId: "turn" },
    };
    const providerThreadId = "provider";
    if (limit === 1)
      return threadId === "Running"
        ? [{ ...base, type: "turn/started" as const, data: { providerThreadId } }]
        : [
            {
              ...base,
              type: "turn/completed" as const,
              data: {
                providerThreadId,
                status: threadId === "Reply" ? ("completed" as const) : ("interrupted" as const),
              },
            },
          ];
    return [
      {
        ...base,
        type: "item/started" as const,
        data: {
          providerThreadId,
          item: {
            type: "fileRead" as const,
            id: "read",
            path: "private.txt",
            status: "pending" as const,
          },
        },
      },
    ];
  });
  const experimental_headState = vi.fn(async () => ({
    activePromptMode: null,
    contextWindowUsage: null,
    extensionStates: {},
    modelFallback: null,
    pendingTodos: null,
    providerCommands: null,
    sessionOptions: [
      {
        type: "select" as const,
        id: "model",
        value: "demo",
        category: null,
        label: "Model",
        description: null,
        pendingValue: null,
        values: [{ id: "demo", label: "Demo model", description: null, group: null }],
      },
    ],
  }));
  const onNavigate = vi.fn();
  const pin = vi.fn(async () => {
    throw new Error("offline");
  });
  const unpin = vi.fn(async () => {
    throw new Error("offline");
  });
  const slot = renderSlot(
    app.threadLists[0],
    {
      activeThreadId,
      activeProjectId: "alpha",
      onNavigate,
      isCompactViewport: compact,
      experimental_scrollElement: scrollElement,
    },
    {
      pluginId: "sidebar",
      rpc: { sync },
      sidebarThreads: { threads: rows, projects },
      sidebarDraftThreadIds: ["Draft"],
      conversationOutlines: {
        Running: {
          user: [
            {
              id: "u",
              messageSeq: 10,
              preview: "New prompt",
              role: "user",
              senderThreadId: null,
              attachmentSummary: null,
            },
          ],
          assistant: [
            {
              id: "a",
              messageSeq: 9,
              preview: "Previous reply",
              role: "assistant",
              senderThreadId: null,
              attachmentSummary: null,
            },
          ],
        },
      },
      sdk: { threads: { pin, unpin, experimental_headState, context, events: { list } } },
    },
  );
  unmounts.push(() => slot.lifecycle.unmount());
  return {
    slot,
    scrollElement,
    context,
    list,
    experimental_headState,
    onNavigate,
    pin,
    unpin,
    recent: within(within(slot.container).getByRole("region", { name: "Recent threads" })),
  };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  while (unmounts.length) unmounts.pop()!();
});

it("orders by activity without promoting a rename and nests children in their own project", () => {
  const data = buildList(
    [
      ...threads,
      thread("Rename", { updatedAt: 100, experimental_statusChangedAt: 2 }),
      thread("Orphan", { parentThreadId: "Hidden" }),
      thread("Other", { projectId: "beta", parentThreadId: "Running" }),
    ],
    projects,
  );
  expect(data.sorted.map((t) => t.id)).toEqual([
    "Running",
    "Favorite",
    "Reply",
    "Rename",
    "Child",
    "Orphan",
    "Other",
  ]);
  expect(data.groups[0].rows.map((r) => [r.thread.id, r.depth])).toEqual([
    ["Running", 0],
    ["Child", 1],
    ["Favorite", 0],
    ["Reply", 0],
    ["Rename", 0],
    ["Orphan", 0],
  ]);
  expect(data.groups[1].rows[0].depth).toBe(0);
});

it("keeps every thread exactly once even with cyclic parents", () => {
  const data = buildList(
    [thread("A", { parentThreadId: "B" }), thread("B", { parentThreadId: "A" })],
    projects,
  );
  expect(data.groups[0].rows.map((r) => r.thread.id)).toEqual(["A", "B"]);
});

it("handles clock skew, elapsed time boundaries and malformed preferences", () => {
  expect([-1, 0, 1, 59, 60, 1439, 1440].map((m) => elapsed(0, m * 60000))).toEqual([
    "now",
    "now",
    "1m",
    "59m",
    "1h",
    "23h",
    "1d",
  ]);
  expect(preferences("{")).toEqual(preferences(null));
  expect(preferences('{"limit":-1,"collapsed":[true,1,"a"]}')).toEqual({
    recentOpen: true,
    focus: false,
    autoCollapse: false,
    pulse: true,
    limit: 6,
    collapsed: ["a"],
    groupByWorktree: false,
    collapsedWorktrees: [],
    pinnedProjects: [],
    projectOrder: [],
  });
});

it("limits Recent to top-level threads with the two most recently active direct children each", () => {
  localStorage.setItem("sidebar:preferences:v1", JSON.stringify({ limit: 3 }));
  const { recent, slot, onNavigate } = mount(
    [
      thread("A", { updatedAt: 10 }),
      thread("B", { updatedAt: 20 }),
      thread("C", { updatedAt: 5 }),
      thread("Older", { updatedAt: 3 }),
      thread("Older child", { parentThreadId: "Older", updatedAt: 100 }),
      thread("Missing parent", { parentThreadId: "Missing", updatedAt: 105 }),
      thread("Wrong project", { projectId: "beta", parentThreadId: "A", updatedAt: 110 }),
      thread("Hidden child", { isHidden: true, parentThreadId: "A", updatedAt: 108 }),
      thread("Archived child", { isArchived: true, parentThreadId: "A", updatedAt: 109 }),
      thread("Grandchild", { parentThreadId: "A1", updatedAt: 104 }),
      thread("A3", { parentThreadId: "A", updatedAt: 21, hasPendingInteraction: true }),
      thread("A2", { parentThreadId: "A", updatedAt: 30 }),
      thread("A1", { parentThreadId: "A", updatedAt: 25, latestAttentionAt: 40 }),
      thread("B2", { parentThreadId: "B", updatedAt: 2 }),
      thread("B1", { parentThreadId: "B", updatedAt: 4 }),
    ],
    false,
    0,
    "A1",
  );
  const names = () => recent.getAllByRole("link").map((a) => a.dataset.sidebarThreadId);
  expect(names()).toEqual(["B", "B1", "B2", "A", "A1", "A2", "C"]);
  expect(recent.getAllByTitle("Alpha")).toHaveLength(3);
  const child = recent.getByText("A1").closest("a")!;
  expect(child.getAttribute("aria-current")).toBe("page");
  expect(child.querySelector("time")).toBeTruthy();
  expect(
    slot.container.querySelectorAll(
      '[data-sidebar-thread-id="A1"][data-sidebar-thread-shortcut-target]',
    ),
  ).toHaveLength(1);
  fireEvent.click(child);
  expect(onNavigate).toHaveBeenCalledOnce();
  const project = within(slot.getByRole("region", { name: "Alpha" }));
  fireEvent.click(project.getByText(/Show \d+ more/));
  expect(project.getByText("A3")).toBeTruthy();
  fireEvent.click(recent.getByRole("button", { name: "Waiting for input (1)" }));
  expect(names()).toEqual(["A3"]);
  fireEvent.click(recent.getByRole("button", { name: "Waiting for input (1)" }));
  fireEvent.click(slot.getByTitle("Focus"));
  expect(names()).toEqual(["A3"]);
});

it("filters Recent across the full list and keeps just one shortcut per visible thread", () => {
  const { slot, recent } = mount();
  expect(recent.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
    "#Running",
    "#Child",
    "#Favorite",
    "#Reply",
  ]);
  for (const [filter, name] of [
    ["Working", "Running"],
    ["Unread", "Reply"],
    ["Pinned", "Favorite"],
  ]) {
    const button = recent.getByRole("button", { name: filter + " (1)" });
    fireEvent.click(button);
    expect(recent.getAllByRole("link")).toHaveLength(1);
    expect(recent.getByText(name)).toBeTruthy();
    expect(slot.container.querySelectorAll("[data-sidebar-thread-shortcut-target]")).toHaveLength(4);
  }
  fireEvent.click(recent.getByTitle("Pinned"));
  expect(recent.getAllByRole("link")).toHaveLength(4);
});

it("persists collapse and recent limit, expands longer projects, routes through bb", () => {
  const many = Array.from({ length: 9 }, (_, i) => thread("T" + i, { isPinned: i === 8 }));
  const { slot, recent } = mount(many);
  fireEvent.click(slot.getByText("Show 3 more"));
  fireEvent.click(slot.getByText("Alpha"));
  fireEvent.click(slot.getByTitle("Sidebar settings"));
  fireEvent.change(slot.getByRole("combobox"), { target: { value: "3" } });
  expect(recent.getAllByRole("link")).toHaveLength(3);
  unmounts.pop()!();
  const next = mount(many);
  expect(next.slot.queryAllByText("T0")).toHaveLength(1);
  expect(next.recent.getAllByRole("link")).toHaveLength(3);
  fireEvent.click(next.recent.getByTitle("Pinned"));
  const link = next.recent.getByRole("link");
  expect(link.getAttribute("href")).toBe("#T8");
  fireEvent.click(link);
  expect(next.onNavigate).toHaveBeenCalledOnce();
});

it("uses native pin actions, reports failures and leaves navigation alone", async () => {
  const { slot, recent, pin, unpin, onNavigate } = mount();
  fireEvent.click(recent.getByTitle("Unpin"));
  expect((await slot.findByRole("alert")).textContent).toContain("Could not unpin");
  expect(unpin).toHaveBeenCalledWith({ threadId: "Favorite" });
  fireEvent.click(recent.getByLabelText("Pin Running"));
  await slot.findByText(/Could not pin/);
  expect(pin).toHaveBeenCalledWith({ threadId: "Running" });
  expect(onNavigate).not.toHaveBeenCalled();
});

it("hands shortcuts and selection back to the project when Recent closes", () => {
  const { slot, recent } = mount();
  fireEvent.click(recent.getByText("Recent"));
  expect(recent.queryAllByRole("link")).toHaveLength(0);
  expect(slot.container.querySelector('[aria-current="page"]')?.getAttribute("href")).toBe("#Running");
  expect(slot.container.querySelectorAll("[data-sidebar-thread-shortcut-target]")).toHaveLength(4);
  fireEvent.click(slot.getByText("Alpha"));
  expect(slot.container.querySelectorAll("[data-sidebar-thread-shortcut-target]")).toHaveLength(0);
  fireEvent.click(recent.getByRole("button", { name: "Unread (1)" }));
  expect(recent.getByText("Reply")).toBeTruthy();
});

it("uses bb's working status for background activity and waiting hosts", () => {
  const { working } = buildList(
    [
      thread("Background", {
        activity: { workflows: 0, backgroundAgents: 0, backgroundCommands: 1, planMode: 0 },
      }),
      thread("Offline", { runtimeStatus: "waiting-for-host" }),
      thread("Starting", { runtimeStatus: "provisioning" }),
    ],
    projects,
  );
  expect(working.map((t) => t.id)).toEqual(["Background", "Starting"]);
});

it("edits icon and background independently in both lists, persists and supports keyboard dismissal", () => {
  const { slot, recent } = mount();
  fireEvent.contextMenu(slot.getByText("Alpha"));
  const panel = within(slot.getByRole("dialog"));
  const badge = () => recent.getAllByTitle("Alpha")[0].dataset;
  const initialColor = badge().color;
  fireEvent.click(panel.getByTitle("Rocket"));
  expect(badge().icon).toBe("Rocket");
  expect(badge().color).toBe(initialColor);
  fireEvent.click(panel.getByTitle("Indigo"));
  expect(badge().color).toBe("Indigo");
  expect(badge().icon).toBe("Rocket");
  expect(slot.container.querySelectorAll('[data-icon="Rocket"][data-color="Indigo"]')).toHaveLength(5);
  fireEvent.keyDown(slot.getByRole("dialog"), { key: "Escape" });
  expect(slot.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(slot.getByLabelText("Customize Alpha"));
  unmounts.pop()!();

  const next = mount();
  const saved = next.recent.getAllByTitle("Alpha")[0].dataset;
  expect(saved.icon).toBe("Rocket");
  expect(saved.color).toBe("Indigo");
  fireEvent.click(next.slot.getByLabelText("Customize Alpha"));
  fireEvent.click(next.slot.getByLabelText("Random background"));
  expect(saved.color).not.toBe("Indigo");
  expect(saved.icon).toBe("Rocket");
  const color = saved.color;
  fireEvent.click(next.slot.getByLabelText("Random icon"));
  expect(saved.icon).not.toBe("Rocket");
  expect(saved.color).toBe(color);
  fireEvent.click(next.slot.getByLabelText("Close"));
  expect(next.slot.queryByRole("dialog")).toBeNull();
});

it("recovers from invalid local choices and restores automatic choices across mounts", () => {
  localStorage.setItem("sidebar:appearance:v1:icons", '{"alpha":{"value":"__proto__","manual":true}}');
  localStorage.setItem("sidebar:appearance:v1:colors", "invalid");
  const rows = Array.from({ length: 8 }, (_, i) =>
    thread("test" + i, { projectId: i === 0 ? "alpha" : "p" + i }),
  );
  function badges() {
    const { slot } = mount(rows);
    return Array.from(
      slot.container.querySelectorAll<HTMLElement>('[aria-haspopup="dialog"] [data-icon]'),
    ).map((e) => [e.dataset.icon, e.dataset.color]);
  }
  const first = badges();
  expect(new Set(first.map(([icon]) => icon)).size).toBe(8);
  expect(new Set(first.map(([, color]) => color)).size).toBe(8);
  unmounts.pop()!();
  rows.reverse();
  expect(badges()).toEqual(first.reverse());
});

it("focus shows important threads across all projects plus the active project, without the recent limit", () => {
  const extra = [
    thread("Waiting", { projectId: "beta", hasPendingInteraction: true }),
    thread("Idle", { projectId: "beta" }),
    thread("Older pin", { projectId: "beta", isPinned: true }),
  ];
  localStorage.setItem("sidebar:preferences:v1", JSON.stringify({ limit: 3 }));
  const { slot, recent } = mount([...threads, ...extra]);
  fireEvent.click(slot.getByTitle("Focus"));
  expect(recent.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
    "#Running",
    "#Favorite",
    "#Reply",
    "#Waiting",
    "#Older pin",
  ]);
  expect(slot.getByText("Child")).toBeTruthy();
  expect(slot.queryByText("beta")).toBeNull();
  expect(slot.queryByText("Idle")).toBeNull();
  fireEvent.click(slot.getByTitle("Focus"));
  expect(recent.getAllByRole("link")).toHaveLength(4);
  expect(slot.getByText("Idle")).toBeTruthy();
});

it("auto-collapse is optional, follows project expansion and restores manual choices", () => {
  const { slot } = mount([...threads, thread("Other", { projectId: "beta" })]);
  const alpha = slot.getByText("Alpha");
  const beta = slot.getByText("beta");
  const expanded = (node: HTMLElement) => node.closest("button")?.getAttribute("aria-expanded");
  fireEvent.click(alpha);
  fireEvent.click(slot.getByTitle("Sidebar settings"));
  const toggle = slot.getByLabelText("Auto-collapse projects");
  fireEvent.click(toggle);
  expect([expanded(alpha), expanded(beta)]).toEqual(["true", "false"]);
  fireEvent.click(beta);
  expect([expanded(alpha), expanded(beta)]).toEqual(["false", "true"]);
  fireEvent.click(alpha);
  fireEvent.click(toggle);
  expect([expanded(alpha), expanded(beta)]).toEqual(["false", "true"]);
});

it("shows drafts and concurrent states, and counts all hidden rows in the project", () => {
  const { slot, recent } = mount([
    thread("Busy", { status: "active", runtimeStatus: "active", queuedWork: "waiting" }),
    thread("Ask", { hasPendingInteraction: true }),
    thread("Failed", { status: "error" }),
    thread("Draft"),
    thread("Fresh", { isUnread: true }),
    thread("More"),
    thread("Ask again", { hasPendingInteraction: true }),
  ]);
  const project = within(slot.getByRole("region", { name: "Alpha" }));
  const labels = ["Working", "Queued", "Waiting for input", "Failed", "Draft", "Unread"];
  for (const name of labels) expect(recent.getByRole("img", { name })).toBeTruthy();
  fireEvent.click(slot.getByText("Alpha"));
  for (const name of labels)
    expect(
      project.getByRole("img", { name: name + (name === "Waiting for input" ? " (2)" : " (1)") }),
    ).toBeTruthy();
});

it("uses the native archive and actions menu without navigating", () => {
  const { slot, recent, onNavigate } = mount();
  fireEvent.click(recent.getByLabelText("Archive Running"));
  expect(slot.inspection.experimental_threadRequestCalls).toEqual([
    { method: "requestArchive", threadIds: ["Running"] },
  ]);
  fireEvent.click(recent.getByLabelText("Actions for Running"));
  expect(recent.getByRole("menu")).toBeTruthy();
  expect(onNavigate).not.toHaveBeenCalled();
});

it("mounts the preview only after 500ms, picks the newest message and closes on Escape", async () => {
  vi.useFakeTimers();
  try {
    const { recent, experimental_headState } = mount();
    const link = recent.getByText("Running").closest("a")!;
    fireEvent.mouseEnter(link);
    await act(() => vi.advanceTimersByTimeAsync(499));
    expect(experimental_headState).not.toHaveBeenCalled();
    fireEvent.mouseLeave(link);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(recent.queryByRole("tooltip")).toBeNull();
    fireEvent.mouseEnter(link);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(experimental_headState).toHaveBeenCalledOnce();
    const tooltip = recent.getByRole("tooltip");
    expect(tooltip.textContent).toContain("New prompt");
    expect(tooltip.textContent).toContain("Demo model");
    expect(tooltip.textContent).not.toContain("Previous reply");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(recent.queryByRole("tooltip")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it("keeps the native long-press surface on compact screens without desktop hover actions", () => {
  const { recent } = mount(threads, true);
  expect(recent.queryByTitle("Archive")).toBeNull();
  expect(recent.getByLabelText("Pin Running").className).not.toContain("opacity-0");
});

it("continues rounded connectors through nested siblings", () => {
  const rows = buildList(
    [
      thread("A"),
      thread("B", { parentThreadId: "A" }),
      thread("C", { parentThreadId: "B" }),
      thread("D", { parentThreadId: "A" }),
    ],
    projects,
  ).groups[0].rows;
  expect(rows.map((r) => r.branches)).toEqual([[], [true], [true, false], [false]]);
});

it("can turn off all working indicators' pulsing and remembers the preference", () => {
  const { slot } = mount();
  fireEvent.click(slot.getByTitle("Sidebar settings"));
  const setting = slot.getByLabelText("Pulse activity");
  expect(setting.matches(":checked")).toBe(true);
  fireEvent.click(setting);
  unmounts.pop()!();
  const next = mount();
  fireEvent.click(next.slot.getByTitle("Sidebar settings"));
  expect(next.slot.getByLabelText("Pulse activity").matches(":checked")).toBe(false);
  expect(next.recent.getByRole("img", { name: "Working" })).toBeTruthy();
});

it.each([false, true])("keeps every pin after its thread link and actions (compact=%s)", (compact) => {
  const { slot, recent } = mount(threads, compact);
  const project = within(slot.getByRole("region", { name: "Alpha" }));
  for (const list of [recent, project]) {
    for (const title of ["Child", "Running", "Reply", "Favorite"]) {
      const link = list.getByText(title).closest("a")!;
      const pin = list.getByLabelText((title === "Favorite" ? "Unpin " : "Pin ") + title);
      expect(link.parentElement?.lastElementChild).toBe(pin.parentElement);
    }
  }
});

it("shares the pin slot with status marks in Recent and project trees, even for pinned children", () => {
  const { slot, recent } = mount([
    thread("Running", { status: "active", runtimeStatus: "active", queuedWork: "waiting" }),
    thread("Nested", { parentThreadId: "Running", isPinned: true, isUnread: true }),
    thread("Idle", { isPinned: true }),
  ]);
  for (const list of [recent, within(slot.getByRole("region", { name: "Alpha" }))]) {
    const running = list.getByLabelText("Pin Running").parentElement!;
    expect(within(running).getByRole("img", { name: "Working" })).toBeTruthy();
    expect(within(running).getByRole("img", { name: "Queued" })).toBeTruthy();
    const nested = list.getByLabelText("Unpin Nested").parentElement!;
    expect(within(nested).getByRole("img", { name: "Unread" })).toBeTruthy();
    for (const title of ["Running", "Nested"]) {
      const link = list.getByText(title).closest("a")!;
      expect(within(link).queryByRole("img")).toBeNull();
      expect(document.getElementById(link.getAttribute("aria-describedby")!)).toBeTruthy();
    }
    expect(list.getByLabelText("Unpin Idle").className).not.toContain("opacity-0");
  }
});

it("freezes positions but accepts fresh data and removes archived threads", () => {
  const initial = buildList(threads, projects);
  const next = [...threads, thread("New", { updatedAt: 55 })].map((t) =>
    t.id === "Reply"
      ? { ...t, updatedAt: 90, hasPendingInteraction: true }
      : t.id === "Favorite"
        ? { ...t, isArchived: true }
        : t,
  );
  const frozen = buildList(
    next,
    projects,
    undefined,
    undefined,
    initial.sorted.map((t) => t.id),
  );
  expect(frozen.sorted.map((t) => t.id)).toEqual(["Running", "Reply", "Child", "New"]);
  expect(frozen.waiting.map((t) => t.id)).toEqual(["Reply"]);
  expect(buildList(next, projects).sorted[0].id).toBe("Reply");
});

it("filters actual requests for input across projects and leaves queued sends out", () => {
  const { recent } = mount([
    ...threads,
    thread("Pending", { projectId: "beta", hasPendingInteraction: true, status: "active" }),
    thread("Queued", { queuedWork: "waiting" }),
    thread("Archived ask", { hasPendingInteraction: true, isArchived: true }),
  ]);
  const filter = recent.getByRole("button", { name: "Waiting for input (1)" });
  fireEvent.click(filter);
  expect(recent.getByRole("link").getAttribute("href")).toBe("#Pending");
  fireEvent.click(filter);
  expect(recent.getAllByRole("link")).toHaveLength(6);
});

it("remembers scroll positions across filters, Focus and remounts", () => {
  const { slot, scrollElement, recent } = mount();
  const scroll = (top: number) => {
    scrollElement.scrollTop = top;
    fireEvent.scroll(scrollElement);
  };
  scroll(315);
  fireEvent.click(recent.getByRole("button", { name: "Unread (1)" }));
  expect(scrollElement.scrollTop).toBe(0);
  scroll(12);
  fireEvent.click(recent.getByRole("button", { name: "Unread (1)" }));
  expect(scrollElement.scrollTop).toBe(315);
  fireEvent.click(slot.getByTitle("Focus"));
  scroll(48);
  fireEvent.click(slot.getByTitle("Focus"));
  expect(scrollElement.scrollTop).toBe(315);
  scroll(328);
  unmounts.pop()!();
  expect(mount().scrollElement.scrollTop).toBe(328);
});

it("keeps local project pins and drag order separate from bb thread pins", () => {
  const rows = [...threads, thread("B", { projectId: "beta" }), thread("C", { projectId: "gamma" })];
  const { slot, pin } = mount(rows);
  const order = () =>
    Array.from(slot.container.querySelectorAll("section[aria-label]"))
      .slice(1)
      .map((s) => s.getAttribute("aria-label"));
  const drag = (from: string, to: string) => {
    const dataTransfer = { setData: vi.fn() };
    const source = slot.getByText(from).closest("[draggable]")!;
    const destination = slot.getByRole("region", { name: to });
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragOver(destination, { dataTransfer });
    fireEvent.drop(destination, { dataTransfer });
    fireEvent.dragEnd(source, { dataTransfer });
  };
  fireEvent.click(slot.getByLabelText("Pin project gamma"));
  expect(order()).toEqual(["gamma", "Alpha", "beta"]);
  drag("beta", "gamma");
  expect(order()).toEqual(["gamma", "Alpha", "beta"]);
  drag("beta", "Alpha");
  expect(order()).toEqual(["gamma", "beta", "Alpha"]);
  expect(pin).not.toHaveBeenCalled();
  unmounts.pop()!();
  const restored = mount(rows).slot;
  expect(restored.getByLabelText("Unpin project gamma")).toBeTruthy();
  expect(
    restored
      .getAllByRole("region")
      .map((el) => el.getAttribute("aria-label"))
      .slice(1),
  ).toEqual(["gamma", "beta", "Alpha"]);
  fireEvent.click(restored.getByTitle("Sidebar settings"));
  fireEvent.click(restored.getByText("Reset project order"));
  fireEvent.click(restored.getByLabelText("Unpin project gamma"));
  expect(restored.getAllByRole("region")[1].getAttribute("aria-label")).toBe("Alpha");
});

it("shares context and turn reads, updates the timer and fetches operations only while needed", async () => {
  vi.useFakeTimers();
  try {
    const { slot, recent, list, context, onNavigate } = mount(threads, false, 82);
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(recent.getByText("3m 42s")).toBeTruthy();
    expect(context).toHaveBeenCalledOnce();
    expect(list).toHaveBeenCalledOnce();
    expect(slot.getAllByRole("meter")).toHaveLength(2);
    expect(recent.getByRole("meter").getAttribute("aria-valuenow")).toBe("82");
    const link = recent.getByText("Running").closest("a")!;
    fireEvent.mouseEnter(link);
    await act(() => vi.advanceTimersByTimeAsync(1000));
    const preview = within(recent.getByRole("tooltip"));
    expect(preview.getByText("Reading files")).toBeTruthy();
    expect(preview.queryByText("private.txt")).toBeNull();
    expect(preview.getByText("3m 43s")).toBeTruthy();
    fireEvent.mouseLeave(link);
    fireEvent.click(recent.getByLabelText("Activity"));
    await act(() => vi.advanceTimersByTimeAsync(0));
    const panel = within(slot.getByRole("dialog", { name: "Activity" }));
    expect(panel.getByText("Reading files")).toBeTruthy();
    expect(panel.getByText("Reply")).toBeTruthy();
    expect(panel.queryByText("Favorite")).toBeNull();
    fireEvent.click(panel.getByText("Running"));
    expect(onNavigate).toHaveBeenCalledOnce();
    expect(slot.queryByRole("dialog")).toBeNull();
    const calls = list.mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(21000));
    expect(context).toHaveBeenCalledTimes(2);
    expect(list).toHaveBeenCalledTimes(calls);
    unmounts.pop()!();
    await act(() => vi.advanceTimersByTimeAsync(21000));
    expect(context).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it.each([0, 70])("hides the meter for missing usage or usage at the threshold (%d)", async (usage) => {
  const { slot } = mount(threads, false, usage);
  await act(async () => {});
  expect(slot.queryByRole("meter")).toBeNull();
});

it("ignores finished operations, respects turn boundaries and handles long runs", () => {
  const read = {
    id: "read",
    threadId: "Running",
    seq: 1,
    scope: { kind: "turn" as const, turnId: "turn" },
    createdAt: 100,
    type: "item/started" as const,
    data: {
      providerThreadId: "p",
      item: { type: "fileRead" as const, id: "item", path: "file", status: "pending" as const },
    },
  };
  expect(currentOperation([read])).toBe("Reading files");
  expect(currentOperation([{ ...read, type: "item/completed" }, read])).toBe("Working");
  expect(
    currentOperation([{ ...read, type: "turn/started", data: { providerThreadId: "p" } }, read]),
  ).toBe("Working");
  expect([-200, 12000, 3600000, 7380000].map(duration)).toEqual(["0s", "12s", "1h 0m", "2h 3m"]);
});

function worktree(id: string, branchName = id): NonNullable<Thread["environment"]> {
  return {
    id,
    branchName,
    isWorktree: true,
    name: null,
    path: null,
    providerId: null,
    workspaceDisplayKind: null,
  };
}

it("opts into worktree groups in project trees only, preserving order and child threads", () => {
  const environment = worktree("a", "feat/sidebar");
  const rows = [
    thread("First", { environment }),
    thread("Plain"),
    thread("Second", { environment }),
    thread("Child 1", { environment, parentThreadId: "First" }),
    thread("Child 2", { environment, parentThreadId: "First" }),
  ];
  const { slot, recent } = mount(rows);
  const project = within(slot.getByRole("region", { name: "Alpha" }));
  const titles = () =>
    project
      .getAllByRole("link")
      .map((a) => a.dataset.sidebarThreadId)
      .filter(Boolean);
  const original = titles();
  expect(project.queryByLabelText("Worktree feat/sidebar")).toBeNull();
  fireEvent.click(slot.getByTitle("Sidebar settings"));
  const toggle = slot.getByLabelText("Group by worktree");
  fireEvent.click(toggle);
  expect(project.getByLabelText("Worktree feat/sidebar").textContent).toContain("4");
  expect(titles()).toEqual(["First", "Child 1", "Child 2", "Second", "Plain"]);
  expect(recent.queryByLabelText("Worktree feat/sidebar")).toBeNull();
  expect(recent.getAllByRole("link").map((a) => a.dataset.sidebarThreadId)).toEqual([
    "First",
    "Child 1",
    "Child 2",
    "Plain",
    "Second",
  ]);
  fireEvent.click(toggle);
  expect(titles()).toEqual(original);
});

it("indents worktree members and their descendants without moving ordinary siblings", () => {
  const environment = worktree("ledger");
  const threads = [
    thread("Plain"),
    thread("First", { environment }),
    thread("Child", { environment, parentThreadId: "First" }),
    thread("Last", { environment }),
  ];
  const { rows } = buildList(threads, projects, undefined, undefined, undefined, true).groups[0];
  expect(rows.map((row) => row.branches)).toEqual([
    [],
    [false, true],
    [false, true, false],
    [false, false],
  ]);
});

it("only groups siblings in the same known worktree, independently of branch names", () => {
  const a = worktree("a", "main"),
    b = worktree("b", "main"),
    checkout = { ...a, isWorktree: false };
  const rows = [
    thread("a1", { environment: a }),
    thread("b1", { environment: b }),
    thread("plain1", { environment: checkout }),
    thread("plain2", { environment: checkout }),
    thread("a2", { environment: a }),
    thread("b2", { environment: b }),
    thread("solo", { environment: worktree("c") }),
    thread("archived", { environment: worktree("c"), isArchived: true }),
    thread("other", { environment: a, projectId: "beta" }),
  ];
  const data = buildList(rows, projects, undefined, undefined, undefined, true);
  const grouped = data.groups[0].rows;
  expect(grouped.map((row) => row.thread.id)).toEqual([
    "a1",
    "a2",
    "b1",
    "b2",
    "plain1",
    "plain2",
    "solo",
  ]);
  const headers = grouped.flatMap((row) => (row.header ? [row.header] : []));
  expect(headers.map((h) => [h.start, h.end])).toEqual([
    [0, 2],
    [2, 4],
  ]);
  expect(headers[0].key).not.toBe(headers[1].key);
  expect(data.groups[1].rows[0].header).toBeUndefined();
});

it("persists worktree collapse across mounts with live status and counts it as one page slot", () => {
  const environment = worktree("wt");
  const rows = Array.from({ length: 8 }, (_, i) =>
    thread("T" + i, { environment, hasPendingInteraction: i === 7 }),
  );
  rows.push(thread("Plain"));
  localStorage.setItem(
    "sidebar:preferences:v1",
    JSON.stringify({ recentOpen: false, groupByWorktree: true }),
  );
  const { slot } = mount(rows);
  expect(slot.getByText("Show 3 more")).toBeTruthy();
  const header = slot.getByLabelText("Worktree wt");
  fireEvent.click(header);
  expect(within(header).getByLabelText("Waiting for input (1)")).toBeTruthy();
  expect(slot.queryByText("T0")).toBeNull();
  expect(slot.getByText("Plain")).toBeTruthy();
  unmounts.pop()!();
  const restored = mount(rows).slot;
  const saved = restored.getByLabelText("Worktree wt");
  expect(saved.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(saved);
  fireEvent.click(restored.getByText("Show 3 more"));
  expect(restored.getByText("T7")).toBeTruthy();
});

it("reveals the selected thread through nested groups without forgetting saved collapse", () => {
  const outer = worktree("outer"),
    inner = worktree("inner");
  const rows = [
    thread("A", { environment: outer }),
    thread("B", { environment: outer }),
    thread("Child", { environment: inner, parentThreadId: "A" }),
    thread("Running", { environment: inner, parentThreadId: "A" }),
  ];
  const grouped = buildList(rows, projects, undefined, undefined, undefined, true).groups[0].rows;
  const collapsedWorktrees = grouped.flatMap((row) => (row.header ? [row.header.key] : []));
  expect(collapsedWorktrees.length).toBe(2);
  const key = "sidebar:preferences:v1";
  localStorage.setItem(
    key,
    JSON.stringify({ groupByWorktree: true, collapsedWorktrees, recentOpen: false }),
  );
  const { slot } = mount(rows);
  expect(slot.getByText("Running").closest("a")?.getAttribute("aria-current")).toBe("page");
  expect(preferences(localStorage.getItem(key)).collapsedWorktrees).toEqual(collapsedWorktrees);
  fireEvent.click(slot.getByLabelText("Worktree inner"));
  expect(slot.queryByText("Running")).toBeNull();
  expect(slot.getByText("B")).toBeTruthy();
  fireEvent.click(slot.getByLabelText("Worktree outer"));
  expect(slot.queryByText("A")).toBeNull();
});

it("keeps a manually closed long worktree closed across refreshes until navigation", () => {
  const environment = worktree("ledger", "feature/ledger");
  const rows = Array.from({ length: 26 }, (_, i) => thread("T" + i, { environment }));
  localStorage.setItem(
    "sidebar:preferences:v1",
    JSON.stringify({ recentOpen: false, groupByWorktree: true }),
  );
  const headerName = "Worktree feature/ledger";
  const { slot } = mount(rows, false, 0, "T25");
  const header = slot.getByLabelText(headerName);
  expect(slot.getByText("T25")).toBeTruthy();
  fireEvent.click(header);
  expect(header.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(header.querySelector("svg")!);
  expect(slot.getByText("T25")).toBeTruthy();
  fireEvent.click(slot.getByText("feature/ledger"));
  expect(slot.queryByText("T25")).toBeNull();
  unmounts.pop()!();
  // bb may remount with no selected thread while restoring the previous route.
  for (const id of [null, "T25"]) {
    const restored = mount([...rows].reverse(), false, 0, id).slot;
    expect(restored.getByLabelText(headerName).getAttribute("aria-expanded")).toBe("false");
    expect(restored.queryByText("T25")).toBeNull();
    unmounts.pop()!();
  }
  const next = mount(rows, false, 0, "T21").slot;
  expect(next.getByText("T21")).toBeTruthy();
  fireEvent.click(next.getByLabelText(headerName));
  expect(next.queryByText("T21")).toBeNull();
});

it.each([false, true])(
  "opens the right worktree composer without toggling the group (compact=%s)",
  (compact) => {
    const rows = ["first", "second"].flatMap((id) =>
      [1, 2].map((n) =>
        thread(id + n, { projectId: "beta", environment: worktree(id, "feature/ledger") }),
      ),
    );
    localStorage.setItem("sidebar:preferences:v1", JSON.stringify({ groupByWorktree: true }));
    const { slot, onNavigate } = mount(rows, compact);
    const headers = slot.getAllByLabelText("Worktree feature/ledger");
    const actions = slot.getAllByRole("button", { name: "New thread in worktree feature/ledger" });
    expect(actions).toHaveLength(2);
    fireEvent.click(headers[1]);
    expect(slot.inspection.navigateCalls).toEqual([]);
    fireEvent.click(actions[1]);
    fireEvent.click(actions[0]);
    expect(slot.inspection.navigateCalls).toEqual(
      ["second", "first"].map((environmentId) => ({
        method: "toCompose",
        options: { projectId: "beta", environmentId, focusPrompt: true },
      })),
    );
    expect(onNavigate).toHaveBeenCalledTimes(2);
    expect(headers.map((el) => el.getAttribute("aria-expanded"))).toEqual(["true", "false"]);
  },
);

it("uses the nested worktree when the parent is in another environment", () => {
  const inner = worktree("inner-env", "feature/inner");
  const rows = [
    thread("A", { environment: worktree("outer-env") }),
    thread("B", { environment: inner, parentThreadId: "A" }),
    thread("C", { environment: inner, parentThreadId: "A" }),
  ];
  localStorage.setItem("sidebar:preferences:v1", JSON.stringify({ groupByWorktree: true }));
  const { slot } = mount(rows);
  fireEvent.click(slot.getByLabelText("New thread in worktree feature/inner"));
  expect(slot.inspection.navigateCalls).toEqual([
    {
      method: "toCompose",
      options: { projectId: "alpha", environmentId: "inner-env", focusPrompt: true },
    },
  ]);
});

it("syncs Mac and Remote in both directions while keeping collapsed projects and Focus local", async () => {
  const { createFakePluginHost } = await import("@get-bb/plugin-sdk/testing");
  const { default: sidebar } = await import("./server");
  const { bb, harness } = createFakePluginHost({ pluginId: "sidebar" });
  sidebar(bb);
  const sync = vi.fn((input: unknown) => harness.behavior.callRpc("sync", input));
  async function client(platform: string, icon: string, focus: boolean) {
    localStorage.clear();
    const os = vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
    localStorage.setItem(
      "sidebar:appearance:v1:icons",
      JSON.stringify({ alpha: { value: icon, manual: true } }),
    );
    localStorage.setItem(
      "sidebar:preferences:v1",
      JSON.stringify({ focus, collapsed: focus ? [] : ["alpha"], groupByWorktree: focus }),
    );
    const result = mount(threads, false, 0, "Running", sync);
    os.mockRestore();
    await act(async () => {});
    return result;
  }

  const pc = await client("Win32", "Wallet", false);
  const mac = await client("MacIntel", "Rocket", true);
  expect(sync.mock.calls[1][0]).toMatchObject({ seed: { mac: true } });
  await pc.slot.behavior.emitRealtime("preferences", null);
  expect(pc.recent.getAllByTitle("Alpha")[0].dataset.icon).toBe("Rocket");
  expect(
    within(pc.slot.container).getByText("Alpha").closest("button")?.getAttribute("aria-expanded"),
  ).toBe("false");
  expect(within(pc.slot.container).getByTitle("Focus").getAttribute("aria-pressed")).toBe("false");
  expect(within(mac.slot.container).getByTitle("Focus").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(within(pc.slot.container).getByTitle("Sidebar settings"));
  expect(within(pc.slot.container).getByLabelText("Group by worktree").matches(":checked")).toBe(true);
  fireEvent.contextMenu(within(pc.slot.container).getByText("Alpha"));
  await act(async () => {
    fireEvent.click(within(pc.slot.container).getByTitle("Teal"));
    fireEvent.click(within(pc.slot.container).getByTitle("Bot"));
  });
  await mac.slot.behavior.emitRealtime("preferences", null);
  expect(mac.recent.getAllByTitle("Alpha")[0].dataset).toMatchObject({ icon: "Bot", color: "Teal" });
  expect(sync.mock.calls.length).toBeLessThan(9);
});

it("replays offline edits after a remount without sending freshly generated choices as a Mac import", async () => {
  const { defaults } = await import("./shared");
  const os = vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  const offline = vi.fn(async () => {
    throw new Error("offline");
  });
  const first = mount(threads, false, 0, "Running", offline);
  await act(async () => {});
  fireEvent.click(first.slot.getByTitle("Sidebar settings"));
  expect(first.slot.getByText(/Sync unavailable/)).toBeTruthy();
  await act(async () => {
    fireEvent.click(first.slot.getByLabelText("Pulse activity"));
  });
  unmounts.pop()!();

  const sync = vi.fn(async (_input: unknown) => ({
    icons: { alpha: { value: "Wallet", manual: true } },
    colors: { alpha: { value: "Teal", manual: true } },
    settings: { ...defaults, pulse: false },
  }));
  const next = mount(threads, false, 0, "Running", sync);
  os.mockRestore();
  await act(async () => {});
  expect(sync.mock.calls[0][0]).toMatchObject({
    seed: null,
    changes: { settings: { pulse: false }, icons: {}, colors: {} },
  });
  expect(next.recent.getAllByTitle("Alpha")[0].dataset.icon).toBe("Wallet");
  await next.slot.behavior.setRealtimeConnectionState("reconnecting");
  await next.slot.behavior.setRealtimeConnectionState("connected");
  expect(sync.mock.calls.at(-1)?.[0]).toMatchObject({ seed: null, changes: { settings: {} } });
});
