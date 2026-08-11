import type { Accessor } from "solid-js"
import { SessionTabs, type SessionTabsController } from "./session-tabs"
import { useSessionTabs } from "../context/session-tabs"
import type { SessionNavigation, SessionSummary } from "../session-navigation"

export function SessionNavigatorSidebar(props: {
  summaries: Accessor<readonly SessionSummary[]>
  navigation: SessionNavigation
  onMove: (sessionID: string, index: number) => void
}) {
  const tabs = useSessionTabs()
  const controller = {
    tabs: () =>
      props.summaries().map((summary) => ({
        sessionID: summary.sessionID,
        title: summary.title,
      })),
    current: props.navigation.current,
    select: props.navigation.select,
    close: props.navigation.close,
    move: props.onMove,
    newTab: () => tabs.newTab(),
    status: tabs.status,
  } satisfies SessionTabsController

  return <SessionTabs orientation="vertical" verticalMarker="status" controller={controller} />
}
