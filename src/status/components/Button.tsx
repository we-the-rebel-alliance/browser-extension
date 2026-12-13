import { Show, type JSX } from "solid-js"
import { Icon, type IconName } from "./Icon"

export function Button(props: {
  variant?: "neutral" | "contrast" | "ghost"
  size?: "small" | "normal" | "large"
  icon?: IconName
  type?: "button" | "submit" | "reset"
  disabled?: boolean
  onClick?: JSX.EventHandlerUnion<HTMLButtonElement, MouseEvent>
  class?: string
  children?: JSX.Element
}) {
  return (
    <button
      type={props.type ?? "button"}
      disabled={props.disabled}
      onClick={props.onClick}
      data-component="button-v2"
      data-variant={props.variant ?? "neutral"}
      data-size={props.size ?? "normal"}
      class={props.class}
    >
      <Show when={props.icon}>{(name) => <Icon name={name()} size="small" />}</Show>
      {props.children}
    </button>
  )
}
