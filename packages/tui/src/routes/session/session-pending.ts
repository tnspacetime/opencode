import { useClient } from "../../context/client"
import { errorMessage } from "../../util/error"
import { createSingleFlight } from "../../util/single-flight"
import { useToast } from "../../ui/toast"

export type PendingAction = "steer" | "queue" | "cancel"

// One session can be mounted in multiple transcripts and a dock at the same time.
const runPendingAction = createSingleFlight<string>()

export function useSessionPendingMutation() {
  const client = useClient()
  const toast = useToast()

  return async (sessionID: string, action: PendingAction, inputID: string) => {
    const result = await runPendingAction(`${sessionID}\0${inputID}`, async () => {
      const request =
        action === "steer"
          ? client.api.session.pending.steer({ sessionID, inputID })
          : action === "queue"
            ? client.api.session.pending.queue({ sessionID, inputID })
            : client.api.session.pending.cancel({ sessionID, inputID })
      const error = await request.then(
        () => undefined,
        (error) => error,
      )
      if (!error) return true
      const label = action === "cancel" ? "delete" : action
      toast.show({ title: `Failed to ${label} pending prompt`, message: errorMessage(error), variant: "error" })
      return false
    })
    return result ?? false
  }
}
