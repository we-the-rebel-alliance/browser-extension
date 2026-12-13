import { createEffect, createSignal, For, onCleanup, Show } from "solid-js"
import { Portal } from "solid-js/web"
import { Icon } from "./Icon"

export function Select<T>(props: {
  options: readonly T[]
  current: T | undefined
  value: (option: T) => string
  label: (option: T) => string
  placement?: "bottom-start" | "bottom-end"
  gutter?: number
  onSelect: (option: T | undefined) => void
}) {
  const [open, setOpen] = createSignal(false)
  const [coords, setCoords] = createSignal<{ top: number; left?: number; right?: number }>({ top: 0, left: 0 })
  let trigger!: HTMLButtonElement
  let listbox: HTMLDivElement | undefined

  const updatePosition = () => {
    const rect = trigger.getBoundingClientRect()
    const gutter = props.gutter ?? 6
    if (props.placement === "bottom-end") {
      setCoords({ top: rect.bottom + gutter, right: Math.max(8, window.innerWidth - rect.right) })
    } else {
      setCoords({ top: rect.bottom + gutter, left: Math.max(8, rect.left) })
    }
  }

  const close = () => setOpen(false)

  createEffect(() => {
    if (!open()) return
    updatePosition()
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (target && !trigger.contains(target) && !listbox?.contains(target)) close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        close()
        trigger.focus()
      }
    }
    const onScrollOrResize = () => updatePosition()
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    window.addEventListener("resize", onScrollOrResize)
    window.addEventListener("scroll", onScrollOrResize, true)
    onCleanup(() => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("resize", onScrollOrResize)
      window.removeEventListener("scroll", onScrollOrResize, true)
    })
  })

  return (
    <div data-component="select-v2" data-appearance="inline">
      <button
        ref={trigger}
        type="button"
        data-slot="select-v2-trigger"
        aria-haspopup="listbox"
        aria-expanded={open()}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span data-slot="select-v2-value-text">{props.current ? props.label(props.current) : ""}</span>
        <Icon name="outline-chevron-down" size="small" />
      </button>
      <Show when={open()}>
        <Portal>
          <div
            ref={listbox}
            role="listbox"
            data-slot="select-v2-listbox"
            style={{
              top: `${coords().top}px`,
              ...(coords().left !== undefined ? { left: `${coords().left}px` } : {}),
              ...(coords().right !== undefined ? { right: `${coords().right}px` } : {}),
            }}
          >
            <For each={props.options}>
              {(option) => {
                const selected = () => (props.current ? props.value(props.current) === props.value(option) : false)
                return (
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected()}
                    data-slot="select-v2-option"
                    onClick={() => {
                      props.onSelect(option)
                      close()
                      trigger.focus()
                    }}
                  >
                    <span>{props.label(option)}</span>
                    <Show when={selected()}>
                      <Icon name="check" size="small" />
                    </Show>
                  </button>
                )
              }}
            </For>
          </div>
        </Portal>
      </Show>
    </div>
  )
}
