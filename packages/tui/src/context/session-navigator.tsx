import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal } from "solid-js"
import { createSimpleContext } from "./helper"
import { useConfig } from "../config"
import { useStorage } from "./storage"
import { SESSION_SIDEBAR_WIDTH, sessionTabsFitVertically } from "../ui/layout"
import { useSessionNavigation, useSessionSummaries, type SessionSummary } from "../session-navigation"

type State = {
  visible: boolean
  order: string[]
}

const sessionNavigatorContext = createSimpleContext({
  name: "SessionNavigator",
  init: () => {
    const config = useConfig().data
    const dimensions = useTerminalDimensions()
    const sessionSummaries = useSessionSummaries()
    const navigation = useSessionNavigation()
    const [state, update] = useStorage().store<State>("session-navigator-sidebar", {
      initial: { visible: true, order: [] },
    })
    const [optimisticOrder, setOptimisticOrder] = createSignal<readonly string[]>()
    let pendingMove: Promise<void> | undefined
    const sidebar = () => config.tabs.enabled && state.visible && sessionTabsFitVertically(dimensions().width)
    const summaries = createMemo(() => {
      const positions = new Map((optimisticOrder() ?? state.order ?? []).map((sessionID, index) => [sessionID, index]))
      return sessionSummaries().toSorted((a, b) => {
        const aPosition = positions.get(a.sessionID)
        const bPosition = positions.get(b.sessionID)
        if (aPosition === undefined && bPosition === undefined) return 0
        if (aPosition === undefined) return 1
        if (bPosition === undefined) return -1
        return aPosition - bPosition
      })
    })
    return {
      visible: () => state.visible,
      summaries,
      navigation,
      cycle(direction: 1 | -1) {
        const summary = cycleSessionSummaries(summaries(), navigation.current(), direction)
        if (summary) navigation.select(summary.sessionID)
      },
      sidebar,
      sidebarWidth() {
        return sidebar() ? SESSION_SIDEBAR_WIDTH : 0
      },
      hidden() {
        return !state.visible
      },
      toggleVisible() {
        return update((draft) => {
          draft.visible = !draft.visible
        })
      },
      move(sessionID: string, index: number) {
        const current = summaries().map((summary) => summary.sessionID)
        const from = current.indexOf(sessionID)
        const target = Math.max(0, Math.min(current.length - 1, index))
        if (from === -1 || from === target) return Promise.resolve()
        const order = current.filter((id) => id !== sessionID)
        order.splice(target, 0, sessionID)
        setOptimisticOrder(order)
        const operation = update((draft) => {
          draft.order = order
        })
        pendingMove = operation
        operation.then(
          () => {
            if (pendingMove === operation) setOptimisticOrder(undefined)
          },
          () => {
            if (pendingMove === operation) setOptimisticOrder(undefined)
          },
        )
        return operation
      },
    }
  },
})

export function useSessionNavigator() {
  return sessionNavigatorContext.use()
}

export const SessionNavigatorProvider = sessionNavigatorContext.provider

function cycleSessionSummaries(summaries: readonly SessionSummary[], current: string | undefined, direction: 1 | -1) {
  if (summaries.length === 0) return undefined
  const index = summaries.findIndex((summary) => summary.sessionID === current)
  const start = index === -1 ? (direction === 1 ? -1 : 0) : index
  return summaries[(start + direction + summaries.length) % summaries.length]
}
