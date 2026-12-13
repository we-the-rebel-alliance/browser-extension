import type { JSX } from "solid-js"

export function Switch(props: {
  checked: boolean
  disabled?: boolean
  hideLabel?: boolean
  onChange: (checked: boolean) => void
  children?: JSX.Element
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      disabled={props.disabled}
      data-component="switch"
      data-checked={props.checked ? "" : undefined}
      onClick={() => {
        if (!props.disabled) props.onChange(!props.checked)
      }}
    >
      <span data-slot="switch-track" aria-hidden="true">
        <span data-slot="switch-thumb" />
      </span>
      <span class={props.hideLabel ? "sr-only" : undefined}>{props.children}</span>
    </button>
  )
}
