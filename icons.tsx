import {
  Layers,
  Zap,
  User,
  Box,
  Globe,
  MessageSquare,
  Cpu,
  CodeXml,
  Wallet,
  CreditCard,
  Database,
  Server,
  Terminal,
  GitBranch,
  Bug,
  Bot,
  Rocket,
  Sparkles,
  Flame,
  Sun,
  Moon,
  Heart,
  Leaf,
  Mountain,
  Folder,
  FileText,
  BookOpen,
  NotebookPen,
  Briefcase,
  Calendar,
  Clock,
  ListChecks,
  Palette,
  Camera,
  Music,
  Film,
  Gamepad2,
  Headphones,
  Mic,
  Image,
  Cloud,
  Lock,
  Shield,
  KeyRound,
  House,
  Car,
  Coffee,
  ChartColumn,
  Star,
  SlidersHorizontal,
  ChevronRight,
  ChevronDown,
  Plus,
  type LucideIcon,
} from "lucide-react";

import { backgrounds, iconNames } from "./catalog";
export { backgrounds, iconNames, colorNames } from "./catalog";

const symbols: Record<string, LucideIcon> = {
  Layers,
  Zap,
  User,
  Box,
  Globe,
  Chat: MessageSquare,
  Chip: Cpu,
  Code: CodeXml,
  Wallet,
  Card: CreditCard,
  Database,
  Server,
  Terminal,
  Branch: GitBranch,
  Bug,
  Bot,
  Rocket,
  Sparkles,
  Flame,
  Sun,
  Moon,
  Heart,
  Leaf,
  Mountain,
  Folder,
  File: FileText,
  Book: BookOpen,
  Notes: NotebookPen,
  Briefcase,
  Calendar,
  Clock,
  Tasks: ListChecks,
  Palette,
  Camera,
  Music,
  Film,
  Gamepad: Gamepad2,
  Headphones,
  Mic,
  Image,
  Cloud,
  Lock,
  Shield,
  Key: KeyRound,
  Home: House,
  Car,
  Coffee,
  Chart: ChartColumn,
} satisfies Record<(typeof iconNames)[number], LucideIcon>;

const controls = {
  star: Star,
  settings: SlidersHorizontal,
  right: ChevronRight,
  down: ChevronDown,
  plus: Plus,
};
export function Icon({
  name,
  size = 14,
  filled = false,
}: {
  name: keyof typeof controls;
  size?: number;
  filled?: boolean;
}) {
  const Glyph = controls[name];
  return <Glyph aria-hidden size={size} fill={filled ? "currentColor" : "none"} className="shrink-0" />;
}

export function SymbolIcon({ name, size }: { name: string; size: number }) {
  const Glyph = symbols[name];
  return <Glyph aria-hidden size={size} strokeWidth={size < 14 ? 2.4 : 2} />;
}

export interface Appearance {
  icon: string;
  color: string;
}

export function Badge({
  appearance,
  name,
  large = false,
}: {
  appearance: Appearance;
  name: string;
  large?: boolean;
}) {
  const { icon, color } = appearance;
  return (
    <span
      title={name}
      data-icon={icon}
      data-color={color}
      className={`inline-flex shrink-0 items-center justify-center ${large ? "size-8 rounded-lg" : "size-[17px] rounded-[5px]"} ${backgrounds[color]}`}
    >
      <SymbolIcon name={icon} size={large ? 19 : 11} />
    </span>
  );
}
