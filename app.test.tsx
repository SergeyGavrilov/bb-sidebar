import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, within } from "@testing-library/react";
import { loadPluginApp, renderSlot } from "@get-bb/plugin-sdk/testing/app";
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
function mount(rows = threads, compact = false) {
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
      activeThreadId: "Running",
      activeProjectId: "alpha",
      onNavigate,
      isCompactViewport: compact,
      experimental_scrollElement: document.createElement("div"),
    },
    {
      pluginId: "sidebar",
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
      sdk: { threads: { pin, unpin, experimental_headState } },
    },
  );
  unmounts.push(() => slot.lifecycle.unmount());
  return {
    slot,
    experimental_headState,
    onNavigate,
    pin,
    unpin,
    recent: within(slot.getByRole("region", { name: "Recent threads" })),
  };
}

beforeEach(() => localStorage.clear());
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
  });
});

it("filters Recent across the full list and keeps just one shortcut per visible thread", () => {
  const { slot, recent } = mount();
  expect(recent.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual([
    "#Running",
    "#Favorite",
    "#Reply",
    "#Child",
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
  fireEvent.click(recent.getByTitle("Unread"));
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
  expect(slot.container.querySelectorAll('[data-icon="Rocket"][data-color="Indigo"]')).toHaveLength(6);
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
  expect(recent.getAllByRole("link")).toHaveLength(3);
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

it("places a nested pin after its link and keeps parent pins at the start", () => {
  const { slot } = mount();
  const project = within(slot.getByRole("region", { name: "Alpha" }));
  const link = project.getByText("Child").closest("a")!;
  expect(link.parentElement?.lastElementChild).toBe(project.getByLabelText("Pin Child").parentElement);
  expect(project.getByText("Running").closest("a")?.previousElementSibling).toBe(
    project.getByLabelText("Pin Running").parentElement,
  );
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
