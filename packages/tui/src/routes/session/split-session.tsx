import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { useClient } from "../../context/client"
import { useData } from "../../context/data"
import { useEditorContext } from "../../context/editor"
import { useEpilogue } from "../../context/epilogue"
import { useEvent } from "../../context/event"
import { Keymap, type KeymapCommand } from "../../context/keymap"
import { useLocation } from "../../context/location"
import { useRoute, useRouteData } from "../../context/route"
import { useSessionNavigator } from "../../context/session-navigator"
import { useSessionSplit } from "../../context/session-split"
import { errorMessage } from "../../util/error"
import { Locale } from "../../util/locale"
import { sessionEpilogue } from "../../util/presentation"
import { useToast } from "../../ui/toast"
import { SessionInteractionDock } from "./interaction-dock"
import { useSessionHydration } from "./session-hydration"
import { SplitSessionLayout } from "./layouts/split"
import { SessionTranscript, type SessionTranscriptRef } from "./transcript"

export function SplitSession() {
  const route = useRouteData("session")
  const routeContext = useRoute()
  const split = useSessionSplit()
  const navigator = useSessionNavigator()
  const data = useData()
  const client = useClient()
  const hydrateSession = useSessionHydration()
  const dimensions = useTerminalDimensions()
  const currentLocation = useLocation()
  const editor = useEditorContext()
  const toast = useToast()
  const setEpilogue = useEpilogue()
  const event = useEvent()
  const transcripts = new Map<string, SessionTranscriptRef>()
  const [synced, setSynced] = createSignal(false)
  const activeSession = createMemo(() => data.session.get(route.sessionID))
  const activeTranscript = () => {
    const view = split.views().find((item) => item.id === split.activeViewID())
    return view ? transcripts.get(view.id) : undefined
  }

  createEffect(() => {
    if (split.enabled()) return
    void split.collapse().catch(toast.error)
  })

  createEffect(() => split.selectSession(route.sessionID))
  createEffect(() => split.applyOrder(navigator.summaries().map((summary) => summary.sessionID)))
  createEffect(() => {
    const info = activeSession()
    if (!info) return
    currentLocation.set(info.location)
    editor.reconnect(info.location.directory)
  })
  createEffect(() => {
    const title = Locale.truncate(activeSession()?.title ?? "", 50)
    setEpilogue(sessionEpilogue({ title, sessionID: activeSession()?.id }))
  })
  onCleanup(() => setEpilogue())

  event.on("session.deleted", (evt) => {
    if (!split.views().some((view) => view.sessionID === evt.data.sessionID)) return
    // Keep Split ownership visible until the App-level deletion observers have returned.
    queueMicrotask(() => {
      void split
        .removeSession(evt.data.sessionID)
        .then((sessionID) => routeContext.navigate(sessionID ? { type: "session", sessionID } : { type: "home" }))
        .catch(toast.error)
    })
  })

  createEffect(() => {
    if (client.connection.status() !== "connected" || !split.enabled()) return
    const identity = split
      .views()
      .map((view) => view.sessionID)
      .join("\0")
    const sessionIDs = [...new Set(split.views().map((view) => view.sessionID))]
    setSynced(false)
    void Promise.all(sessionIDs.map(hydrateSession))
      .then(async () => {
        if (
          split
            .views()
            .map((view) => view.sessionID)
            .join("\0") !== identity
        )
          return
        const missing = sessionIDs.find((sessionID) => !data.session.get(sessionID))
        if (!missing) {
          split.views().forEach((view) => transcripts.get(view.id)?.toBottom())
          setSynced(true)
          return
        }
        const remaining = await split.removeSession(missing)
        routeContext.navigate(remaining ? { type: "session", sessionID: remaining } : { type: "home" })
      })
      .catch((error) => {
        if (
          split
            .views()
            .map((view) => view.sessionID)
            .join("\0") !== identity
        )
          return
        toast.show({ message: errorMessage(error), variant: "error", duration: 5000 })
      })
  })

  const commands = createMemo(() =>
    [
      {
        id: "session.page.up",
        title: "Page up",
        group: "Session",
        palette: undefined,
        run: () => activeTranscript()?.page(-1, 2),
      },
      {
        id: "session.page.down",
        title: "Page down",
        group: "Session",
        palette: undefined,
        run: () => activeTranscript()?.page(1, 2),
      },
      {
        id: "session.line.up",
        title: "Line up",
        group: "Session",
        palette: undefined,
        run: () => activeTranscript()?.line(-1),
      },
      {
        id: "session.line.down",
        title: "Line down",
        group: "Session",
        palette: undefined,
        run: () => activeTranscript()?.line(1),
      },
      {
        id: "session.layout.split.toggle_active",
        title: "Switch active split pane",
        group: "Session",
        slash: { name: "split-pane" },
        run: () => {
          const sessionID = split.toggleActive()
          if (sessionID) routeContext.navigate({ type: "session", sessionID })
        },
      },
    ].map(
      (command) =>
        ({
          bind: false,
          palette: true as const,
          ...command,
        }) satisfies KeymapCommand,
    ),
  )

  Keymap.createLayer(() => ({
    mode: "global",
    commands: commands(),
    bindings: ["session.page.up", "session.page.down", "session.line.up", "session.line.down"],
  }))

  return (
    <SplitSessionLayout
      views={split.views()}
      activeViewID={split.activeViewID()}
      padding={dimensions().width < 44 ? 1 : 2}
      onActivate={(viewID) => {
        const sessionID = split.activate(viewID)
        if (sessionID) routeContext.navigate({ type: "session", sessionID })
      }}
      renderTranscript={(view) => (
        <Show when={view.sessionID} keyed>
          {(sessionID) => (
            <SessionTranscript
              sessionID={sessionID}
              ref={(value) => (value ? transcripts.set(view.id, value) : transcripts.delete(view.id))}
            />
          )}
        </Show>
      )}
      renderDock={() => (
        <Show when={split.activeSessionID()} keyed>
          {(sessionID) => {
            return (
              <SessionInteractionDock
                sessionID={sessionID}
                initialPrompt={route.prompt}
                synced={synced()}
                onSubmit={() => activeTranscript()?.toBottom()}
              />
            )
          }}
        </Show>
      )}
    />
  )
}
