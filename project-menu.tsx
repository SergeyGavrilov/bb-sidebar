import { useLayoutEffect, useRef, useState } from "react";
import { Check, Shuffle, X } from "lucide-react";
import { backgrounds, Badge, colorNames, iconNames, Icon, SymbolIcon, type Appearance } from "./icons";

interface ProjectMenuProps {
  name: string;
  open: boolean;
  appearance: Appearance;
  toggle: () => void;
  chooseIcon: (icon?: string) => void;
  chooseColor: (color?: string) => void;
}

const choiceClass =
  "flex size-7 items-center justify-center rounded-md hover:bg-foreground/10 aria-pressed:bg-foreground/10 aria-pressed:ring-1 aria-pressed:ring-foreground/50";

function ChoiceHeading({ label, shuffle }: { label: string; shuffle: () => void }) {
  return (
    <div className="mb-1 mt-2 flex items-center justify-between text-xs font-medium">
      {label}
      <button
        type="button"
        className="flex items-center gap-1 rounded px-1 py-0.5 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
        aria-label={"Random " + label.toLowerCase()}
        title="Pick automatically"
        onClick={shuffle}
      >
        <Shuffle aria-hidden size={12} /> Random
      </button>
    </div>
  );
}

function Picker({
  name,
  appearance,
  chooseIcon,
  chooseColor,
  close,
  anchor,
}: Pick<ProjectMenuProps, "name" | "appearance" | "chooseIcon" | "chooseColor"> & {
  close: () => void;
  anchor: HTMLElement;
}) {
  const panel = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = panel.current!;
    // A native popover stays in the plugin's CSS scope and escapes sidebar clipping.
    element.showPopover?.();
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      const left = Math.min(rect.left, window.innerWidth - element.offsetWidth - 8);
      const top = Math.min(rect.bottom + 5, window.innerHeight - element.offsetHeight - 8);
      element.style.left = Math.max(8, left) + "px";
      element.style.top = Math.max(8, top) + "px";
    };
    position();
    element.focus({ preventScroll: true });
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("resize", position);
    };
  }, [anchor]);

  return (
    <div
      ref={panel}
      popover="auto"
      tabIndex={-1}
      role="dialog"
      aria-label={"Appearance of " + name}
      onToggle={(event) => {
        if (event.newState === "closed") close();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
          anchor.focus({ preventScroll: true });
        }
      }}
      className="fixed inset-auto m-0 max-h-[calc(100dvh-16px)] w-[284px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-border bg-background p-3 text-foreground shadow-xl outline-none"
    >
      <div className="flex items-center gap-2">
        <Badge name={name} appearance={appearance} large />
        <span className="flex-1 truncate text-sm font-medium">{name}</span>
        <button
          aria-label="Close"
          className={choiceClass}
          onClick={() => {
            close();
            anchor.focus({ preventScroll: true });
          }}
        >
          <X size={15} />
        </button>
      </div>
      <ChoiceHeading label="Icon" shuffle={() => chooseIcon()} />
      <div className="grid gap-1" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(28px, 1fr))" }}>
        {iconNames.map((icon) => (
          <button
            key={icon}
            type="button"
            title={icon}
            aria-label={icon}
            aria-pressed={icon === appearance.icon}
            className={choiceClass}
            onClick={() => chooseIcon(icon)}
          >
            <SymbolIcon name={icon} size={16} />
          </button>
        ))}
      </div>
      <ChoiceHeading label="Background" shuffle={() => chooseColor()} />
      <div className="grid gap-1" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(28px, 1fr))" }}>
        {colorNames.map((color) => (
          <button
            key={color}
            type="button"
            title={color}
            aria-label={color}
            aria-pressed={color === appearance.color}
            className={choiceClass}
            onClick={() => chooseColor(color)}
          >
            <span
              className={`inline-flex size-5 items-center justify-center rounded-md ${backgrounds[color]}`}
            >
              {appearance.color === color && <Check size={14} strokeWidth={3} />}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function ProjectMenu({ open, toggle, ...props }: ProjectMenuProps) {
  const [editing, setEditing] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const { name, appearance } = props;
  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-1.5"
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setEditing(true);
      }}
    >
      <button
        ref={anchor}
        type="button"
        className="inline-flex shrink-0 rounded-md hover:ring-2 hover:ring-foreground/20"
        aria-haspopup="dialog"
        aria-expanded={editing}
        aria-label={"Customize " + name}
        title="Change icon and background"
        onClick={() => setEditing(true)}
      >
        <Badge name={name} appearance={appearance} />
      </button>
      <button
        aria-expanded={open}
        onClick={toggle}
        className="flex min-h-8 min-w-0 flex-1 items-center gap-1.5 rounded text-left text-[12px] font-medium text-foreground/85"
      >
        <span className="truncate" title={name}>
          {name}
        </span>
        <span
          className={
            open ? "opacity-0 group-hover:opacity-70 group-focus-within:opacity-70" : "opacity-70"
          }
        >
          <Icon name={open ? "down" : "right"} size={12} />
        </span>
      </button>
      {editing && anchor.current && (
        <Picker {...props} close={() => setEditing(false)} anchor={anchor.current} />
      )}
    </div>
  );
}
