import type { JSX } from "solid-js"

export function IconButton(props: {
  variant?: "ghost" | "ghost-muted" | "neutral" | "contrast"
  size?: "small" | "normal" | "large"
  icon: JSX.Element
  "aria-label"?: string
  disabled?: boolean
  onClick?: JSX.EventHandlerUnion<HTMLButtonElement, MouseEvent>
  class?: string
}) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      aria-label={props["aria-label"]}
      data-component="icon-button-v2"
      data-variant={props.variant ?? "ghost"}
      data-size={props.size ?? "normal"}
      class={props.class}
    >
      {props.icon}
    </button>
  )
}
