import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Cpu,
  FileText,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  Map as MapGlyph,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  Server,
  Settings,
  Shield,
  Sun,
  Trash2,
  TriangleAlert,
  Zap,
  type IconNode,
} from "lucide";
import { siGithub, type SimpleIcon } from "simple-icons";

export interface IconProps {
  class?: string;
}

function renderLucideNode([tag, attrs]: IconNode[number]) {
  switch (tag) {
    case "path":
      return <path {...attrs} />;
    case "rect":
      return <rect {...attrs} />;
    case "circle":
      return <circle {...attrs} />;
    case "line":
      return <line {...attrs} />;
    case "polygon":
      return <polygon {...attrs} />;
    case "polyline":
      return <polyline {...attrs} />;
    case "ellipse":
      return <ellipse {...attrs} />;
    default:
      return null;
  }
}

export function LucideIcon(props: IconProps & { icon: IconNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      class={props.class}
    >
      {props.icon.map(renderLucideNode)}
    </svg>
  );
}

export function SimpleIconSvg(
  props: IconProps & {
    icon: Pick<SimpleIcon, "path" | "title">;
    label?: string;
  }
) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : "true"}
      class={props.class}
    >
      {props.label ? <title>{props.label}</title> : null}
      <path d={props.icon.path} />
    </svg>
  );
}

export function SunIcon(props: IconProps) {
  return <LucideIcon icon={Sun} class={props.class} />;
}

export function MoonIcon(props: IconProps) {
  return <LucideIcon icon={Moon} class={props.class} />;
}

export function GithubIcon(props: IconProps) {
  return <SimpleIconSvg icon={siGithub} class={props.class} />;
}

export function ServerStackIcon(props: IconProps) {
  return <LucideIcon icon={Server} class={props.class} />;
}

export function ElectronicsIcon(props: IconProps) {
  return <LucideIcon icon={Cpu} class={props.class} />;
}

export function CalendarIcon(props: IconProps) {
  return <LucideIcon icon={Calendar} class={props.class} />;
}

export function ThunderboltIcon(props: IconProps) {
  return <LucideIcon icon={Zap} class={props.class} />;
}

export function WarningIcon(props: IconProps) {
  return <LucideIcon icon={TriangleAlert} class={props.class} />;
}

export function ShieldIcon(props: IconProps) {
  return <LucideIcon icon={Shield} class={props.class} />;
}

export function LockIcon(props: IconProps) {
  return <LucideIcon icon={Lock} class={props.class} />;
}

export function KeyRoundIcon(props: IconProps) {
  return <LucideIcon icon={KeyRound} class={props.class} />;
}

export function FingerprintIcon(props: IconProps) {
  return <LucideIcon icon={Fingerprint} class={props.class} />;
}

export function LogOutIcon(props: IconProps) {
  return <LucideIcon icon={LogOut} class={props.class} />;
}

export function PlusIcon(props: IconProps) {
  return <LucideIcon icon={Plus} class={props.class} />;
}

export function TrashIcon(props: IconProps) {
  return <LucideIcon icon={Trash2} class={props.class} />;
}

export function RefreshIcon(props: IconProps) {
  return <LucideIcon icon={RefreshCw} class={props.class} />;
}

export function SettingsIcon(props: IconProps) {
  return <LucideIcon icon={Settings} class={props.class} />;
}

export function ArrowLeftIcon(props: IconProps) {
  return <LucideIcon icon={ArrowLeft} class={props.class} />;
}

export function ChevronRightIcon(props: IconProps) {
  return <LucideIcon icon={ChevronRight} class={props.class} />;
}

export function ChevronDownIcon(props: IconProps) {
  return <LucideIcon icon={ChevronDown} class={props.class} />;
}

export function AlertCircleIcon(props: IconProps) {
  return <LucideIcon icon={CircleAlert} class={props.class} />;
}

export function CheckCircleIcon(props: IconProps) {
  return <LucideIcon icon={CheckCircle2} class={props.class} />;
}

export function FileTextIcon(props: IconProps) {
  return <LucideIcon icon={FileText} class={props.class} />;
}

export function MapIcon(props: IconProps) {
  return <LucideIcon icon={MapGlyph} class={props.class} />;
}

export function MapPinIcon(props: IconProps) {
  return <LucideIcon icon={MapPin} class={props.class} />;
}
