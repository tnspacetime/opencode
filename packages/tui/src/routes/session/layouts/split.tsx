import { For, type JSX } from "solid-js"
import type { SessionView } from "../../../context/session-split"
import { useTheme } from "../../../context/theme"
import { FocusSessionHeader } from "./focus"

export function SplitSessionLayout(props: {
  views: readonly SessionView[]
  activeViewID?: string
  padding: number
  onActivate: (viewID: string) => void
  renderTranscript: (view: SessionView) => JSX.Element
  renderDock: () => JSX.Element
}) {
  return (
    <box flexGrow={1} minHeight={0} paddingBottom={1} paddingLeft={props.padding} paddingRight={props.padding} gap={1}>
      <For each={props.views}>
        {(view, index) => (
          <SplitSessionPane
            pane={index() === 0 ? "top" : "bottom"}
            sessionID={view.sessionID}
            active={props.activeViewID === view.id}
            onActivate={() => props.onActivate(view.id)}
          >
            {props.renderTranscript(view)}
          </SplitSessionPane>
        )}
      </For>
      {props.renderDock()}
    </box>
  )
}

function SplitSessionPane(props: {
  pane: "top" | "bottom"
  sessionID: string
  active: boolean
  onActivate: () => void
  children: JSX.Element
}) {
  const theme = useTheme()
  return (
    <box
      flexGrow={1}
      flexBasis={0}
      minHeight={0}
      border={props.pane === "bottom" ? ["top"] : undefined}
      borderColor={props.active ? theme.background.action.primary.focused : theme.border.default}
      onMouseDown={props.onActivate}
    >
      <FocusSessionHeader
        sessionID={props.sessionID}
        active={props.active}
        onActivate={props.onActivate}
      />
      {props.children}
    </box>
  )
}
