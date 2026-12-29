import * as React from "react"
import type { Filters } from "@/types/api"

export type Preset = "all" | "7d" | "30d" | "90d" | "1y" | "custom"

interface Ctx {
  filters: Filters
  preset: Preset
  setPreset: (p: Preset) => void
  setFilters: (f: Partial<Filters>) => void
  customFrom: string; customTo: string
  setCustom: (from: string, to: string) => void
}

const FiltersCtx = React.createContext<Ctx>({
  filters: {}, preset: "all", setPreset: () => {}, setFilters: () => {},
  customFrom: "", customTo: "", setCustom: () => {},
})

function presetRange(p: Preset): Partial<Filters> {
  const now = new Date()
  const iso = (d: Date) => d.toISOString()
  if (p === "7d") return { date_from: iso(new Date(now.getTime() - 7 * 864e5)), date_to: iso(now) }
  if (p === "30d") return { date_from: iso(new Date(now.getTime() - 30 * 864e5)), date_to: iso(now) }
  if (p === "90d") return { date_from: iso(new Date(now.getTime() - 90 * 864e5)), date_to: iso(now) }
  if (p === "1y") return { date_from: iso(new Date(now.getTime() - 365 * 864e5)), date_to: iso(now) }
  return { date_from: undefined, date_to: undefined }
}

export function FiltersProvider({ children }: { children: React.ReactNode }) {
  const [filters, setState] = React.useState<Filters>({})
  const [preset, setPresetState] = React.useState<Preset>("all")
  const [customFrom, setCustomFrom] = React.useState("")
  const [customTo, setCustomTo] = React.useState("")

  const setPreset = React.useCallback((p: Preset) => {
    setPresetState(p)
    setState((prev) => ({ ...prev, ...presetRange(p) }))
  }, [])

  const setCustom = React.useCallback((from: string, to: string) => {
    setCustomFrom(from); setCustomTo(to); setPresetState("custom")
    setState((prev) => ({
      ...prev,
      date_from: from ? new Date(from + "T00:00:00").toISOString() : undefined,
      date_to: to ? new Date(to + "T23:59:59").toISOString() : undefined,
    }))
  }, [])

  const setFilters = React.useCallback((f: Partial<Filters>) => {
    setState((prev) => ({ ...prev, ...f }))
  }, [])

  const value = React.useMemo(() => ({ filters, preset, setPreset, setFilters, customFrom, customTo, setCustom }),
    [filters, preset, setPreset, setFilters, customFrom, customTo, setCustom])

  return <FiltersCtx.Provider value={value}>{children}</FiltersCtx.Provider>
}

export function useFilters(): Ctx { return React.useContext(FiltersCtx) }
