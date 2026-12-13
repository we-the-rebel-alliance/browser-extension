import type { JSX } from "solid-js"

function FieldRoot(props: { children: JSX.Element; class?: string }) {
  return (
    <label data-component="field-v2" class={props.class}>
      {props.children}
    </label>
  )
}

function FieldLabel(props: { children: JSX.Element; class?: string }) {
  return (
    <span data-slot="field-v2-label" class={props.class}>
      {props.children}
    </span>
  )
}

export const Field = Object.assign(FieldRoot, {
  Label: FieldLabel,
})
