import {
  siAlpinelinux,
  siAndroid,
  siApple,
  siArchlinux,
  siCentos,
  siDebian,
  siFreebsd,
  siLinux,
  siRaspberrypi,
  siUbuntu,
  type SimpleIcon,
} from "simple-icons";
import { SimpleIconSvg } from "./Icons";

type OsIconEntry = Pick<SimpleIcon, "path" | "title">;

const WINDOWS_ICON: OsIconEntry = {
  title: "Windows",
  path: "M0 3.449L9.75 2.1v9.451H0m10.949-9.602L24 0v11.4H10.949M0 12.6h9.75v9.451L0 20.699M10.949 12.6H24V24l-12.9-1.801",
};

const OS_ICON_MAP: Record<string, OsIconEntry> = {
  alpine: siAlpinelinux,
  android: siAndroid,
  arch: siArchlinux,
  centos: siCentos,
  debian: siDebian,
  freebsd: siFreebsd,
  macos: siApple,
  pi: siRaspberrypi,
  ubuntu: siUbuntu,
  windows: WINDOWS_ICON,
};

export function OsIcon(props: { os?: string; class?: string }) {
  const icon = () => OS_ICON_MAP[props.os?.toLowerCase() ?? ""] ?? siLinux;

  return (
    <SimpleIconSvg
      icon={icon()}
      label={icon().title}
      class={props.class ?? "h-3.5 w-3.5 shrink-0"}
    />
  );
}

export default OsIcon;
