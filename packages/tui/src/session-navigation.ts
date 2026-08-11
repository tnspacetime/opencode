import { withTimestampedFallback } from "@opencode-ai/util/session-title-fallback"
import { createMemo } from "solid-js"
import type { SessionTabUnread } from "./context/session-tabs-model"
import { useData } from "./context/data"
import { useSessionTabs } from "./context/session-tabs"
import { projectName } from "./util/project"

export type SessionSummary = {
  sessionID: string
  title: string
  project: string
  directory: string
  busy: boolean
  attention: boolean
  unread: SessionTabUnread | undefined
}

export function useSessionSummaries() {
  const data = useData()
  const tabs = useSessionTabs()

  return createMemo<readonly SessionSummary[]>(() =>
    tabs.tabs().map((tab) => {
      const session = data.session.get(tab.sessionID)
      const status = tabs.status(tab.sessionID)
      const directory = session?.location.directory ?? ""
      return {
        sessionID: tab.sessionID,
        title: session?.title ?? tab.title ?? (session ? withTimestampedFallback(session) : "Untitled session"),
        project: session ? (projectName(data.project.get(session.projectID), directory) ?? "") : "",
        directory,
        busy: status.busy,
        attention: status.attention,
        unread: status.unread,
      }
    }),
  )
}

export function useSessionNavigation() {
  const tabs = useSessionTabs()
  return {
    current: tabs.current,
    select: (sessionID: string) => tabs.select(sessionID),
    close: (sessionID?: string) => tabs.close(sessionID),
    move: (sessionID: string, index: number) => tabs.move(sessionID, index),
    previous: () => tabs.previous(),
  }
}

export type SessionNavigation = ReturnType<typeof useSessionNavigation>
