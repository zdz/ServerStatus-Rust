import type { JSX } from "@solidjs/web";

interface LinkProps {
  class?: string;
  text?: string;
  to: string;
  children?: JSX.Element;
}

export function Link(props: LinkProps) {
  return (
    <a
      class={props.class}
      href={props.to}
      target="_blank"
      rel="noopener noreferrer"
    >
      {props.children ?? props.text}
    </a>
  );
}

export default Link;
