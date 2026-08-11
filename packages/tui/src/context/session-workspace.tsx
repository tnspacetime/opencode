import { createSimpleContext } from "./helper"
import { useStorage } from "./storage"

export const SESSION_LAYOUTS = ["native", "focus", "split"] as const

export type SessionLayout = (typeof SESSION_LAYOUTS)[number]

export function nextSessionLayout(layout: SessionLayout) {
  return layout === "native" ? "focus" : "native"
}

const sessionWorkspaceContext = createSimpleContext({
  name: "SessionWorkspace",
  init: () => {
    const [state, update] = useStorage().store<{ layout: SessionLayout }>("session-workspace", {
      initial: { layout: "native" },
    })
    return {
      layout: () => state.layout,
      setLayout(layout: SessionLayout) {
        return update((draft) => {
          draft.layout = layout
        })
      },
      cycleLayout() {
        return update((draft) => {
          draft.layout = nextSessionLayout(draft.layout)
        })
      },
    }
  },
})

export function useSessionWorkspace() {
  return sessionWorkspaceContext.use()
}

export const SessionWorkspaceProvider = sessionWorkspaceContext.provider
