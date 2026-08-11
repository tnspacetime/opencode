import { createEffect, createMemo, createSignal, Match, on, onCleanup, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { useData } from "../../context/data"
import { SplitBorder } from "../../ui/border"
import { useTheme } from "../../context/theme"
import { Prompt, type PromptRef } from "../../component/prompt"
import { useLocal } from "../../context/local"
import { useClient } from "../../context/client"
import { useDialog } from "../../ui/dialog"
import { DialogSelect } from "../../ui/dialog-select"
import { Composer } from "./composer"
import { useToast } from "../../ui/toast"
import { usePromptRef } from "../../context/prompt"
import { PermissionPrompt } from "./permission"
import { FormPrompt } from "./form"
import { useLocation } from "../../context/location"
import { PluginSlot } from "../../plugin/render"
import { useArgs } from "../../context/args"
import type { PromptInfo } from "../../prompt/history"
import { useSessionPendingMutation } from "./session-pending"

export type SessionInteractionDockRef = {
  toggleComposer: () => void
  openQueuedPrompts: () => void
  hasQueuedPrompts: () => boolean
}

export function SessionInteractionDock(props: {
  sessionID: string
  initialPrompt?: PromptInfo
  synced?: boolean
  onSubmit?: () => void
  ref?: (ref: SessionInteractionDockRef | undefined) => void
}) {
  const mutatePending = useSessionPendingMutation()
  const args = useArgs()
  const client = useClient()
  const data = useData()
  const dialog = useDialog()
  const local = useLocal()
  const promptRef = usePromptRef()
  const toast = useToast()
  const currentLocation = useLocation()
  const session = createMemo(() => data.session.get(props.sessionID))
  const location = createMemo(() => session()?.location ?? currentLocation.ref)
  const descendantSessionIDs = createMemo(() => {
    if (session()?.parentID) return []
    return data.session.family(props.sessionID).filter((sessionID) => sessionID !== props.sessionID)
  })
  const permissions = createMemo(() => {
    if (session()?.parentID) return []
    return [props.sessionID, ...descendantSessionIDs()].flatMap(
      (sessionID) => data.session.permission.list(sessionID) ?? [],
    )
  })
  const promptedPermissions = createMemo(() => (local.permission.mode === "auto" ? [] : permissions()))
  const forms = createMemo(() => {
    const global = data.session.form.list("global", location()) ?? []
    if (session()?.parentID) return global
    return [props.sessionID, ...descendantSessionIDs()]
      .flatMap((sessionID) => data.session.form.list(sessionID) ?? [])
      .concat(global)
  })
  const pendingUsers = createMemo(() =>
    data.session.pending.list(props.sessionID).flatMap((item) => (item.type === "user" ? [item] : [])),
  )
  const queuedPrompts = createMemo(() =>
    pendingUsers().flatMap((item) => (item.delivery === "queue" ? [{ id: item.id, text: item.data.text }] : [])),
  )
  const [composer, setComposer] = createStore({
    open: false,
    tab: undefined as string | undefined,
  })
  const disabled = createMemo(() => promptedPermissions().length > 0 || forms().length > 0)
  const autoApproved = new Set<string>()

  createEffect(() => {
    if (local.permission.mode !== "auto") return
    permissions().forEach((request) => {
      if (autoApproved.has(request.id)) return
      autoApproved.add(request.id)
      void data.session.permission
        .reply({
          sessionID: request.sessionID,
          reply: "once",
          requestID: request.id,
        })
        .catch((error) => {
          autoApproved.delete(request.id)
          toast.error(error)
        })
    })
  })

  createEffect(
    on([descendantSessionIDs, () => client.connection.status()], ([sessionIDs, status]) => {
      if (status !== "connected") return
      void Promise.allSettled(
        sessionIDs.flatMap((sessionID) => [data.session.permission.sync(sessionID), data.session.form.sync(sessionID)]),
      )
    }),
  )

  let seeded = false
  let sent = false
  const [prompt, setPrompt] = createSignal<PromptRef>()
  const bind = (ref: PromptRef | undefined) => {
    setPrompt(ref)
    promptRef.set(ref)
    if (seeded || !props.initialPrompt || !ref) return
    seeded = true
    ref.set(props.initialPrompt)
  }

  createEffect(() => {
    const current = prompt()
    if (sent || !current || props.synced === false || !local.model.ready || !local.model.catalogReady) return
    if (!local.agent.current() || !local.model.current()) return
    if (!args.prompt || props.initialPrompt?.text !== args.prompt || current.current.text !== args.prompt) return
    sent = true
    current.submit()
  })

  const openQueuedPrompts = () =>
    dialog.replace(() => (
      <DialogSelect
        title="Queued prompts"
        options={queuedPrompts().map((prompt, index) => ({
          title: prompt.text,
          value: prompt.id,
          footer: `${index + 1} of ${queuedPrompts().length}`,
        }))}
        onSelect={(option) => {
          void mutatePending(props.sessionID, "steer", option.value).then((steered) => {
            if (steered) dialog.clear()
          })
        }}
        actions={[
          {
            command: "queued_prompt.delete",
            title: "delete",
            onTrigger: (option) => {
              const last = queuedPrompts().length === 1
              void mutatePending(props.sessionID, "cancel", option.value).then((cancelled) => {
                if (cancelled && last) dialog.clear()
              })
            },
          },
        ]}
        footerHints={[{ title: "steer", label: "enter" }]}
      />
    ))

  props.ref?.({
    toggleComposer() {
      if (composer.open || session()?.parentID) setComposer("open", false)
      else setComposer("open", true)
      dialog.clear()
    },
    openQueuedPrompts,
    hasQueuedPrompts: () => queuedPrompts().length > 0,
  })
  onCleanup(() => props.ref?.(undefined))

  return (
    <box flexShrink={0}>
      <Show when={!composer.open && !disabled() && queuedPrompts().length > 0}>
        <QueuedPromptDock prompts={queuedPrompts()} onOpen={openQueuedPrompts} />
      </Show>
      <PluginSlot name="session.composer.top" input={{ sessionID: props.sessionID }} mode="all" />
      <Composer
        sessionID={props.sessionID}
        open={composer.open || (!!session()?.parentID && forms().length === 0)}
        defaultTab={composer.tab ?? (session()?.parentID ? "subagents" : undefined)}
        onClose={() => setComposer("open", false)}
      />
      <Switch>
        <Match when={composer.open || (!!session()?.parentID && forms().length === 0)}>{null}</Match>
        <Match when={promptedPermissions().length > 0}>
          <Show when={promptedPermissions()[0]?.id} keyed>
            {(_) => {
              const request = promptedPermissions()[0]
              return request ? <PermissionPrompt request={request} directory={session()?.location.directory} /> : null
            }}
          </Show>
        </Match>
        <Match when={forms().length > 0}>
          <Show when={forms()[0]?.id} keyed>
            {(_) => {
              const form = forms()[0]
              return form ? <FormPrompt form={form} /> : null
            }}
          </Show>
        </Match>
        <Match when={!disabled()}>
          <Prompt
            visible={true}
            ref={bind}
            disabled={false}
            onSubmit={props.onSubmit}
            onEmptySubmit={async () => {
              const next = queuedPrompts()[0]
              if (!next) return false
              return mutatePending(props.sessionID, "steer", next.id)
            }}
            sessionID={props.sessionID}
          />
        </Match>
      </Switch>
    </box>
  )
}

function QueuedPromptDock(props: { prompts: { id: string; text: string }[]; onOpen: () => void }) {
  const theme = useTheme("elevated")
  const next = createMemo(() => props.prompts[0]?.text)

  return (
    <box
      border={["left"]}
      borderColor={theme.border.default}
      customBorderChars={SplitBorder.customBorderChars}
      onMouseUp={props.onOpen}
    >
      <box
        width="100%"
        paddingTop={1}
        paddingBottom={1}
        paddingLeft={2}
        paddingRight={1}
        backgroundColor={theme.background.default}
        flexDirection="row"
      >
        <text fg={theme.text.subdued} wrapMode="none" truncate flexGrow={1} flexShrink={1} minWidth={0}>
          <span style={{ fg: theme.text.default }}>{props.prompts.length} queued</span>
          <Show when={next()}>{(text) => <> · {text()}</>}</Show>
        </text>
      </box>
    </box>
  )
}
