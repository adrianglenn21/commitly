import type { Filters } from "@/types/api"

const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? ""

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    ...init,
  })
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try {
      const body = await res.json()
      msg = typeof body?.detail === "string" ? body.detail : JSON.stringify(body?.detail ?? body)
    } catch { /* keep default */ }
    throw new Error(msg)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ""
}

export function filterQS(f: Filters, extra: Record<string, string | number | undefined> = {}): string {
  return qs({
    repository_id: f.repository_id, account_id: f.account_id, branch: f.branch, author: f.author,
    date_from: f.date_from, date_to: f.date_to, ...extra,
  })
}

export const api = {
  get: <T>(path: string) => req<T>(path),
  post: <T>(path: string, body?: unknown) => req<T>(path, { method: "POST", body: body !== undefined ? JSON.stringify(body) : undefined }),
  put: <T>(path: string, body?: unknown) => req<T>(path, { method: "PUT", body: body !== undefined ? JSON.stringify(body) : undefined }),
  del: <T>(path: string) => req<T>(path, { method: "DELETE" }),
}

export async function downloadExport(kind: string, format: string, f: Filters, date?: string): Promise<void> {
  const path = `/api/v1/reports/export${qs({ kind, format, date, repository_id: f.repository_id, account_id: f.account_id })}`
  const res = await fetch(`${BASE}${path}`)
  if (!res.ok) throw new Error(`Export failed (${res.status})`)
  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `commitly-${kind}-report.${format}`
  document.body.appendChild(a); a.click(); a.remove()
  URL.revokeObjectURL(url)
}
