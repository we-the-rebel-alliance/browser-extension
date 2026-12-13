import type { JSX } from "solid-js"

export function Tooltip(props: { placement?: "top" | "bottom"; value: JSX.Element; children: JSX.Element }) {
  return (
    <span data-component="tooltip-v2" data-placement={props.placement ?? "top"}>
      {props.children}
      <span role="tooltip" data-slot="tooltip-v2-content">
        {props.value}
      </span>
    </span>
  )
}
