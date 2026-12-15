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
};

export const backgrounds: Record<string, string> = {
  Rose: "bg-rose-600 text-white",
  Red: "bg-red-500 text-black",
  Orange: "bg-orange-400 text-black",
  Amber: "bg-amber-400 text-black",
  Yellow: "bg-yellow-300 text-black",
  Lime: "bg-lime-400 text-black",
  Green: "bg-green-600 text-white",
  Emerald: "bg-emerald-400 text-black",
  Teal: "bg-teal-700 text-white",
  Cyan: "bg-cyan-400 text-black",
  Blue: "bg-blue-600 text-white",
  Indigo: "bg-indigo-600 text-white",
  Violet: "bg-violet-500 text-white",
  Purple: "bg-purple-700 text-white",
  Pink: "bg-pink-400 text-black",
  Slate: "bg-slate-600 text-white",
};

export const iconNames = Object.keys(symbols);
export const colorNames = Object.keys(backgrounds);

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
      className={`inline-flex shrink-0 items-center justify-center shadow-sm ${large ? "size-8 rounded-lg" : "size-[17px] rounded-[5px]"} ${backgrounds[color]}`}
    >
      <SymbolIcon name={icon} size={large ? 19 : 11} />
    </span>
  );
}
