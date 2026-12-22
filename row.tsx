import { useId, useState } from "react";
import { Archive, Ellipsis, GitBranch } from "lucide-react";
import {
  experimental_ThreadActionsContextMenu as ContextMenu,
  experimental_ThreadActionsMenu as ActionsMenu,
  experimental_useThreadRequests,
  experimental_useSidebarThreadSplit,
  useBbNavigate,
  useSidebarThreadShortcut,
  useSdk,
  type PluginSidebarThread as Thread,
} from "@get-bb/plugin-sdk/app";
import { Badge, Icon, backgrounds, type Appearance } from "./icons";
import { RunDetails } from "./activity";
import { activityTime, elapsed, type TreeRow, type Worktree } from "./model";
import { ProjectStatus, Status, type RowStatus } from "./status";
import { Preview, usePreview } from "./preview";

// A single stroke avoids compositing two translucent lines at the fork.
function branchPath(lastLevel: boolean, continues: boolean) {
  if (!lastLevel) return continues ? "M8.5 0V30" : "";
  const stem = continues ? "M8.5 0V30 M8.5 8.5" : "M8.5 0V8.5";
  return stem + " Q8.5 15 15 15 H17";
}

function Branches({ branches, recent = false }: { branches: boolean[]; recent?: boolean }) {
  // Recent titles start 8px farther right because of the project badge.
  return (
    <span
      aria-hidden
      className={`flex shrink-0 self-stretch text-foreground opacity-[0.16] ${recent ? "pl-7" : "pl-5"}`}
    >
      {branches.map((continues, i) => (
        <span key={i} className="relative w-[18px]">
          <svg
            className="absolute inset-0 h-full w-full"
            viewBox="0 0 18 30"
            preserveAspectRatio="none"
            fill="none"
            stroke="currentColor"
          >
            <path d={branchPath(i === branches.length - 1, continues)} />
          </svg>
        </span>
      ))}
    </span>
  );
}

// Both headers have 2px of right padding. Center the plus on the same axis
// as each thread's 16px status slot with its 6px inset.
export const newThreadAction =
  "inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground";

export function WorktreeHeader({
  group,
  compact,
  onNavigate,
  rows,
  closed,
  statuses,
  toggle,
}: {
  group: Worktree;
  compact: boolean;
  onNavigate: () => void;
  rows: TreeRow[];
  closed: boolean;
  statuses: Map<string, RowStatus>;
  toggle: () => void;
}) {
  const navigate = useBbNavigate();
  const newThread = "New thread in worktree " + group.label;
  return (
    <div className={`flex items-center ${group.branches.length ? "" : "pl-[18px]"}`}>
      {!!group.branches.length && <Branches branches={group.branches} />}
      <div className="group/worktree flex min-w-0 flex-1 items-center rounded-md pr-0.5 text-muted-foreground hover:bg-foreground/5 has-[:focus-visible]:bg-foreground/5">
        <button
          type="button"
          aria-expanded={!closed}
          aria-label={"Worktree " + group.label}
          title={group.label}
          onClick={(event) => {
            event.stopPropagation();
            toggle();
          }}
          className="flex min-h-7 min-w-0 flex-1 items-center gap-1 rounded-md pl-1.5 pr-1 text-xs hover:text-foreground"
        >
          <span className="flex w-4 shrink-0 justify-center">
            <GitBranch size={13} />
          </span>
          <span className="truncate">{group.label}</span>
          <Icon name={closed ? "right" : "down"} size={12} />
          <span className="ml-auto" />
          {closed && <ProjectStatus rows={rows.slice(group.start, group.end)} statuses={statuses} />}
          <span className="text-[11px] tabular-nums">{group.end - group.start}</span>
        </button>
        <button
          type="button"
          title={newThread}
          aria-label={newThread}
          className={`${newThreadAction} ${compact ? "" : "opacity-0 group-hover/worktree:opacity-100 group-has-[:focus-visible]/worktree:opacity-100"}`}
          onClick={() => {
            navigate.toCompose({
              projectId: group.projectId,
              environmentId: group.environmentId,
              focusPrompt: true,
            });
            onNavigate();
          }}
        >
          <Icon name="plus" />
        </button>
      </div>
    </div>
  );
}

const actionStyle =
  "inline-flex size-[22px] items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground";

interface RowProps {
  thread: Thread;
  project?: string;
  appearance: Appearance;
  status: RowStatus;
  branches?: boolean[];
  compact: boolean;
  now: number;
  current: boolean;
  shortcutTarget: boolean;
  onNavigate: () => void;
  onError: (message: string) => void;
}

export function Row({
  thread,
  project,
  branches,
  appearance,
  status,
  compact,
  current,
  now,
  shortcutTarget,
  onNavigate,
  onError,
}: RowProps) {
  const sdk = useSdk();
  const requests = experimental_useThreadRequests();
  const preview = usePreview();
  const [menuOpen, setMenuOpen] = useState(false);
  function menuChanged(open: boolean) {
    setMenuOpen(open);
    if (open) preview.close();
  }
  const [pending, setPending] = useState(false);
  const { splitProps } = experimental_useSidebarThreadSplit(thread.id);
  const shortcut = useSidebarThreadShortcut(thread.id);
  const statusId = useId();
  const title = thread.displayTitle;
  const time = activityTime(thread);
  const working = status.flags.includes("working");
  const pin = thread.isPinned ? "Unpin" : "Pin";
  async function togglePin() {
    setPending(true);
    try {
      const args = { threadId: thread.id };
      if (thread.isPinned) await sdk.threads.unpin(args);
      else await sdk.threads.pin(args);
    } catch {
      onError(`Could not ${pin.toLowerCase()} “${title}”. Try again.`);
    } finally {
      setPending(false);
    }
  }
  async function archive() {
    setPending(true);
    try {
      await requests.requestArchive([thread.id]);
    } catch {
      onError(`Could not archive “${title}”. Try again.`);
    } finally {
      setPending(false);
    }
  }
  const nested = branches && branches.length > 0;
  const showBadge = project !== undefined && !nested;
  const titleInset = showBadge ? "pl-[9px]" : nested ? "ml-1 pl-3" : "pl-[26px]";
  const hasStatus =
    status.flags.length > 0 || !!status.resolved.rowStatus || status.resolved.indicator !== "none";
  const showStar = compact || (thread.isPinned && !hasStatus);
  const pinSlot = (
    <span className="relative inline-flex w-4 shrink-0 flex-col items-center justify-center">
      {hasStatus && (
        <span
          id={statusId}
          className={
            compact
              ? "mb-0.5"
              : "pointer-events-none absolute group-hover/row:opacity-0 group-has-[:focus-visible]/row:opacity-0"
          }
        >
          <Status status={status} />
        </span>
      )}
      <button
        type="button"
        aria-label={pin + " " + title}
        title={pin}
        className={`inline-flex w-4 shrink-0 items-center justify-center rounded hover:bg-amber-500/10 hover:text-amber-500 ${compact && hasStatus ? "h-3" : "h-[22px]"} ${thread.isPinned ? "text-amber-500" : "text-foreground/40"} ${showStar ? "" : "opacity-0 group-hover/row:opacity-100 group-has-[:focus-visible]/row:opacity-100"}`}
        disabled={pending}
        onClick={togglePin}
      >
        <Icon name="star" size={compact && hasStatus ? 11 : 14} filled={thread.isPinned} />
      </button>
    </span>
  );
  return (
    <div className="flex items-center">
      {nested && <Branches branches={branches} recent={project !== undefined} />}
      <ContextMenu thread={thread} onOpenChange={menuChanged}>
        <div
          className={`group/row relative flex min-h-[30px] min-w-0 flex-1 items-center gap-1 rounded-md pr-1.5 ${titleInset} ${current ? "bg-foreground/[0.065]" : "hover:bg-foreground/[0.045]"}`}
        >
          {current && (
            <span
              aria-hidden
              className={`absolute inset-y-1 left-0 w-[3px] rounded-full ${backgrounds[appearance.color]}`}
            />
          )}
          {showBadge && <Badge name={project} appearance={appearance} />}
          <a
            {...splitProps}
            href={thread.href}
            onMouseEnter={(event) => {
              if (!compact && !menuOpen) preview.schedule(event.currentTarget.parentElement!);
            }}
            onMouseLeave={preview.close}
            onMouseDown={preview.close}
            onBlur={preview.close}
            onFocus={(event) => {
              if (!compact && event.currentTarget.matches(":focus-visible"))
                preview.schedule(event.currentTarget.parentElement!);
            }}
            aria-describedby={hasStatus ? statusId : undefined}
            aria-current={current ? "page" : undefined}
            data-sidebar-thread-id={thread.id}
            data-sidebar-thread-shortcut-target={shortcutTarget ? "" : undefined}
            aria-keyshortcuts={shortcutTarget ? shortcut?.ariaKeyshortcuts : undefined}
            onClick={(event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate();
            }}
            className={`relative flex min-h-[30px] min-w-0 flex-1 items-center gap-1.5 rounded text-inherit no-underline ${showBadge ? "ml-1" : ""}`}
          >
            <span className={`flex-1 truncate ${thread.isUnread || current ? "font-medium" : ""}`}>
              {title}
            </span>
            {shortcut && shortcutTarget ? (
              <kbd className="text-xs">{shortcut.label}</kbd>
            ) : working ? (
              <RunDetails thread={thread} bar />
            ) : (
              project !== undefined &&
              !menuOpen && (
                <time
                  className="shrink-0 text-[11px] tabular-nums text-muted-foreground group-hover/row:hidden group-focus-within/row:hidden"
                  title={new Date(time).toLocaleString()}
                >
                  {elapsed(time, now)}
                </time>
              )
            )}
          </a>
          {!compact && (
            <div
              className={`shrink-0 items-center group-hover/row:flex group-focus-within/row:flex ${menuOpen ? "flex" : "hidden"}`}
            >
              <button
                type="button"
                className={actionStyle}
                disabled={pending}
                title="Archive"
                aria-label={"Archive " + title}
                onClick={archive}
              >
                <Archive size={14} />
              </button>
              <ActionsMenu
                thread={thread}
                onOpenChange={menuChanged}
                trigger={(props) => (
                  <button
                    {...props}
                    className={`${props.className ?? ""} ${actionStyle}`}
                    title="More actions"
                    aria-label={"Actions for " + title}
                  >
                    <Ellipsis size={15} />
                  </button>
                )}
              />
            </div>
          )}
          {pinSlot}
          {preview.anchor && (
            <Preview working={working} thread={thread} anchor={preview.anchor} close={preview.close} />
          )}
        </div>
      </ContextMenu>
    </div>
  );
}
