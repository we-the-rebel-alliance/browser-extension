import type { JSX } from "solid-js"

export function TextInput(props: {
  appearance?: "default" | "large"
  surface?: "default" | "layer-1"
  id?: string
  value?: string
  onInput?: JSX.EventHandlerUnion<HTMLInputElement, InputEvent>
  onBlur?: JSX.EventHandlerUnion<HTMLInputElement, FocusEvent>
  onKeyDown?: JSX.EventHandlerUnion<HTMLInputElement, KeyboardEvent>
  maxlength?: number
  placeholder?: string
  "aria-label"?: string
  autocomplete?: string
  spellcheck?: boolean
  disabled?: boolean
  class?: string
}) {
  return (
    <input
      type="text"
      id={props.id}
      value={props.value ?? ""}
      onInput={props.onInput}
      onBlur={props.onBlur}
      onKeyDown={props.onKeyDown}
      maxLength={props.maxlength}
      placeholder={props.placeholder}
      aria-label={props["aria-label"]}
      autocomplete={props.autocomplete}
      spellcheck={props.spellcheck}
      disabled={props.disabled}
      data-component="text-input-v2"
      data-appearance={props.appearance ?? "default"}
      data-surface={props.surface ?? "default"}
      class={props.class}
    />
  )
}
