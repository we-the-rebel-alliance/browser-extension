import type { JSX } from "solid-js"

export type IconName =
  | "check"
  | "copy"
  | "refresh"
  | "info"
  | "outline-chevron-down"
  | "outline-chevron-right"

const PATHS: Record<IconName, JSX.Element> = {
  check: <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />,
  copy: (
    <>
      <rect x="5.5" y="5.5" width="7.5" height="8" rx="1.25" />
      <path d="M3.5 10.5H3a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v.5" />
    </>
  ),
  refresh: (
    <>
      <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9" />
      <path d="M13.5 2.5v3h-3" />
    </>
  ),
  info: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M8 7.5V11" />
      <circle cx="8" cy="5.2" r="0.6" fill="currentColor" stroke="none" />
    </>
  ),
  "outline-chevron-down": <path d="M4.5 6.25 8 9.75l3.5-3.5" />,
  "outline-chevron-right": <path d="M6.25 4.5 9.75 8l-3.5 3.5" />,
}

export function Icon(props: { name: IconName; size?: "small" | "normal" | "large"; class?: string }) {
  return (
    <span data-component="icon" data-size={props.size ?? "normal"} class={props.class} aria-hidden="true">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        {PATHS[props.name]}
      </svg>
    </span>
  )
}
