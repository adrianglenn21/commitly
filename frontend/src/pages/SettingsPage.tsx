import * as React from "react"
import { useNavigate, useParams } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { KeyRound, Plus, RefreshCw, Trash2, Copy, ShieldCheck, FlaskConical, Pencil, Radar, ServerCog, LockKeyhole } from "lucide-react"
import { api } from "@/services/api"
import type { GitAccount, HostScan, Repository, SyncLog, SyncStatus, TestResult } from "@/types/api"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Textarea, Label } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge, statusTone } from "@/components/ui/badge"
import { Dialog } from "@/components/ui/dialog"
import { Switch } from "@/components/ui/switch"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table"
import { PageHeader, Loading, ErrorBox, StatCard, fmtInt } from "@/components/shared"
import { GitAccountWizard } from "@/features/git-accounts/Wizard"
import { fmtDate } from "@/lib/utils"

const TABS = [
  { key: "connections", label: "Git Connections" },
  { key: "ssh", label: "SSH Key Management" },
  { key: "monitoring", label: "Repository Monitoring" },
  { key: "sync", label: "Synchronization" },
  { key: "general", label: "General" },
] as const
type TabKey = (typeof TABS)[number]["key"]

export default function SettingsPage() {
  const { section } = useParams()
  const navigate = useNavigate()
  const tab: TabKey = (TABS.some((t) => t.key === section) ? section : "connections") as TabKey
  return (
    <>
      <PageHeader title="Settings" description="Configure Git connections, SSH credentials, monitoring and background synchronization." />
      <Tabs value={tab} onValueChange={(v) => navigate(`/settings/${v}`)}>
        <TabsList>
          {TABS.map((t) => <TabsTrigger key={t.key} value={t.key}>{t.label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="connections"><ConnectionsTab /></TabsContent>
        <TabsContent value="ssh"><SSHKeysTab /></TabsContent>
        <TabsContent value="monitoring"><MonitoringTab /></TabsContent>
        <TabsContent value="sync"><SyncTab /></TabsContent>
        <TabsContent value="general"><GeneralTab /></TabsContent>
      </Tabs>
    </>
  )
}

function useAccountsTabQueries() {
  const accounts = useQuery({ queryKey: ["accounts"], queryFn: () => api.get<GitAccount[]>("/api/v1/git-accounts") })
  return accounts
}

function ConnectionsTab() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const accounts = useAccountsTabQueries()
  const [wizard, setWizard] = React.useState(false)
  const [editing, setEditing] = React.useState<GitAccount | null>(null)
  const [testFor, setTestFor] = React.useState<GitAccount | null>(null)
  const [testUrl, setTestUrl] = React.useState("")
  const [testResult, setTestResult] = React.useState<TestResult | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)
  const invalidate = () => qc.invalidateQueries()

  const del = useMutation({ mutationFn: (id: number) => api.del(`/api/v1/git-accounts/${id}`), onSuccess: () => { setNotice("Git account removed (its repositories were also removed)."); invalidate() } })
  const syncAll = useMutation({ mutationFn: () => api.post("/api/v1/repositories/sync-all"), onSuccess: () => { setNotice("Synchronization finished for monitored repositories."); invalidate() } })
  const testConn = useMutation({
    mutationFn: (a: GitAccount) => api.post<TestResult>(`/api/v1/git-accounts/${a.id}/test-connection`, { repository_url: testUrl || null }),
    onSuccess: (t) => { setTestResult(t); invalidate() },
  })

  return (
    <>
      {notice && <div className="mb-4 rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3.5 py-2.5 text-[13px] text-emerald-300">{notice}</div>}
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setWizard(true)}><Plus className="h-4 w-4" />Add Git account</Button>
      </div>
      {accounts.isLoading ? <Loading /> : accounts.error ? <ErrorBox error={accounts.error} onRetry={() => accounts.refetch()} /> :
        !accounts.data?.length ? (
          <Card><CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <KeyRound className="h-6 w-6 text-emerald-400" />
            <p className="text-sm font-medium text-zinc-200">No Git accounts connected</p>
            <p className="max-w-md text-[13px] text-zinc-500">Connect your self-hosted Git server once. A single SSH key then monitors every repository you select.</p>
            <Button className="mt-2" onClick={() => setWizard(true)}><Plus className="h-4 w-4" />Connect Git account</Button>
          </CardContent></Card>
        ) : (
          <div className="grid gap-3 xl:grid-cols-2">
            {accounts.data.map((a) => (
              <Card key={a.id}>
                <CardContent className="pt-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold text-zinc-50">{a.account_name}</p>
                      <p className="mt-0.5 font-mono text-xs text-zinc-500">{a.ssh_username}@{a.hostname}:{a.port}</p>
                    </div>
                    <Badge tone={statusTone(a.connection_status)}>{a.connection_status.replace(/_/g, " ")}</Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-md bg-zinc-900/50 px-2 py-2"><p className="text-sm font-semibold text-zinc-100">{a.repository_count}</p><p className="text-[11px] text-zinc-500">repositories</p></div>
                    <div className="rounded-md bg-zinc-900/50 px-2 py-2"><p className="text-sm font-semibold text-zinc-100">{a.has_private_key ? a.key_algorithm ?? "key" : "—"}</p><p className="text-[11px] text-zinc-500">SSH key</p></div>
                    <div className="rounded-md bg-zinc-900/50 px-2 py-2"><p className="truncate text-sm font-semibold text-zinc-100">{a.provider_type}</p><p className="text-[11px] text-zinc-500">provider</p></div>
                  </div>
                  <p className="mt-2.5 text-xs text-zinc-500">Last successful connection: <span className="text-zinc-300">{fmtDate(a.last_connected_at)}</span>
                    {a.host_key_verified && <span className="ml-2 inline-flex items-center gap-1 text-emerald-400"><ShieldCheck className="h-3 w-3" />host key verified</span>}
                  </p>
                  <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-zinc-800/70 pt-3.5">
                    <Button variant="secondary" size="sm" onClick={() => { setTestFor(a); setTestResult(null); setTestUrl("") }}><FlaskConical className="h-3.5 w-3.5" />Test</Button>
                    <Button variant="outline" size="sm" onClick={() => navigate("/settings/ssh")}><KeyRound className="h-3.5 w-3.5" />SSH keys</Button>
                    <Button variant="outline" size="sm" onClick={() => navigate("/repositories")}><Radar className="h-3.5 w-3.5" />Discover</Button>
                    <Button variant="outline" size="sm" onClick={() => syncAll.mutate()} disabled={syncAll.isPending}><RefreshCw className="h-3.5 w-3.5" />Sync repos</Button>
                    <Button variant="ghost" size="sm" onClick={() => setEditing(a)}><Pencil className="h-3.5 w-3.5" />Edit</Button>
                    <Button variant="danger" size="sm" className="ml-auto" onClick={() => { if (confirm(`Remove Git account “${a.account_name}” and all its repositories?`)) del.mutate(a.id) }}><Trash2 className="h-3.5 w-3.5" />Remove</Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

      <GitAccountWizard open={wizard} onClose={() => setWizard(false)} onDone={() => navigate("/repositories")} />

      <Dialog open={!!testFor} onClose={() => setTestFor(null)} title={`Test connection — ${testFor?.account_name ?? ""}`}>
        <div className="space-y-3">
          <p className="text-[13px] text-zinc-400">Verifies TCP reachability and, when a repository URL is supplied, SSH authentication via <code className="font-mono">git ls-remote</code> with strict host-key checking.</p>
          <div className="space-y-1.5"><Label>Repository URL (optional)</Label>
            <Input value={testUrl} onChange={(e) => setTestUrl(e.target.value)} placeholder="git@10.80.1.250:internal/repo.git" className="font-mono text-xs" /></div>
          {testResult && (
            <div className="rounded-md border border-zinc-800 bg-zinc-900/50 px-3.5 py-3">
              <Badge tone={statusTone(testResult.status)}>{testResult.status.replace(/_/g, " ")}</Badge>
              <p className="mt-2 text-[13px] text-zinc-300">{testResult.detail}</p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setTestFor(null)}>Close</Button>
            <Button onClick={() => testFor && testConn.mutate(testFor)} disabled={testConn.isPending}>{testConn.isPending ? "Testing…" : "Run test"}</Button>
          </div>
        </div>
      </Dialog>

      <EditAccountDialog account={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setNotice("Git account updated."); invalidate() }} />
    </>
  )
}

function EditAccountDialog({ account, onClose, onSaved }: { account: GitAccount | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = React.useState({ account_name: "", hostname: "", port: 22, ssh_username: "git", provider_type: "custom", api_base_url: "", api_token: "" })
  React.useEffect(() => {
    if (account) setForm({ account_name: account.account_name, hostname: account.hostname, port: account.port, ssh_username: account.ssh_username, provider_type: account.provider_type, api_base_url: account.api_base_url ?? "", api_token: "" })
  }, [account])
  const mut = useMutation({
    mutationFn: () => api.put(`/api/v1/git-accounts/${account!.id}`, { ...form, api_base_url: form.api_base_url || null, api_token: form.api_token || undefined }),
    onSuccess: onSaved,
  })
  const set = (k: string, v: string | number) => setForm((f) => ({ ...f, [k]: v }))
  return (
    <Dialog open={!!account} onClose={onClose} title="Edit Git account">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); mut.mutate() }}>
        <div className="space-y-1.5"><Label>Account name</Label><Input value={form.account_name} onChange={(e) => set("account_name", e.target.value)} required /></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>Hostname</Label><Input value={form.hostname} onChange={(e) => set("hostname", e.target.value)} required className="font-mono" /></div>
          <div className="space-y-1.5"><Label>Port</Label><Input type="number" value={form.port} onChange={(e) => set("port", Number(e.target.value))} required /></div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>SSH username</Label><Input value={form.ssh_username} onChange={(e) => set("ssh_username", e.target.value)} required /></div>
          <div className="space-y-1.5"><Label>Provider</Label>
            <Select value={form.provider_type} onValueChange={(v) => set("provider_type", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="custom">Custom SSH</SelectItem>
                <SelectItem value="gitea">Gitea</SelectItem>
                <SelectItem value="forgejo">Forgejo</SelectItem>
                <SelectItem value="gitlab">GitLab</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1.5"><Label>API base URL (optional)</Label><Input value={form.api_base_url} onChange={(e) => set("api_base_url", e.target.value)} placeholder="http://10.80.1.250:3000" className="font-mono text-xs" /></div>
        <div className="space-y-1.5"><Label>New API token (optional)</Label><Input type="password" value={form.api_token} onChange={(e) => set("api_token", e.target.value)} placeholder="Leave empty to keep current token" autoComplete="off" /></div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={mut.isPending}>{mut.isPending ? "Saving…" : "Save changes"}</Button>
        </div>
      </form>
    </Dialog>
  )
}

function SSHKeysTab() {
  const qc = useQueryClient()
  const accounts = useAccountsTabQueries()
  const [selectedId, setSelectedId] = React.useState<string>("")
  const [notice, setNotice] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [genAlgo, setGenAlgo] = React.useState("ED25519")
  const [genPass, setGenPass] = React.useState("")
  const [upKey, setUpKey] = React.useState("")
  const [upPass, setUpPass] = React.useState("")
  const [scan, setScan] = React.useState<HostScan | null>(null)
  const [testResult, setTestResult] = React.useState<TestResult | null>(null)
  const [testUrl, setTestUrl] = React.useState("")
  const [copied, setCopied] = React.useState(false)

  React.useEffect(() => {
    if (!selectedId && accounts.data?.length) setSelectedId(String(accounts.data[0].id))
  }, [accounts.data, selectedId])

  const account = (accounts.data ?? []).find((a) => String(a.id) === selectedId)
  const pub = useQuery({ queryKey: ["pubkey", selectedId], queryFn: () => api.get<{ public_key: string | null; fingerprint: string | null; algorithm: string | null; has_key: boolean }>(`/api/v1/git-accounts/${selectedId}/ssh-keys/public`), enabled: !!selectedId })
  const invalidate = () => { qc.invalidateQueries() }
  const ok = (m: string) => { setNotice(m); setError(null); invalidate() }
  const fail = (e: unknown) => { setError(e instanceof Error ? e.message : "Operation failed"); setNotice(null) }

  const generate = useMutation({ mutationFn: () => api.post<{ public_key: string }>(`/api/v1/git-accounts/${selectedId}/ssh-keys/generate`, { algorithm: genAlgo, passphrase: genPass || null }),
    onSuccess: () => { setGenPass(""); ok("New keypair generated and stored encrypted. Install the public key shown below on your Git server.") }, onError: fail })
  const upload = useMutation({ mutationFn: () => api.post(`/api/v1/git-accounts/${selectedId}/ssh-keys/upload`, { private_key: upKey, passphrase: upPass || null }),
    onSuccess: () => { setUpKey(""); setUpPass(""); ok("Private key validated and stored encrypted.") }, onError: fail })
  const delKey = useMutation({ mutationFn: () => api.del(`/api/v1/git-accounts/${selectedId}/ssh-keys`), onSuccess: () => ok("SSH key removed."), onError: fail })
  const fetchHost = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error("Select an account first")
      return api.post<HostScan>("/api/v1/git-accounts/verify-host", { hostname: account.hostname, port: account.port })
    }, onSuccess: setScan, onError: fail })
  const approve = useMutation({
    mutationFn: async () => api.post<HostScan>(`/api/v1/git-accounts/${selectedId}/approve-host-key`),
    onSuccess: (s) => { setScan(s); ok("Host key approved and stored in Commitly's managed known_hosts.") }, onError: fail })
  const testConn = useMutation({
    mutationFn: () => api.post<TestResult>(`/api/v1/git-accounts/${selectedId}/test-connection`, { repository_url: testUrl || null }),
    onSuccess: setTestResult, onError: fail })

  const copyPub = async () => {
    if (!pub.data?.public_key) return
    try { await navigator.clipboard.writeText(pub.data.public_key); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }

  if (accounts.isLoading) return <Loading />
  if (!accounts.data?.length) return <Card><CardContent className="py-10 text-center text-sm text-zinc-500">Add a Git account first (Git Connections tab), then manage its SSH key here.</CardContent></Card>

  return (
    <>
      {notice && <div className="mb-4 rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3.5 py-2.5 text-[13px] text-emerald-300">{notice}</div>}
      {error && <div className="mb-4"><ErrorBox error={error} onRetry={() => setError(null)} /></div>}

      <div className="mb-4 max-w-sm space-y-1.5"><Label>Git account</Label>
        <Select value={selectedId} onValueChange={(v) => { setSelectedId(v); setScan(null); setTestResult(null) }}>
          <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
          <SelectContent>
            {(accounts.data ?? []).map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.account_name} — {a.ssh_username}@{a.hostname}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div><CardTitle>Current key</CardTitle><CardDescription>Private keys are encrypted at rest and never displayed or sent back by the API.</CardDescription></div>
            <LockKeyhole className="h-4 w-4 text-zinc-600" />
          </CardHeader>
          <CardContent className="space-y-3">
            {pub.data?.has_key ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="green">{pub.data.algorithm ?? "SSH key"}</Badge>
                  {pub.data.fingerprint && <code className="font-mono text-xs text-zinc-300">{pub.data.fingerprint}</code>}
                </div>
                <div className="rounded-md border border-zinc-800 bg-zinc-950 px-3 py-2.5">
                  <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">Public key — install this on the Git server</p>
                  <code className="block break-all font-mono text-[11px] leading-relaxed text-emerald-200">{pub.data.public_key}</code>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={copyPub}><Copy className="h-3.5 w-3.5" />{copied ? "Copied" : "Copy public key"}</Button>
                  <Button variant="danger" size="sm" onClick={() => { if (confirm("Remove the stored SSH private key for this account?")) delKey.mutate() }}><Trash2 className="h-3.5 w-3.5" />Remove key</Button>
                </div>
                <p className="text-xs leading-relaxed text-zinc-500">Gitea/Forgejo: Settings → SSH Keys. Plain SSH servers: append to the git user's <code className="font-mono">~/.ssh/authorized_keys</code>.</p>
              </>
            ) : <p className="text-[13px] text-zinc-500">No SSH key stored for this account yet. Generate one or upload an existing key below.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Generate new keypair</CardTitle><CardDescription>ED25519 by default; RSA 3072 also supported.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Algorithm</Label>
                <Select value={genAlgo} onValueChange={setGenAlgo}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ED25519">ED25519</SelectItem>
                    <SelectItem value="RSA">RSA 3072</SelectItem>
                  </SelectContent>
                </Select></div>
              <div className="space-y-1.5"><Label>Passphrase (optional)</Label><Input type="password" value={genPass} onChange={(e) => setGenPass(e.target.value)} autoComplete="new-password" /></div>
            </div>
            <Button onClick={() => generate.mutate()} disabled={generate.isPending}><KeyRound className="h-4 w-4" />{generate.isPending ? "Generating…" : "Generate & store"}</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Upload existing key</CardTitle><CardDescription>OpenSSH PEM (ED25519/RSA). Validated before storage.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Textarea rows={6} value={upKey} onChange={(e) => setUpKey(e.target.value)} placeholder={"-----BEGIN OPENSSH PRIVATE KEY-----\n…"} />
            <div className="space-y-1.5"><Label>Passphrase (if protected)</Label><Input type="password" value={upPass} onChange={(e) => setUpPass(e.target.value)} autoComplete="off" /></div>
            <Button variant="secondary" onClick={() => upload.mutate()} disabled={upload.isPending || upKey.length < 20}>{upload.isPending ? "Validating…" : "Validate & store"}</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Host verification & connection test</CardTitle><CardDescription>StrictHostKeyChecking is always enforced; unknown hosts are never auto-trusted.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => fetchHost.mutate()} disabled={fetchHost.isPending}><ShieldCheck className="h-3.5 w-3.5" />Fetch fingerprint</Button>
              <Button size="sm" onClick={() => approve.mutate()} disabled={!scan?.ok || approve.isPending}>Approve host key</Button>
            </div>
            {scan && scan.fingerprints.map((f) => (
              <p key={f.key_type} className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-xs">
                <span className="uppercase text-zinc-500">{f.key_type}</span><code className="font-mono text-zinc-100">{f.fingerprint}</code>
              </p>
            ))}
            {scan && !scan.ok && <p className="text-[13px] text-red-300">{scan.error}</p>}
            {account?.host_key_verified && <p className="text-xs text-emerald-400">Host key verified: <code className="font-mono">{account.host_key_fingerprint}</code></p>}
            <div className="space-y-1.5 border-t border-zinc-800/70 pt-3">
              <Label>Test against repository (optional)</Label>
              <div className="flex gap-2">
                <Input value={testUrl} onChange={(e) => setTestUrl(e.target.value)} placeholder="git@host:owner/repo.git" className="flex-1 font-mono text-xs" />
                <Button variant="secondary" size="sm" onClick={() => testConn.mutate()} disabled={testConn.isPending}><FlaskConical className="h-3.5 w-3.5" />Test</Button>
              </div>
              {testResult && (
                <p className="rounded-md border border-zinc-800 bg-zinc-900/50 px-3 py-2.5 text-[13px] text-zinc-300">
                  <Badge tone={statusTone(testResult.status)} className="mr-2">{testResult.status.replace(/_/g, " ")}</Badge>{testResult.detail}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  )
}

function MonitoringTab() {
  const qc = useQueryClient()
  const repos = useQuery({ queryKey: ["repositories"], queryFn: () => api.get<Repository[]>("/api/v1/repositories") })
  const [intervals, setIntervals] = React.useState<Record<number, string>>({})
  const [notice, setNotice] = React.useState<string | null>(null)
  const invalidate = () => qc.invalidateQueries()
  const toggle = useMutation({ mutationFn: (args: { id: number; v: boolean }) => api.put(`/api/v1/repositories/${args.id}`, { is_monitored: args.v }), onSuccess: invalidate })
  const saveInterval = useMutation({ mutationFn: (id: number) => api.put(`/api/v1/repositories/${id}`, { sync_interval: intervals[id] ? Number(intervals[id]) : null }),
    onSuccess: () => { setNotice("Synchronization interval saved for this repository."); invalidate() } })
  const syncOne = useMutation({ mutationFn: (id: number) => api.post(`/api/v1/repositories/${id}/sync`), onSuccess: invalidate })

  return (
    <>
      {notice && <div className="mb-4 rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3.5 py-2.5 text-[13px] text-emerald-300">{notice}</div>}
      <p className="mb-4 max-w-2xl text-[13px] leading-relaxed text-zinc-500">
        Only monitored repositories are synchronized on schedule. Disabling a repository keeps its collected history but pauses collection.
        A per-repository interval (minutes) overrides the global schedule; leave empty to inherit it.
      </p>
      {repos.isLoading ? <Loading /> : repos.error ? <ErrorBox error={repos.error} /> : !repos.data?.length ? (
        <Card><CardContent className="py-10 text-center text-sm text-zinc-500">No repositories yet — add or discover one from the Repositories page.</CardContent></Card>
      ) : (
        <Card><CardContent className="pt-4">
          <Table>
            <TableHeader><TableRow><TableHead>Repository</TableHead><TableHead>Account</TableHead><TableHead>Status</TableHead><TableHead>Monitored</TableHead><TableHead>Interval (min)</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {repos.data.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><p className="font-medium text-zinc-100">{r.name}</p><p className="max-w-[260px] truncate font-mono text-[11px] text-zinc-500">{r.remote_url}</p></TableCell>
                  <TableCell>{r.git_account_name ?? "—"}</TableCell>
                  <TableCell><Badge tone={statusTone(r.sync_status)}>{r.sync_status.replace("_", " ")}</Badge></TableCell>
                  <TableCell><Switch checked={r.is_monitored} onCheckedChange={(v) => toggle.mutate({ id: r.id, v })} /></TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <Input type="number" min={5} placeholder="global" className="h-8 w-24" value={intervals[r.id] ?? (r.sync_interval ?? "")}
                        onChange={(e) => setIntervals((prev) => ({ ...prev, [r.id]: e.target.value }))} />
                      <Button variant="ghost" size="sm" onClick={() => saveInterval.mutate(r.id)}>Save</Button>
                    </div>
                  </TableCell>
                  <TableCell className="text-right"><Button variant="outline" size="sm" onClick={() => syncOne.mutate(r.id)} disabled={syncOne.isPending}><RefreshCw className="h-3.5 w-3.5" />Sync now</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
    </>
  )
}

function SyncTab() {
  const qc = useQueryClient()
  const [notice, setNotice] = React.useState<string | null>(null)
  const status = useQuery({ queryKey: ["sync-status"], queryFn: () => api.get<SyncStatus>("/api/v1/sync/status") })
  const logs = useQuery({ queryKey: ["sync-logs"], queryFn: () => api.get<SyncLog[]>("/api/v1/sync-logs?limit=30") })
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.get<{ sync_interval_minutes: string }>("/api/v1/settings") })
  const [interval, setInterval] = React.useState("")
  React.useEffect(() => { if (settings.data) setInterval(settings.data.sync_interval_minutes) }, [settings.data])
  const invalidate = () => qc.invalidateQueries()

  const syncAll = useMutation({ mutationFn: () => api.post("/api/v1/repositories/sync-all"),
    onSuccess: (d: unknown) => { const r = d as { synced: number; failed: number }; setNotice(`Synchronization complete: ${r.synced} succeeded, ${r.failed} failed. Failures are isolated per repository.`); invalidate() } })
  const save = useMutation({ mutationFn: () => api.put(`/api/v1/settings/sync_interval_minutes`, { value: interval }),
    onSuccess: () => { setNotice(`Default sync interval set to ${interval} minutes (applies to the scheduler job).`); invalidate() } })

  const s = status.data
  return (
    <>
      {notice && <div className="mb-4 rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3.5 py-2.5 text-[13px] text-emerald-300">{notice}</div>}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard label="Total repositories" value={fmtInt(s?.total_repositories ?? 0)} />
        <StatCard label="Monitored" value={fmtInt(s?.monitored ?? 0)} accent />
        <StatCard label="Synced successfully" value={fmtInt(s?.success ?? 0)} />
        <StatCard label="With errors" value={fmtInt(s?.errors ?? 0)} sub={s?.last_successful_sync ? `Last success ${fmtDate(s.last_successful_sync)}` : "never"} />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Schedule</CardTitle><CardDescription>Background synchronization runs independently of this browser.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5"><Label>Default interval (minutes)</Label>
              <Input type="number" min={5} value={interval} onChange={(e) => setInterval(e.target.value)} /></div>
            <Button onClick={() => save.mutate()} disabled={save.isPending || !interval}><ServerCog className="h-4 w-4" />{save.isPending ? "Saving…" : "Save schedule"}</Button>
            <Button variant="secondary" className="w-full" onClick={() => syncAll.mutate()} disabled={syncAll.isPending}>
              <RefreshCw className={syncAll.isPending ? "h-4 w-4 animate-spin" : "h-4 w-4"} />{syncAll.isPending ? "Synchronizing…" : "Synchronize all now"}
            </Button>
            <p className="text-xs leading-relaxed text-zinc-500">Overlapping jobs are prevented per repository, commits are de-duplicated by hash, and one failing repository never blocks the others. Set <code className="font-mono">COMMITLY_SCHEDULER=0</code> to disable the background scheduler.</p>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Synchronization log</CardTitle><CardDescription>Most recent attempts across repositories</CardDescription></CardHeader>
          <CardContent>
            {logs.isLoading ? <Loading /> : logs.data?.length ? (
              <Table>
                <TableHeader><TableRow><TableHead>Repository</TableHead><TableHead>Started</TableHead><TableHead>Duration</TableHead><TableHead>Status</TableHead><TableHead className="text-right">New commits</TableHead></TableRow></TableHeader>
                <TableBody>
                  {logs.data.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="text-zinc-200">{l.repository_name ?? `Repository ${l.repository_id ?? "—"}`}</TableCell>
                      <TableCell className="whitespace-nowrap text-zinc-400">{fmtDate(l.started_at)}</TableCell>
                      <TableCell className="text-zinc-400">{l.started_at && l.completed_at ? `${Math.max(0, Math.round((new Date(l.completed_at).getTime() - new Date(l.started_at).getTime()) / 1000))}s` : "—"}</TableCell>
                      <TableCell><Badge tone={statusTone(l.status)}>{l.status}</Badge>{l.error_message && <p className="mt-1 max-w-[320px] truncate text-[11px] text-red-300" title={l.error_message}>{l.error_message}</p>}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.commits_processed}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : <p className="py-8 text-center text-sm text-zinc-500">No synchronization attempts yet.</p>}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

function GeneralTab() {
  const qc = useQueryClient()
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.get<{ app_name: string; sync_interval_minutes: string; values: Record<string, string> }>("/api/v1/settings") })
  const [appName, setAppName] = React.useState("")
  const [notice, setNotice] = React.useState<string | null>(null)
  React.useEffect(() => { if (settings.data) setAppName(settings.data.app_name) }, [settings.data])
  const save = useMutation({ mutationFn: () => api.put("/api/v1/settings/app_name", { value: appName }),
    onSuccess: () => { setNotice("Saved."); qc.invalidateQueries({ queryKey: ["settings"] }) } })

  return (
    <>
      {notice && <div className="mb-4 rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3.5 py-2.5 text-[13px] text-emerald-300">{notice}</div>}
      <div className="grid gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Application</CardTitle><CardDescription>Stored in the Settings table (SQLite).</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5"><Label>Application name</Label><Input value={appName} onChange={(e) => setAppName(e.target.value)} /></div>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Security posture</CardTitle><CardDescription>How Commitly protects your credentials and repositories.</CardDescription></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-[13px] leading-relaxed text-zinc-400">
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />Private keys and passphrases are encrypted (Fernet) before reaching SQLite; the master key lives in <code className="font-mono text-zinc-200">data/secrets/master.key</code> (0600) or <code className="font-mono text-zinc-200">COMMITLY_MASTER_KEY</code> — never in the database.</li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />SSH host keys are verified with <code className="font-mono text-zinc-200">StrictHostKeyChecking=yes</code> against a managed known_hosts file.</li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />Git runs via argument arrays (no shell), read-only, into dedicated mirror clones. Temporary key files are 0600 and deleted after each operation.</li>
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />Private keys are never returned by the API, stored in browser storage, or written to logs. Serve Commitly over HTTPS when submitting credentials remotely.</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
