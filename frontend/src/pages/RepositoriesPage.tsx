import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useReactTable, getCoreRowModel, flexRender, type ColumnDef } from "@tanstack/react-table"
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts"
import { RefreshCw, FolderGit2, Link2, Radar, Trash2, Eye, Search, Play } from "lucide-react"
import { api } from "@/services/api"
import type { DiscoveredRepo, DiscoveryResult, GitAccount, Repository } from "@/types/api"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge, statusTone } from "@/components/ui/badge"
import { Dialog } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table"
import { PageHeader, Loading, ErrorBox, ChartTip, fmtInt } from "@/components/shared"
import { fmtDate } from "@/lib/utils"

export default function RepositoriesPage() {
  const qc = useQueryClient()
  const [search, setSearch] = React.useState("")
  const [detailId, setDetailId] = React.useState<number | null>(null)
  const [compareIds, setCompareIds] = React.useState<number[]>([])
  const [notice, setNotice] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [localPath, setLocalPath] = React.useState("")
  const [manualUrl, setManualUrl] = React.useState("")
  const [manualAccount, setManualAccount] = React.useState<string>("")
  const [discoverAccount, setDiscoverAccount] = React.useState<string>("")
  const [discovered, setDiscovered] = React.useState<DiscoveredRepo[] | null>(null)
  const [picked, setPicked] = React.useState<Set<string>>(new Set())

  const invalidate = () => qc.invalidateQueries()
  const repos = useQuery({ queryKey: ["repositories", search], queryFn: () => api.get<Repository[]>(`/api/v1/repositories${search ? `?search=${encodeURIComponent(search)}` : ""}`) })
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: () => api.get<GitAccount[]>("/api/v1/git-accounts") })
  const detail = useQuery({ queryKey: ["repo-detail", detailId], queryFn: () => api.get<Repository>(`/api/v1/repositories/${detailId}`), enabled: detailId !== null })

  const flash = (msg: string) => { setNotice(msg); setError(null) }
  const fail = (e: unknown) => { setError(e instanceof Error ? e.message : "Operation failed"); setNotice(null) }

  const syncOne = useMutation({ mutationFn: (id: number) => api.post(`/api/v1/repositories/${id}/sync`),
    onSuccess: (d: unknown) => { const r = d as { status: string; commits_processed?: number; error?: string }; flash(r.error ? `Sync result: ${r.error}` : `Synchronized — ${r.commits_processed ?? 0} new commits.`); invalidate() },
    onError: fail })
  const syncAll = useMutation({ mutationFn: () => api.post("/api/v1/repositories/sync-all"),
    onSuccess: (d: unknown) => { const r = d as { synced: number; failed: number }; flash(`Synchronization complete: ${r.synced} succeeded, ${r.failed} failed.`); invalidate() }, onError: fail })
  const toggleMonitor = useMutation({ mutationFn: (args: { id: number; v: boolean }) => api.put(`/api/v1/repositories/${args.id}`, { is_monitored: args.v }), onSuccess: invalidate, onError: fail })
  const delRepo = useMutation({ mutationFn: (id: number) => api.del(`/api/v1/repositories/${id}`), onSuccess: () => { flash("Repository removed."); invalidate() }, onError: fail })

  const importLocal = useMutation({
    mutationFn: () => api.post<Repository>("/api/v1/repositories/local-import", { remote_url: localPath }),
    onSuccess: async (r) => {
      flash(`Imported “${r.name}”. Starting first synchronization…`)
      try {
        const s = await api.post<{ status: string; commits_processed: number; error?: string }>(`/api/v1/repositories/${r.id}/sync`)
        flash(s.error ? `Imported, but sync reported: ${s.error}` : `Imported “${r.name}” — ${s.commits_processed} commits collected.`)
      } catch (e) { fail(e) }
      setLocalPath(""); invalidate()
    }, onError: fail })

  const addManual = useMutation({
    mutationFn: () => api.post<Repository>(`/api/v1/repositories?git_account_id=${manualAccount}`, { remote_url: manualUrl }),
    onSuccess: async (r) => {
      flash(`Registered “${r.name}”. Verifying and cloning…`)
      try {
        const s = await api.post<{ status: string; commits_processed: number; error?: string }>(`/api/v1/repositories/${r.id}/sync`)
        flash(s.error ? `Registered, but cloning reported: ${s.error}` : `“${r.name}” cloned — ${s.commits_processed} commits collected.`)
      } catch (e) { fail(e) }
      setManualUrl(""); invalidate()
    }, onError: fail })

  const runDiscover = useMutation({
    mutationFn: (mode: "discover" | "refresh") => api.post<DiscoveryResult>(`/api/v1/git-accounts/${discoverAccount}/${mode === "discover" ? "discover-repositories" : "refresh-repositories"}`),
    onSuccess: (d, mode) => {
      if (!d.ok) { setError(d.error ?? "Discovery failed."); setDiscovered([]); return }
      setDiscovered(d.repositories)
      setPicked(new Set(d.repositories.filter((r) => !r.already_added).map((r) => r.ssh_url ?? "")))
      flash(mode === "refresh" ? `Refreshed repository list (${d.repositories.length} found${d.added ? `, ${d.added} newly added as unmonitored` : ""}).` : `Discovered ${d.repositories.length} repositories.`)
      invalidate()
    }, onError: fail })

  const enablePicked = useMutation({
    mutationFn: async () => {
      const chosen = (discovered ?? []).filter((r) => r.ssh_url && picked.has(r.ssh_url))
      const results: string[] = []
      for (const r of chosen) {
        try { await api.post(`/api/v1/repositories?git_account_id=${discoverAccount}`, { name: r.name, namespace: r.namespace, remote_url: r.ssh_url, default_branch: r.default_branch, description: r.description, visibility: r.visibility, is_monitored: true }); results.push(r.name) }
        catch (e) { results.push(`${r.name} (${e instanceof Error ? e.message : "failed"})`) }
      }
      return results
    },
    onSuccess: (names) => { flash(`Enabled monitoring for: ${names.join(", ") || "none selected"}. Use “Synchronize” to clone them.`); setDiscovered(null); invalidate() },
    onError: fail })

  const rows = repos.data ?? []
  const compared = rows.filter((r) => compareIds.includes(r.id))

  const columns: ColumnDef<Repository>[] = [
    { id: "compare", header: "", cell: ({ row }) => (
      <Checkbox aria-label="Add to comparison" checked={compareIds.includes(row.original.id)} onCheckedChange={(v) => setCompareIds((prev) => v === true ? [...prev, row.original.id] : prev.filter((x) => x !== row.original.id))} />) },
    { accessorKey: "name", header: "Repository", cell: ({ row }) => (
      <div className="min-w-[160px]"><p className="font-medium text-zinc-100">{row.original.name}</p><p className="text-xs text-zinc-500">{row.original.namespace ?? row.original.git_account_name ?? ""}</p></div>) },
    { accessorKey: "default_branch", header: "Branch", cell: ({ row }) => <span className="font-mono text-xs text-zinc-400">{row.original.default_branch ?? "—"}</span> },
    { accessorKey: "total_commits", header: "Commits", cell: ({ row }) => <span className="tabular-nums">{fmtInt(row.original.total_commits ?? 0)}</span> },
    { accessorKey: "insertions", header: "Changes", cell: ({ row }) => <span className="tabular-nums"><span className="text-emerald-400">+{fmtInt(row.original.insertions ?? 0)}</span> <span className="text-red-400">−{fmtInt(row.original.deletions ?? 0)}</span></span> },
    { accessorKey: "last_commit_at", header: "Last commit", cell: ({ row }) => <span className="whitespace-nowrap text-zinc-400">{fmtDate(row.original.last_commit_at)}</span> },
    { accessorKey: "last_synced_at", header: "Last sync", cell: ({ row }) => <span className="whitespace-nowrap text-zinc-400">{fmtDate(row.original.last_synced_at)}</span> },
    { accessorKey: "sync_status", header: "Status", cell: ({ row }) => <Badge tone={statusTone(row.original.sync_status)}>{row.original.sync_status.replace("_", " ")}</Badge> },
    { accessorKey: "is_monitored", header: "Monitored", cell: ({ row }) => (
      <Switch checked={row.original.is_monitored} onCheckedChange={(v) => toggleMonitor.mutate({ id: row.original.id, v })} />) },
    { id: "actions", header: "", cell: ({ row }) => (
      <div className="flex items-center justify-end gap-1">
        <Button variant="ghost" size="sm" title="Synchronize now" onClick={() => syncOne.mutate(row.original.id)} disabled={syncOne.isPending}><Play className="h-3.5 w-3.5" /></Button>
        <Button variant="ghost" size="sm" title="Details" onClick={() => setDetailId(row.original.id)}><Eye className="h-3.5 w-3.5" /></Button>
        <Button variant="ghost" size="sm" title="Remove" onClick={() => { if (confirm(`Remove repository “${row.original.name}” and its collected history from Commitly?`)) delRepo.mutate(row.original.id) }}><Trash2 className="h-3.5 w-3.5 text-zinc-500" /></Button>
      </div>) },
  ]
  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() })

  return (
    <>
      <PageHeader title="Repositories" description="Every repository Commitly monitors through your Git accounts — one SSH credential serves them all. Commitly clones into dedicated mirror directories and never modifies your working repositories."
        actions={<Button variant="secondary" size="sm" onClick={() => syncAll.mutate()} disabled={syncAll.isPending}><RefreshCw className={syncAll.isPending ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />Synchronize all</Button>} />

      {notice && <div className="mb-4 rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3.5 py-2.5 text-[13px] text-emerald-300">{notice}</div>}
      {error && <div className="mb-4"><ErrorBox error={error} onRetry={() => setError(null)} /></div>}

      <div className="grid gap-3 xl:grid-cols-3">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Radar className="h-4 w-4 text-emerald-400" />Discover repositories</CardTitle>
            <CardDescription>Gitea, Forgejo and GitLab accounts can list accessible repositories via API. Discovery needs an API token on the account (Settings → Git Connections → Edit) — SSH cloning itself only needs your key.</CardDescription></CardHeader>
          <CardContent className="space-y-2.5">
            <Select value={discoverAccount || "none"} onValueChange={(v) => setDiscoverAccount(v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="Select Git account…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Select Git account…</SelectItem>
                {(accounts.data ?? []).map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.account_name} ({a.provider_type})</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" className="flex-1" disabled={!discoverAccount || runDiscover.isPending} onClick={() => runDiscover.mutate("discover")}>Discover</Button>
              <Button variant="outline" size="sm" className="flex-1" disabled={!discoverAccount || runDiscover.isPending} onClick={() => runDiscover.mutate("refresh")}>Refresh list</Button>
            </div>
            {discovered && (
              <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-zinc-800 p-2">
                <div className="flex items-center justify-between px-1 pb-1">
                  <span className="text-xs text-zinc-500">{discovered.length} repositories</span>
                  <div className="flex gap-2">
                    <button className="text-xs text-emerald-400 hover:underline cursor-pointer" onClick={() => setPicked(new Set(discovered.map((r) => r.ssh_url ?? "").filter(Boolean)))}>Select all</button>
                    <button className="text-xs text-zinc-400 hover:underline cursor-pointer" onClick={() => setPicked(new Set())}>Deselect all</button>
                  </div>
                </div>
                {discovered.map((r) => (
                  <label key={r.ssh_url ?? r.name} htmlFor={`disc-${r.ssh_url ?? r.name}`} className="flex items-center gap-2 rounded px-1 py-1 text-[13px] hover:bg-zinc-800/40 cursor-pointer">
                    <Checkbox id={`disc-${r.ssh_url ?? r.name}`} disabled={r.already_added} checked={picked.has(r.ssh_url ?? "")}
                      onCheckedChange={(v) => setPicked((prev) => { const n = new Set(prev); if (v === true) n.add(r.ssh_url ?? ""); else n.delete(r.ssh_url ?? ""); return n })} />
                    <span className="min-w-0 flex-1 truncate">{r.namespace ? `${r.namespace}/` : ""}{r.name}</span>
                    {r.already_added && <Badge>added</Badge>}
                    {r.visibility && <Badge tone={r.visibility === "private" ? "amber" : "zinc"}>{r.visibility}</Badge>}
                  </label>
                ))}
                <Button size="sm" className="mt-1 w-full" disabled={!picked.size || enablePicked.isPending} onClick={() => enablePicked.mutate()}>
                  Enable monitoring ({picked.size})
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Link2 className="h-4 w-4 text-emerald-400" />Add by SSH URL</CardTitle>
            <CardDescription>Generic SSH servers without a discovery API. Reuses the account's SSH key — no new credentials.</CardDescription></CardHeader>
          <CardContent className="space-y-2.5">
            <Select value={manualAccount || "none"} onValueChange={(v) => setManualAccount(v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue placeholder="Select Git account…" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Select Git account…</SelectItem>
                {(accounts.data ?? []).map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.account_name} — {a.ssh_username}@{a.hostname}</SelectItem>)}
              </SelectContent>
            </Select>
            <Input value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} placeholder="git@10.80.1.250:internal/dashboard-v2.git" className="font-mono text-xs" />
            <Button size="sm" className="w-full" disabled={!manualAccount || manualUrl.trim().length < 5 || addManual.isPending} onClick={() => addManual.mutate()}>
              {addManual.isPending ? "Validating & cloning…" : "Register & clone"}
            </Button>
            <p className="text-[11px] leading-relaxed text-zinc-600">Verified with <code className="font-mono">git ls-remote</code> using strict host-key checking before cloning.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><FolderGit2 className="h-4 w-4 text-emerald-400" />Import local repository</CardTitle>
            <CardDescription>Monitor a path on this machine — ideal for testing or LAN-only setups.</CardDescription></CardHeader>
          <CardContent className="space-y-2.5">
            <Label>Repository path</Label>
            <Input value={localPath} onChange={(e) => setLocalPath(e.target.value)} placeholder="/Users/you/projects/my-app" className="font-mono text-xs" />
            <Button size="sm" variant="secondary" className="w-full" disabled={localPath.trim().length < 2 || importLocal.isPending} onClick={() => importLocal.mutate()}>
              {importLocal.isPending ? "Importing…" : "Import & synchronize"}
            </Button>
            <p className="text-[11px] leading-relaxed text-zinc-600">Commitly creates a read-only mirror clone under its data directory. Your original repository is never modified.</p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-3">
        <CardContent className="pt-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-zinc-500" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search repositories…" className="pl-8" />
            </div>
            <span className="text-xs text-zinc-500">{rows.length} repositories · tick “compare” to benchmark several at once</span>
          </div>
          {repos.isLoading ? <Loading /> : repos.error ? <ErrorBox error={repos.error} onRetry={() => repos.refetch()} /> :
            rows.length ? (
              <Table>
                <TableHeader>{table.getHeaderGroups().map((hg) => <TableRow key={hg.id}>{hg.headers.map((h) => <TableHead key={h.id}>{flexRender(h.column.columnDef.header, h.getContext())}</TableHead>)}</TableRow>)}</TableHeader>
                <TableBody>{table.getRowModel().rows.map((row) => <TableRow key={row.id}>{row.getVisibleCells().map((c) => <TableCell key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</TableCell>)}</TableRow>)}</TableBody>
              </Table>
            ) : (
              <p className="py-10 text-center text-sm text-zinc-500">No repositories yet. Discover them above, add an SSH URL, or import a local path.</p>
            )}
        </CardContent>
      </Card>

      {compared.length >= 2 && (
        <Card className="mt-3">
          <CardHeader><CardTitle>Repository comparison</CardTitle><CardDescription>{compared.map((r) => r.name).join(" vs ")}</CardDescription></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={compared.map((r) => ({ name: r.name, commits: r.total_commits ?? 0, insertions: r.insertions ?? 0, deletions: r.deletions ?? 0 }))} margin={{ top: 8, right: 12, bottom: 0, left: -10 }}>
                <CartesianGrid stroke="#232326" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: "#a1a1aa", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#27272a" }} interval={0} />
                <YAxis tick={{ fill: "#71717a", fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                <Bar dataKey="commits" name="Commits" fill="#10b981" radius={[4, 4, 0, 0]} barSize={28} />
                <Bar dataKey="insertions" name="Lines added" fill="#38bdf8" radius={[4, 4, 0, 0]} barSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      <Dialog open={detailId !== null} onClose={() => setDetailId(null)} title={detail.data?.name ?? "Repository"} description={detail.data?.remote_url} wide>
        {detail.isLoading ? <Loading /> : detail.error ? <ErrorBox error={detail.error} /> : detail.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["Total commits", fmtInt(detail.data.total_commits ?? 0)],
                ["Lines added", `+${fmtInt(detail.data.insertions ?? 0)}`],
                ["Lines deleted", `−${fmtInt(detail.data.deletions ?? 0)}`],
                ["Files modified", fmtInt(detail.data.files_changed ?? 0)],
                ["Default branch", detail.data.default_branch ?? "—"],
                ["Last commit", fmtDate(detail.data.last_commit_at)],
                ["Last sync", fmtDate(detail.data.last_synced_at)],
                ["Git account", detail.data.git_account_name ?? "Local"],
              ].map(([k, v]) => (
                <div key={k} className="rounded-md border border-zinc-800 bg-zinc-900/40 px-3 py-2.5">
                  <p className="text-[11px] uppercase tracking-wider text-zinc-500">{k}</p>
                  <p className="mt-0.5 truncate text-[13px] font-medium text-zinc-100" title={v}>{v}</p>
                </div>
              ))}
            </div>
            {detail.data.description && <p className="text-[13px] text-zinc-400">{detail.data.description}</p>}
            {detail.data.branches && detail.data.branches.length > 0 && (
              <div>
                <h3 className="mb-2 text-[13px] font-medium text-zinc-200">Branches ({detail.data.branches.length})</h3>
                <div className="flex flex-wrap gap-1.5">
                  {detail.data.branches.map((b) => <Badge key={b.branch_name} tone="blue">{b.branch_name}</Badge>)}
                </div>
              </div>
            )}
            {detail.data.authors && detail.data.authors.length > 0 && (
              <div>
                <h3 className="mb-2 text-[13px] font-medium text-zinc-200">Authors</h3>
                <ul className="space-y-1">
                  {detail.data.authors.map((a) => <li key={a.author} className="flex justify-between text-[13px]"><span className="text-zinc-300">{a.author}</span><span className="text-zinc-500">{a.commits} commits</span></li>)}
                </ul>
              </div>
            )}
            {detail.data.last_error && <p className="rounded-md border border-red-900/50 bg-red-950/20 px-3 py-2 text-xs text-red-300">{detail.data.last_error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => detailId && syncOne.mutate(detailId)} disabled={syncOne.isPending}>Synchronize now</Button>
              <Button onClick={() => setDetailId(null)}>Done</Button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  )
}
