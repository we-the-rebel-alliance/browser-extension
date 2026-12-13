import { createContext, createEffect, createSignal, onCleanup, Show, useContext, type Accessor, type JSX } from "solid-js"
import { Portal } from "solid-js/web"

type MenuContextValue = {
  open: Accessor<boolean>
  setOpen: (next: boolean) => void
  placement: "bottom-start" | "bottom-end"
  gutter: number
  triggerEl: () => HTMLElement | undefined
  setTriggerEl: (el: HTMLElement) => void
  contentEl: () => HTMLElement | undefined
  setContentEl: (el: HTMLElement) => void
}

const MenuContext = createContext<MenuContextValue>()
const RadioContext = createContext<{ value: Accessor<string>; onChange: (value: string) => void }>()

function useMenu() {
  const ctx = useContext(MenuContext)
  if (!ctx) throw new Error("Menu components must be used inside <Menu>")
  return ctx
}

function MenuRoot(props: { placement?: "bottom-start" | "bottom-end"; gutter?: number; children: JSX.Element }) {
  const [open, setOpen] = createSignal(false)
  let trigger: HTMLElement | undefined
  let content: HTMLElement | undefined

  createEffect(() => {
    if (!open()) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (target && !trigger?.contains(target) && !content?.contains(target)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        setOpen(false)
        trigger?.focus()
      }
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    onCleanup(() => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    })
  })

  return (
    <MenuContext.Provider
      value={{
        open,
        setOpen,
        placement: props.placement ?? "bottom-start",
        gutter: props.gutter ?? 4,
        triggerEl: () => trigger,
        setTriggerEl: (el) => (trigger = el),
        contentEl: () => content,
        setContentEl: (el) => (content = el),
      }}
    >
      {props.children}
    </MenuContext.Provider>
  )
}

function MenuTrigger(props: { class?: string; "aria-label"?: string; children: JSX.Element }) {
  const menu = useMenu()
  return (
    <button
      ref={(el) => menu.setTriggerEl(el)}
      type="button"
      class={props.class}
      aria-label={props["aria-label"]}
      aria-haspopup="menu"
      aria-expanded={menu.open()}
      onClick={() => menu.setOpen(!menu.open())}
    >
      {props.children}
    </button>
  )
}

function MenuPortal(props: { children: JSX.Element }) {
  const menu = useMenu()
  return (
    <Show when={menu.open()}>
      <Portal>{props.children}</Portal>
    </Show>
  )
}

function MenuContent(props: { class?: string; children: JSX.Element }) {
  const menu = useMenu()
  const [pos, setPos] = createSignal<{ top: number; left?: number; right?: number }>({ top: 0, left: 0 })

  const update = () => {
    const el = menu.triggerEl()
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (menu.placement === "bottom-end") {
      setPos({ top: rect.bottom + menu.gutter, right: Math.max(8, window.innerWidth - rect.right) })
    } else {
      setPos({ top: rect.bottom + menu.gutter, left: Math.max(8, rect.left) })
    }
  }

  createEffect(() => {
    if (!menu.open()) return
    update()
    window.addEventListener("resize", update)
    window.addEventListener("scroll", update, true)
    onCleanup(() => {
      window.removeEventListener("resize", update)
      window.removeEventListener("scroll", update, true)
    })
  })

  return (
    <div
      ref={(el) => menu.setContentEl(el)}
      role="menu"
      data-component="menu-v2-content"
      class={props.class}
      style={{
        top: `${pos().top}px`,
        ...(pos().left !== undefined ? { left: `${pos().left}px` } : {}),
        ...(pos().right !== undefined ? { right: `${pos().right}px` } : {}),
      }}
    >
      {props.children}
    </div>
  )
}

function MenuRadioGroup(props: { value: string; onChange: (value: string) => void; children: JSX.Element }) {
  return (
    <RadioContext.Provider value={{ value: () => props.value, onChange: props.onChange }}>
      <div role="group">{props.children}</div>
    </RadioContext.Provider>
  )
}

function MenuRadioItem(props: {
  value: string
  closeOnSelect?: boolean
  shortcut?: JSX.Element
  children: JSX.Element
}) {
  const menu = useMenu()
  const radio = useContext(RadioContext)
  const checked = () => radio?.value() === props.value
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={checked()}
      data-component="menu-v2-item"
      data-checked={checked() ? "" : undefined}
      onClick={() => {
        radio?.onChange(props.value)
        if (props.closeOnSelect !== false) {
          menu.setOpen(false)
          menu.triggerEl()?.focus()
        }
      }}
    >
      <span data-slot="menu-v2-item-indicator" aria-hidden="true" />
      <span data-slot="menu-v2-item-content">{props.children}</span>
      <Show when={props.shortcut}>
        {(shortcut) => <span data-slot="menu-v2-item-shortcut">{shortcut()}</span>}
      </Show>
    </button>
  )
}

export const Menu = Object.assign(MenuRoot, {
  Trigger: MenuTrigger,
  Portal: MenuPortal,
  Content: MenuContent,
  RadioGroup: MenuRadioGroup,
  RadioItem: MenuRadioItem,
})
