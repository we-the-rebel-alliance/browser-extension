import { createSignal, For, Show } from "solid-js"

export type ToastOptions = {
  title: string
  description?: string
  variant?: "success" | "info" | "warn"
}

type ToastEntry = ToastOptions & { id: number }

let nextId = 1
const [toasts, setToasts] = createSignal<ToastEntry[]>([])

export function showToast(options: ToastOptions) {
  const id = nextId++
  setToasts((list) => [...list, { ...options, id }])
  setTimeout(() => {
    setToasts((list) => list.filter((entry) => entry.id !== id))
  }, 3500)
}

function ToastRegion() {
  return (
    <div data-component="toast-region" aria-live="polite" aria-atomic="true">
      <For each={toasts()}>
        {(entry) => (
          <div
            role="status"
            data-component="toast"
            data-variant={entry.variant ?? "info"}
            onClick={() => setToasts((list) => list.filter((item) => item.id !== entry.id))}
          >
            <div data-slot="toast-title">{entry.title}</div>
            <Show when={entry.description}>
              {(description) => <div data-slot="toast-description">{description()}</div>}
            </Show>
          </div>
        )}
      </For>
    </div>
  )
}

export const Toast = {
  Region: ToastRegion,
}
