import { useData } from "../../context/data"

export function useSessionHydration() {
  const data = useData()

  return async (sessionID: string) => {
    await Promise.all([
      data.session.sync(sessionID, { children: true }),
      data.session.permission.sync(sessionID).catch(() => undefined),
      data.session.form.sync(sessionID).catch(() => undefined),
    ])
  }
}
