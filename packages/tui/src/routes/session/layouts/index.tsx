import { Show, type JSX } from "solid-js"
import type { SessionLayout } from "../../../context/session-workspace"
import { FocusSessionHeader } from "./focus"
import { NativeSessionSidebar } from "./native"

export function SessionLayoutFrame(props: {
  layout: SessionLayout
  sessionID: string
  padding: number
  sidebarVisible: boolean
  wide: boolean
  children: JSX.Element
}) {
  return (
    <box flexDirection="row" flexGrow={1} minHeight={0}>
      <box
        flexGrow={1}
        minHeight={0}
        paddingBottom={1}
        paddingLeft={props.padding}
        paddingRight={props.padding}
        gap={1}
      >
        <Show when={props.layout === "focus"}>
          <FocusSessionHeader sessionID={props.sessionID} />
        </Show>
        {props.children}
      </box>
      <Show when={props.layout === "native"}>
        <NativeSessionSidebar sessionID={props.sessionID} visible={props.sidebarVisible} wide={props.wide} />
      </Show>
    </box>
  )
}
