import { createStore } from "solid-js/store"
import { createSimpleContext } from "./helper"
import { useSessionWorkspace } from "./session-workspace"

export type SessionView = {
  id: string
  sessionID: string
}

const sessionSplitContext = createSimpleContext({
  name: "SessionSplit",
  init: () => {
    const workspace = useSessionWorkspace()
    const [state, setState] = createStore<{ views: SessionView[]; activeViewID?: string }>({ views: [] })
    let nextViewID = 0

    const createView = (sessionID: string) => ({ id: `session-view-${++nextViewID}`, sessionID })
    const activeView = () => state.views.find((view) => view.id === state.activeViewID)
    const enabled = () => workspace.layout() === "split" && state.views.length === 2

    return {
      enabled,
      views: () => state.views,
      activeViewID: () => state.activeViewID,
      activeSessionID: () => activeView()?.sessionID,
      async openBeside(currentSessionID: string, selectedSessionID: string, order: readonly string[]) {
        const current = createView(currentSessionID)
        const selected = createView(selectedSessionID)
        const currentIndex = order.indexOf(currentSessionID)
        const selectedIndex = order.indexOf(selectedSessionID)
        const selectedFirst =
          currentSessionID !== selectedSessionID &&
          currentIndex !== -1 &&
          selectedIndex !== -1 &&
          selectedIndex < currentIndex
        setState("views", selectedFirst ? [selected, current] : [current, selected])
        setState("activeViewID", selected.id)
        await workspace.setLayout("split")
        return selected.sessionID
      },
      selectSession(sessionID: string) {
        if (!enabled()) return
        const current = activeView()
        if (current?.sessionID === sessionID) return
        const visible = state.views.find((view) => view.sessionID === sessionID && view.id !== current?.id)
        if (visible) {
          setState("activeViewID", visible.id)
          return
        }
        const index = state.views.findIndex((view) => view.id === current?.id)
        if (index === -1) return
        setState("views", index, "sessionID", sessionID)
      },
      activate(viewID: string) {
        const view = state.views.find((item) => item.id === viewID)
        if (!view) return undefined
        setState("activeViewID", view.id)
        return view.sessionID
      },
      toggleActive() {
        if (state.views.length !== 2) return undefined
        const view = state.views.find((item) => item.id !== state.activeViewID)
        if (!view) return undefined
        setState("activeViewID", view.id)
        return view.sessionID
      },
      applyOrder(order: readonly string[]) {
        if (state.views.length !== 2 || state.views[0]?.sessionID === state.views[1]?.sessionID) return
        const first = order.indexOf(state.views[0].sessionID)
        const second = order.indexOf(state.views[1].sessionID)
        if (first === -1 || second === -1 || first < second) return
        setState("views", [state.views[1], state.views[0]])
      },
      async collapse() {
        const sessionID = activeView()?.sessionID
        await workspace.setLayout("focus")
        return sessionID
      },
      async removeSession(sessionID: string) {
        if (!enabled()) return undefined
        const remaining = state.views.find((view) => view.sessionID !== sessionID)?.sessionID
        setState("views", [])
        setState("activeViewID", undefined)
        await workspace.setLayout("focus")
        return remaining
      },
    }
  },
})

export function useSessionSplit() {
  return sessionSplitContext.use()
}

export const SessionSplitProvider = sessionSplitContext.provider
