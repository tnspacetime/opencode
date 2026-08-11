import type { BoxRenderable, ScrollBoxRenderable, TextareaRenderable } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import fuzzysort from "fuzzysort"
import { createEffect, createMemo, createSignal, Index, onCleanup, onMount, untrack } from "solid-js"
import { createStore } from "solid-js/store"
import { useConfig } from "../../config"
import { Keymap } from "../../context/keymap"
import { useSessionNavigator } from "../../context/session-navigator"
import { useSessionSplit } from "../../context/session-split"
import type { PromptInfo } from "../../prompt/history"
import type { SessionSummary } from "../../session-navigation"
import { useTheme } from "../../context/theme"
import { SplitBorder } from "../../ui/border"
import { moveSelection, revealSelectionOffset } from "../../ui/select-controller"
import { useToast } from "../../ui/toast"
import { getScrollAcceleration } from "../../util/scroll"

// The anchored overlay geometry follows OpenCode's native Autocomplete; session interaction behavior is POC-owned.
export type SessionNavigationSheetRef = {
  onInput: (value: string) => void
  visible: boolean
}

type SessionOption = {
  title: string
  project: string
  sessionID: string
  aliases: string[]
}

export function SessionNavigationSheet(props: {
  value: string
  sessionID?: string
  setPrompt: (input: (prompt: PromptInfo) => void) => void
  anchor: () => BoxRenderable
  input: () => TextareaRenderable
  ref: (ref: SessionNavigationSheetRef) => void
}) {
  const navigator = useSessionNavigator()
  const split = useSessionSplit()
  const keymap = Keymap.use()
  const shortcuts = Keymap.useShortcuts()
  const theme = useTheme("overlay")
  const dimensions = useTerminalDimensions()
  const config = useConfig().data
  const toast = useToast()
  const [store, setStore] = createStore({
    visible: false,
    selected: 0,
    input: "keyboard" as "keyboard" | "mouse",
  })
  const [positionTick, setPositionTick] = createSignal(0)
  const [search, setSearch] = createSignal("")

  createEffect(() => {
    if (!store.visible) return
    const popMode = keymap.mode.push("session-navigation-sheet")
    onCleanup(popMode)
  })

  createEffect(() => {
    if (!store.visible) return
    let lastPosition = { x: 0, y: 0, width: 0 }
    const interval = setInterval(() => {
      const anchor = props.anchor()
      if (anchor.x === lastPosition.x && anchor.y === lastPosition.y && anchor.width === lastPosition.width) return
      lastPosition = { x: anchor.x, y: anchor.y, width: anchor.width }
      setPositionTick((value) => value + 1)
    }, 50)
    onCleanup(() => clearInterval(interval))
  })

  const position = createMemo(() => {
    if (!store.visible) return { x: 0, y: 0, width: 0 }
    dimensions()
    positionTick()
    const anchor = props.anchor()
    return {
      x: anchor.x - (anchor.parent?.x ?? 0),
      y: anchor.y - (anchor.parent?.y ?? 0),
      width: anchor.width,
    }
  })

  const filter = createMemo(() => {
    if (!store.visible) return ""
    props.value
    return props.input().getTextRange(1, props.input().cursorOffset)
  })

  createEffect(() => setSearch(filter()))
  createEffect(() => {
    filter()
    setStore("input", "keyboard")
  })

  const options = createMemo(() => {
    const options = navigator.summaries().map(sessionOption)
    const query = search()
    if (!query) return options
    return fuzzysort
      .go(query, options, {
        keys: ["title", "project", (option) => option.aliases.join(" ")],
        threshold: 0,
        limit: 10,
      })
      .map((result) => result.obj)
  })

  createEffect(() => {
    const query = search()
    if (query) {
      setStore("selected", 0)
      return
    }
    const current = untrack(navigator.navigation.current)
    const index = untrack(navigator.summaries).findIndex((summary) => summary.sessionID === current)
    setStore("selected", Math.max(0, index))
  })

  let scroll: ScrollBoxRenderable
  const scrollAcceleration = createMemo(() => getScrollAcceleration(config))
  const height = createMemo(() => {
    const count = options().length || 1
    if (!store.visible) return Math.min(10, count + 1)
    positionTick()
    return Math.min(10, count + 1, Math.max(2, props.anchor().y))
  })
  const listHeight = () => Math.max(1, height() - 1)
  const onScreen = (sessionID: string) =>
    split.enabled() ? split.views().some((view) => view.sessionID === sessionID) : props.sessionID === sessionID

  function moveTo(index: number) {
    const next = Math.max(0, Math.min(index, options().length - 1))
    setStore("selected", next)
    if (!scroll) return
    const offset = revealSelectionOffset(scroll.scrollTop, {
      count: options().length,
      limit: Math.min(listHeight(), options().length),
      selected: next,
    })
    if (offset !== scroll.scrollTop) scroll.scrollBy(offset - scroll.scrollTop)
  }

  function move(direction: -1 | 1) {
    moveTo(moveSelection(store.selected, { count: options().length, delta: direction, policy: "wrap" }))
  }

  function reorder(direction: -1 | 1) {
    if (search()) return
    const sessionID = options()[store.selected]?.sessionID
    if (!sessionID) return
    const index = navigator.summaries().findIndex((summary) => summary.sessionID === sessionID)
    const target = Math.max(0, Math.min(navigator.summaries().length - 1, index + direction))
    if (index === -1 || index === target) return
    setStore("input", "keyboard")
    moveTo(target)
    void navigator.move(sessionID, target).catch(toast.error)
  }

  function show() {
    const current = navigator.navigation.current()
    const selected = navigator.summaries().findIndex((summary) => summary.sessionID === current)
    setStore({ visible: true, selected: Math.max(0, selected) })
  }

  function hide() {
    const input = props.input()
    if (input.plainText.startsWith("|") && !input.plainText.endsWith(" ")) {
      const cursor = input.logicalCursor
      input.deleteRange(0, 0, cursor.row, cursor.col)
      props.setPrompt((draft) => {
        draft.text = input.plainText
      })
    }
    setStore("visible", false)
  }

  function select() {
    const option = options()[store.selected]
    if (!option) return
    hide()
    navigator.navigation.select(option.sessionID)
  }

  function toggleSplit() {
    if (split.enabled()) {
      hide()
      void split
        .collapse()
        .then((sessionID) => {
          if (sessionID) navigator.navigation.select(sessionID)
        })
        .catch(toast.error)
      return
    }

    const selectedSessionID = options()[store.selected]?.sessionID
    if (!selectedSessionID || !props.sessionID) return
    hide()
    void split
      .openBeside(
        props.sessionID,
        selectedSessionID,
        navigator.summaries().map((summary) => summary.sessionID),
      )
      .then((sessionID) => navigator.navigation.select(sessionID))
      .catch(toast.error)
  }

  Keymap.createLayer(() => ({
    mode: "session-navigation-sheet",
    target: props.input,
    priority: 10,
    enabled: () => store.visible,
    commands: [
      {
        bind: "up,ctrl+p",
        title: "Previous session",
        group: "Session navigation",
        run: () => {
          setStore("input", "keyboard")
          move(-1)
        },
      },
      {
        bind: "down,ctrl+n",
        title: "Next session",
        group: "Session navigation",
        run: () => {
          setStore("input", "keyboard")
          move(1)
        },
      },
      {
        bind: "escape",
        title: "Close session navigation",
        group: "Session navigation",
        run: hide,
      },
      {
        bind: "return",
        title: "Open session",
        group: "Session navigation",
        run: select,
      },
      {
        bind: "shift+up,ctrl+u",
        title: "Move session up",
        group: "Session navigation",
        enabled: () => !search(),
        run: () => reorder(-1),
      },
      {
        bind: "shift+down,ctrl+d",
        title: "Move session down",
        group: "Session navigation",
        enabled: () => !search(),
        run: () => reorder(1),
      },
      {
        bind: "ctrl+o",
        title: "Toggle split view",
        group: "Session navigation",
        enabled: () => split.enabled() || !!props.sessionID,
        run: toggleSplit,
      },
    ],
  }))

  onMount(() => {
    props.ref({
      get visible() {
        return store.visible
      },
      onInput(value) {
        if (store.visible) {
          if (props.input().cursorOffset === 0 || props.input().getTextRange(0, props.input().cursorOffset).match(/\s/))
            hide()
          return
        }
        const offset = props.input().cursorOffset
        if (offset === 0 || !value.startsWith("|") || value.slice(0, offset).match(/\s/)) return
        show()
      },
    })
  })

  return (
    <box
      visible={store.visible}
      position="absolute"
      top={position().y - height()}
      left={position().x}
      width={position().width}
      height={height()}
      flexDirection="column"
      backgroundColor={theme.background.default}
      zIndex={100}
      {...SplitBorder}
      borderColor={theme.border.default}
    >
      <scrollbox
        ref={(value: ScrollBoxRenderable) => (scroll = value)}
        backgroundColor={theme.background.default}
        height={listHeight()}
        scrollbarOptions={{ visible: false }}
        scrollAcceleration={scrollAcceleration()}
      >
        <Index
          each={options()}
          fallback={
            <box paddingLeft={1} paddingRight={1}>
              <text fg={theme.text.subdued}>No matching open sessions</text>
            </box>
          }
        >
          {(option, index) => (
            <box
              height={1}
              paddingLeft={1}
              paddingRight={1}
              backgroundColor={index === store.selected ? theme.background.action.primary.focused : undefined}
              flexDirection="row"
              onMouseMove={() => setStore("input", "mouse")}
              onMouseOver={() => {
                if (store.input === "mouse") moveTo(index)
              }}
              onMouseDown={() => {
                setStore("input", "mouse")
                moveTo(index)
              }}
              onMouseUp={select}
            >
              <text
                fg={
                  index === store.selected
                    ? theme.text.action.primary.focused
                    : onScreen(option().sessionID)
                      ? theme.text.formfield.selected
                      : theme.text.default
                }
                flexShrink={1}
                wrapMode="none"
              >
                {option().title}
              </text>
              <text
                fg={
                  index === store.selected
                    ? theme.text.action.primary.focused
                    : onScreen(option().sessionID)
                      ? theme.text.formfield.selected
                      : theme.text.subdued
                }
                flexGrow={1}
                minWidth={0}
                wrapMode="none"
              >
                {"  " + option().project}
              </text>
            </box>
          )}
        </Index>
      </scrollbox>
      <box height={1} flexShrink={0} paddingLeft={1} paddingRight={1}>
        <text fg={theme.text.subdued} selectable={false} wrapMode="none">
          ctrl+o {split.enabled() ? "collapse split" : "open beside"}
          {" · shift+↑/↓ or ctrl+u/d move · "}
          {shortcuts.get("session.navigator.visibility.toggle") ?? "ctrl+\\"} {navigator.hidden() ? "show" : "hide"}{" "}
          sidebar
        </text>
      </box>
    </box>
  )
}

function sessionOption(summary: SessionSummary): SessionOption {
  const project = summary.project || summary.directory
  return {
    title: summary.title,
    project,
    sessionID: summary.sessionID,
    aliases: [project, summary.directory].filter(Boolean),
  }
}
