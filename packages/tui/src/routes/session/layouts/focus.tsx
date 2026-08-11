import path from "node:path"
import { createMemo } from "solid-js"
import { withTimestampedFallback } from "@opencode-ai/util/session-title-fallback"
import { useData } from "../../../context/data"
import { useSessionNavigator } from "../../../context/session-navigator"
import { useTheme } from "../../../context/theme"

export function FocusSessionHeader(props: {
  sessionID: string
  active?: boolean
  onActivate?: () => void
}) {
  const data = useData()
  const navigator = useSessionNavigator()
  const theme = useTheme()
  const session = createMemo(() => data.session.get(props.sessionID))
  const summary = createMemo(() => navigator.summaries().find((item) => item.sessionID === props.sessionID))
  const title = createMemo(
    () => summary()?.title ?? (session() ? withTimestampedFallback(session()) : "Untitled session"),
  )
  const project = createMemo(() => {
    const current = summary()
    if (current?.project) return current.project
    const directory = current?.directory ?? session()?.location.directory
    return directory ? path.basename(directory) : ""
  })
  const state = createMemo(() => {
    const current = summary()
    if (current?.attention) return { icon: "!", label: "needs input", color: theme.text.feedback.warning.default }
    if (current?.unread === "error") return { icon: "×", label: "failed", color: theme.text.feedback.error.default }
    if (current?.busy) return { icon: "●", label: "running", color: theme.text.feedback.info.default }
    if (current?.unread === "activity") return { icon: "◆", label: "unread", color: theme.text.feedback.info.default }
    return { icon: "·", label: "idle", color: theme.text.subdued }
  })

  return (
    <box
      height={2}
      flexShrink={0}
      flexDirection="row"
      alignItems="center"
      border={["bottom"]}
      borderColor={props.active ? theme.background.action.primary.focused : theme.border.default}
      backgroundColor={props.active ? theme.background.action.primary.selected : undefined}
      paddingLeft={1}
      paddingRight={1}
      onMouseDown={props.onActivate}
    >
      <text fg={state().color} flexShrink={0} selectable={false}>
        {state().icon + " "}
      </text>
      <text fg={theme.text.default} flexShrink={1} wrapMode="none">
        <b>{title()}</b>
      </text>
      <text fg={theme.text.subdued} flexGrow={1} minWidth={0} wrapMode="none">
        {project() ? "  " + project() : ""}
      </text>
      <text fg={theme.text.subdued} flexShrink={0} selectable={false}>
        {state().label}
      </text>
    </box>
  )
}
