import { useState } from "react";
import { Archive, Ellipsis } from "lucide-react";
import {
  experimental_ThreadActionsContextMenu as ContextMenu,
  experimental_ThreadActionsMenu as ActionsMenu,
  experimental_useThreadRequests,
  experimental_useSidebarThreadSplit,
  useSidebarThreadShortcut,
  useSdk,
  type PluginSidebarThread as Thread,
} from "@get-bb/plugin-sdk/app";
import { Badge, Icon, backgrounds, type Appearance } from "./icons";
import { activityTime, elapsed } from "./model";
import { Status, type RowStatus } from "./status";
import { Preview, usePreview } from "./preview";

function Branches({ branches }: { branches: boolean[] }) {
  return (
    <span aria-hidden className="flex shrink-0 self-stretch text-foreground/20">
      {branches.map((continues, i) => (
        <span key={i} className="relative w-[18px]">
          {continues && <span className="absolute inset-y-0 left-2 border-l border-current" />}
          {i === branches.length - 1 && (
            <span className="absolute left-2 top-0 h-1/2 w-3 rounded-bl-lg border-b border-l border-current" />
          )}
        </span>
      ))}
    </span>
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
  const title = thread.displayTitle;
  const time = activityTime(thread);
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
  return (
    <div className="flex items-center">
      {branches && <Branches branches={branches} />}
      <ContextMenu thread={thread} onOpenChange={menuChanged}>
        <div
          className={`group/row relative flex min-h-[30px] min-w-0 flex-1 items-center gap-1 rounded-md px-1.5 ${current ? "bg-foreground/[0.065]" : "hover:bg-foreground/[0.045]"}`}
        >
          {current && (
            <span
              aria-hidden
              className={`absolute inset-y-1 left-0 w-[3px] rounded-full ${backgrounds[appearance.color]}`}
            />
          )}
          {project !== undefined && <Badge name={project} appearance={appearance} />}
          <button
            type="button"
            aria-label={pin + " " + title}
            title={pin}
            className={`inline-flex h-[22px] w-4 shrink-0 items-center justify-center rounded hover:bg-amber-500/10 hover:text-amber-500 ${thread.isPinned ? "text-amber-500" : compact ? "text-foreground/30" : "text-foreground/40 opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100"}`}
            disabled={pending}
            onClick={togglePin}
          >
            <Icon name="star" filled={thread.isPinned} />
          </button>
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
            aria-current={current ? "page" : undefined}
            data-sidebar-thread-id={thread.id}
            data-sidebar-thread-shortcut-target={shortcutTarget ? "" : undefined}
            aria-keyshortcuts={shortcutTarget ? shortcut?.ariaKeyshortcuts : undefined}
            onClick={(event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) onNavigate();
            }}
            className="flex min-h-[30px] min-w-0 flex-1 items-center gap-1.5 rounded text-inherit no-underline"
          >
            <Status status={status} />
            <span className={`flex-1 truncate ${thread.isUnread || current ? "font-medium" : ""}`}>
              {title}
            </span>
            {shortcut && shortcutTarget ? (
              <kbd className="text-xs">{shortcut.label}</kbd>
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
          {preview.anchor && <Preview thread={thread} anchor={preview.anchor} close={preview.close} />}
        </div>
      </ContextMenu>
    </div>
  );
}
