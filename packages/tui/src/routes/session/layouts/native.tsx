import { Match, Show, Switch } from "solid-js"
import { RGBA } from "@opentui/core"
import { Sidebar } from "../sidebar"

export function NativeSessionSidebar(props: { sessionID: string; visible: boolean; wide: boolean }) {
  return (
    <Show when={props.visible}>
      <Switch>
        <Match when={props.wide}>
          <Sidebar sessionID={props.sessionID} />
        </Match>
        <Match when={!props.wide}>
          <box
            position="absolute"
            top={0}
            left={0}
            right={0}
            bottom={0}
            alignItems="flex-end"
            backgroundColor={RGBA.fromInts(0, 0, 0, 70)}
          >
            <Sidebar sessionID={props.sessionID} />
          </box>
        </Match>
      </Switch>
    </Show>
  )
}
