import * as React from "react"
import { useForm, type Resolver } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Check, Copy, ShieldCheck, KeyRound, Server, FlaskConical, FolderSearch, ListChecks, PartyPopper } from "lucide-react"
import { api } from "@/services/api"
import type { DiscoveredRepo, GitAccount, HostScan, TestResult } from "@/types/api"
import { Button } from "@/components/ui/button"
import { Input, Textarea, Label } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge, statusTone } from "@/components/ui/badge"
import { Dialog } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

const STEPS = [
  { label: "Connection", icon: Server },
  { label: "SSH Authentication", icon: KeyRound },
  { label: "Host Verification", icon: ShieldCheck },
  { label: "Connection Test", icon: FlaskConical },
  { label: "Discovery", icon: FolderSearch },
  { label: "Select Repositories", icon: ListChecks },
  { label: "Complete", icon: PartyPopper },
]

const detailsSchema = z.object({
  account_name: z.string().min(1, "Name is required"),
  hostname: z.string().min(1, "Hostname is required"),
  port: z.coerce.number().int().min(1).max(65535),
  ssh_username: z.string().min(1, "SSH username is required"),
  provider_type: z.enum(["custom", "gitea", "forgejo", "gitlab"]),
  api_base_url: z.string().optional(),
  api_token: z.string().optional(),
})
type Details = z.infer<typeof detailsSchema>

export function GitAccountWizard({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient()
  const [step, setStep] = React.useState(0)
  const [account, setAccount] = React.useState<GitAccount | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [scan, setScan] = React.useState<HostScan | null>(null)
  const [test, setTest] = React.useState<TestResult | null>(null)
  const [testUrl, setTestUrl] = React.useState("")
  const [authMode, setAuthMode] = React.useState<"generate" | "upload" | "skip">("generate")
  const [genPass, setGenPass] = React.useState("")
  const [upKey, setUpKey] = React.useState("")
  const [upPass, setUpPass] = React.useState("")
  const [publicKey, setPublicKey] = React.useState<string | null>(null)
  const [discovered, setDiscovered] = React.useState<DiscoveredRepo[] | null>(null)
  const [picked, setPicked] = React.useState<Set<string>>(new Set())
  const [manualUrl, setManualUrl] = React.useState("")
  const [copied, setCopied] = React.useState(false)

  const form = useForm<Details>({
    resolver: zodResolver(detailsSchema) as Resolver<Details>,
    defaultValues: { account_name: "", hostname: "", port: 22, ssh_username: "git", provider_type: "custom", api_base_url: "", api_token: "" },
  })

  const reset = () => {
    setStep(0); setAccount(null); setError(null); setScan(null); setTest(null); setTestUrl("")
    setPublicKey(null); setDiscovered(null); setPicked(new Set()); setManualUrl("")
    form.reset()
  }
  const close = () => { onClose(); setTimeout(reset, 200) }
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong")

  const createAccount = useMutation({
    mutationFn: (d: Details) => api.post<GitAccount>("/api/v1/git-accounts", {
      account_name: d.account_name, hostname: d.hostname, port: d.port, ssh_username: d.ssh_username,
      provider_type: d.provider_type, api_base_url: d.api_base_url || null, api_token: d.api_token || null,
    }),
    onSuccess: (a) => { setAccount(a); setError(null); qc.invalidateQueries({ queryKey: ["accounts"] }); setStep(1) },
    onError: fail,
  })

  const applyKey = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error("Create the account first")
      if (authMode === "generate") {
        const r = await api.post<{ public_key: string }>(`/api/v1/git-accounts/${account.id}/ssh-keys/generate`, { algorithm: "ED25519", passphrase: genPass || null })
        return r.public_key
      }
      if (authMode === "upload") {
        const r = await api.post<{ public_key: string }>(`/api/v1/git-accounts/${account.id}/ssh-keys/upload`, { private_key: upKey, passphrase: upPass || null })
        return r.public_key
      }
      return null
    },
    onSuccess: (pub) => { if (pub) setPublicKey(pub); setError(null); setStep(2); qc.invalidateQueries({ queryKey: ["accounts"] }) },
    onError: fail,
  })

  const fetchHost = useMutation({
    mutationFn: async () => {
      const d = form.getValues()
      return api.post<HostScan>("/api/v1/git-accounts/verify-host", { hostname: d.hostname, port: d.port })
    },
    onSuccess: (s) => { setScan(s); if (!s.ok) setError(s.error ?? "Could not fetch host key") },
    onError: fail,
  })

  const approveHost = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error("No account")
      return api.post<HostScan>(`/api/v1/git-accounts/${account.id}/approve-host-key`)
    },
    onSuccess: (s) => { setScan(s); setError(null); qc.invalidateQueries({ queryKey: ["accounts"] }); setStep(3) },
    onError: fail,
  })

  const runTest = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error("No account")
      return api.post<TestResult>(`/api/v1/git-accounts/${account.id}/test-connection`, { repository_url: testUrl || null })
    },
    onSuccess: (t) => { setTest(t); qc.invalidateQueries({ queryKey: ["accounts"] }) },
    onError: fail,
  })

  const runDiscover = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error("No account")
      return api.post<{ ok: boolean; error: string | null; repositories: DiscoveredRepo[] }>(`/api/v1/git-accounts/${account.id}/discover-repositories`)
    },
    onSuccess: (d) => {
      setDiscovered(d.repositories)
      setPicked(new Set(d.repositories.map((r) => r.ssh_url ?? "").filter(Boolean)))
      if (!d.ok) setError(d.error)
    },
    onError: fail,
  })

  const enableSelected = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error("No account")
      const created: string[] = []
      for (const url of picked) {
        const found = (discovered ?? []).find((r) => r.ssh_url === url)
        const body = found
          ? { name: found.name, namespace: found.namespace, remote_url: url, default_branch: found.default_branch, description: found.description, visibility: found.visibility, is_monitored: true }
          : { remote_url: url, is_monitored: true }
        const r = await api.post<{ name: string }>(`/api/v1/repositories?git_account_id=${account.id}`, body)
        created.push(r.name)
      }
      return created
    },
    onSuccess: () => { qc.invalidateQueries(); setStep(6) },
    onError: fail,
  })

  const addManual = useMutation({
    mutationFn: async () => {
      if (!account) throw new Error("No account")
      return api.post<{ name: string }>(`/api/v1/repositories?git_account_id=${account.id}`, { remote_url: manualUrl, is_monitored: true })
    },
    onSuccess: () => { setManualUrl(""); qc.invalidateQueries(); setError(null) },
    onError: fail,
  })

  const copyPub = async () => {
    if (!publicKey) return
    try { await navigator.clipboard.writeText(publicKey); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
  }

  const isProvider = form.watch("provider_type") !== "custom"

  return (
    <Dialog open={open} onClose={close} title="Connect a Git account" description="One SSH connection monitors many repositories. Commitly never displays your stored private key." wide>
      {/* Progress */}
      <div className="mb-5 flex items-center gap-1 overflow-x-auto pb-1">
        {STEPS.map((s, i) => (
          <React.Fragment key={s.label}>
            <div className="flex shrink-0 items-center gap-1.5">
              <span className={cn("flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-semibold",
                i < step ? "border-emerald-500 bg-emerald-500 text-zinc-950" : i === step ? "border-emerald-500 text-emerald-400" : "border-zinc-700 text-zinc-500")}>
                {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
              </span>
              <span className={cn("hidden text-xs font-medium sm:block", i === step ? "text-zinc-100" : "text-zinc-500")}>{s.label}</span>
            </div>
            {i < STEPS.length - 1 && <span className={cn("h-px flex-1 min-w-3", i < step ? "bg-emerald-500" : "bg-zinc-800")} />}
          </React.Fragment>
        ))}
      </div>

      {error && <div className="mb-4 rounded-md border border-red-900/50 bg-red-950/25 px-3.5 py-2.5 text-[13px] text-red-300">{error}</div>}

      {step === 0 && (
        <form className="space-y-3" onSubmit={form.handleSubmit((d) => createAccount.mutate(d))} noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Account name" error={form.formState.errors.account_name?.message}><Input {...form.register("account_name")} placeholder="e.g. Home Git Server" /></Field>
            <Field label="Provider type">
              <Select value={form.watch("provider_type")} onValueChange={(v) => form.setValue("provider_type", v as Details["provider_type"], { shouldValidate: true, shouldDirty: true })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="custom">Custom Git over SSH</SelectItem>
                  <SelectItem value="gitea">Gitea</SelectItem>
                  <SelectItem value="forgejo">Forgejo</SelectItem>
                  <SelectItem value="gitlab">GitLab</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Hostname / IP" error={form.formState.errors.hostname?.message}><Input {...form.register("hostname")} placeholder="10.80.1.250" className="font-mono" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="SSH port" error={form.formState.errors.port?.message}><Input type="number" {...form.register("port")} /></Field>
              <Field label="SSH username" error={form.formState.errors.ssh_username?.message}><Input {...form.register("ssh_username")} className="font-mono" /></Field>
            </div>
          </div>
          {isProvider && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="API base URL (optional)"><Input {...form.register("api_base_url")} placeholder="http://10.80.1.250:3000" className="font-mono text-xs" /></Field>
              <Field label="API token (needed for auto-discovery)"><Input type="password" {...form.register("api_token")} placeholder="Stored encrypted" autoComplete="off" /></Field>
            </div>
          )}
          <p className="text-xs leading-relaxed text-zinc-500">SSH remains the transport for all Git operations. Provider APIs are used only to discover repositories and require a personal access token (Forgejo/Gitea: Settings → Applications → Generate New Token; GitLab: Access tokens with `read_api`) — leave it empty if you'll add repositories manually by SSH URL.</p>
          <Footer onCancel={close} submitLabel={createAccount.isPending ? "Creating…" : "Continue"} submitting={createAccount.isPending} />
        </form>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-3">
            {([["generate", "Generate new ED25519 key"], ["upload", "Upload existing key"], ["skip", "Skip for now"]] as const).map(([mode, label]) => (
              <button key={mode} onClick={() => setAuthMode(mode)}
                className={cn("rounded-md border px-3 py-2.5 text-left text-[13px] font-medium cursor-pointer", authMode === mode ? "border-emerald-600 bg-emerald-950/30 text-emerald-200" : "border-zinc-800 text-zinc-400 hover:border-zinc-700")}>
                {label}
              </button>
            ))}
          </div>
          {authMode === "generate" && (
            <div className="space-y-2">
              <Field label="Passphrase (optional)"><Input type="password" value={genPass} onChange={(e) => setGenPass(e.target.value)} autoComplete="new-password" placeholder="Leave empty for an unencrypted key" /></Field>
              <p className="text-xs leading-relaxed text-zinc-500">Commitly generates an ED25519 keypair, encrypts the private key at rest (master key stored outside the database), and shows you the public key to install on your Git server.</p>
            </div>
          )}
          {authMode === "upload" && (
            <div className="space-y-2">
              <Field label="Private key (OpenSSH PEM)"><Textarea rows={6} value={upKey} onChange={(e) => setUpKey(e.target.value)} placeholder={"-----BEGIN OPENSSH PRIVATE KEY-----\n…"} /></Field>
              <Field label="Passphrase (if the key has one)"><Input type="password" value={upPass} onChange={(e) => setUpPass(e.target.value)} autoComplete="off" /></Field>
              <p className="text-xs text-zinc-500">Validated locally and stored encrypted. It is never returned by the API or written to logs.</p>
            </div>
          )}
          {publicKey && (
            <div className="space-y-2 rounded-md border border-zinc-800 bg-zinc-900/40 p-3">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-medium text-zinc-200">Public key — add this to your Git server</p>
                <Button type="button" variant="secondary" size="sm" onClick={copyPub}><Copy className="h-3.5 w-3.5" />{copied ? "Copied" : "Copy"}</Button>
              </div>
              <code className="block break-all rounded bg-zinc-950 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-emerald-200">{publicKey}</code>
              <p className="text-xs text-zinc-500">On Gitea/Forgejo: user settings → SSH Keys. On plain SSH servers: append it to the <code className="font-mono">~git/.ssh/authorized_keys</code> of the git user.</p>
            </div>
          )}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(0)}>Back</Button>
            <Button onClick={() => applyKey.mutate()} disabled={applyKey.isPending || (authMode === "upload" && upKey.length < 20)}>
              {applyKey.isPending ? "Applying…" : publicKey ? "Continue" : "Save & continue"}
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-zinc-400">
            Commitly verifies SSH host keys with strict checking — it never auto-trusts unknown hosts. Fetch the fingerprint,
            compare it with your server (e.g. via <code className="font-mono text-zinc-200">ssh-keyscan</code> on your LAN), then approve it explicitly.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => fetchHost.mutate()} disabled={fetchHost.isPending}>{fetchHost.isPending ? "Fetching…" : "Fetch host fingerprint"}</Button>
            <Button onClick={() => approveHost.mutate()} disabled={!scan?.ok || approveHost.isPending}>{approveHost.isPending ? "Approving…" : "Approve & store host key"}</Button>
          </div>
          {scan && (
            <div className="space-y-2">
              {scan.fingerprints.map((f) => (
                <div key={f.key_type} className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-800 bg-zinc-900/40 px-3 py-2.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <span className="text-xs font-medium uppercase text-zinc-400">{f.key_type}</span>
                  <code className="font-mono text-xs text-zinc-100">{f.fingerprint}</code>
                </div>
              ))}
              {!scan.ok && <p className="text-[13px] text-red-300">{scan.error}</p>}
              {scan.ok && <p className="text-xs text-zinc-500">Stored in Commitly's managed <code className="font-mono">known_hosts</code>. Future connections reject unexpected host-key changes.</p>}
            </div>
          )}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(1)}>Back</Button>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setStep(3)}>Skip for now</Button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <p className="text-[13px] leading-relaxed text-zinc-400">Test SSH authentication now — optionally against a repository URL (<code className="font-mono text-zinc-200">git ls-remote</code>).</p>
          <Field label="Repository URL (optional)"><Input value={testUrl} onChange={(e) => setTestUrl(e.target.value)} placeholder="git@10.80.1.250:internal/dashboard-v2.git" className="font-mono text-xs" /></Field>
          <Button variant="secondary" onClick={() => runTest.mutate()} disabled={runTest.isPending}>{runTest.isPending ? "Testing…" : "Test connection"}</Button>
          {test && (
            <div className={cn("rounded-md border px-3.5 py-3", test.status === "connected" ? "border-emerald-900/60 bg-emerald-950/25" : "border-amber-900/60 bg-amber-950/25")}>
              <div className="mb-1 flex items-center gap-2"><Badge tone={statusTone(test.status)}>{test.status.replace(/_/g, " ")}</Badge></div>
              <p className="text-[13px] text-zinc-300">{test.detail}</p>
            </div>
          )}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(2)}>Back</Button>
            <Button onClick={() => setStep(4)}>Continue</Button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          {isProvider ? (
            <>
              <p className="text-[13px] leading-relaxed text-zinc-400">Discover every repository this account can access via the {form.watch("provider_type")} API.</p>
              <Button variant="secondary" onClick={() => runDiscover.mutate()} disabled={runDiscover.isPending}>{runDiscover.isPending ? "Discovering…" : "Discover repositories"}</Button>
              {discovered && <p className="text-[13px] text-zinc-300">Found {discovered.length} repositories.</p>}
            </>
          ) : (
            <>
              <p className="text-[13px] leading-relaxed text-zinc-400">Generic SSH servers don't expose a repository listing API, so add repositories by their SSH URL. They reuse this account's SSH key — no extra credentials.</p>
              <div className="flex gap-2">
                <Input value={manualUrl} onChange={(e) => setManualUrl(e.target.value)} placeholder="git@host:owner/repo.git" className="flex-1 font-mono text-xs" />
                <Button variant="secondary" onClick={() => addManual.mutate()} disabled={manualUrl.trim().length < 5 || addManual.isPending}>{addManual.isPending ? "Validating…" : "Add repository"}</Button>
              </div>
              <p className="text-xs text-zinc-500">You can add more later from the Repositories page.</p>
            </>
          )}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(3)}>Back</Button>
            <Button onClick={() => setStep(5)}>{isProvider ? "Continue to selection" : "Continue"}</Button>
          </div>
        </div>
      )}

      {step === 5 && (
        <div className="space-y-4">
          {isProvider ? (
            <>
              <div className="flex items-center justify-between">
                <p className="text-[13px] text-zinc-400">{discovered?.length ?? 0} repositories discovered</p>
                <div className="flex gap-3 text-xs">
                  <button className="text-emerald-400 hover:underline cursor-pointer" onClick={() => setPicked(new Set((discovered ?? []).map((r) => r.ssh_url ?? "").filter(Boolean)))}>Select all</button>
                  <button className="text-zinc-400 hover:underline cursor-pointer" onClick={() => setPicked(new Set())}>Deselect all</button>
                </div>
              </div>
              <div className="max-h-72 space-y-1 overflow-y-auto rounded-md border border-zinc-800 p-2">
                {(discovered ?? []).map((r) => (
                  <label key={r.ssh_url ?? r.name} htmlFor={`wiz-${r.ssh_url ?? r.name}`} className="flex cursor-pointer items-center gap-2.5 rounded px-2 py-1.5 text-[13px] hover:bg-zinc-800/40">
                    <Checkbox id={`wiz-${r.ssh_url ?? r.name}`} checked={picked.has(r.ssh_url ?? "")}
                      onCheckedChange={(v) => setPicked((prev) => { const n = new Set(prev); if (v === true) n.add(r.ssh_url ?? ""); else n.delete(r.ssh_url ?? ""); return n })} />
                    <span className="min-w-0 flex-1 truncate text-zinc-200">{r.namespace ? `${r.namespace}/` : ""}{r.name}</span>
                    <span className="truncate font-mono text-[11px] text-zinc-500">{r.ssh_url}</span>
                    {r.visibility && <Badge>{r.visibility}</Badge>}
                  </label>
                ))}
                {!discovered?.length && <p className="py-6 text-center text-sm text-zinc-500">Nothing discovered yet — go back and run discovery, or finish and add repositories manually.</p>}
              </div>
            </>
          ) : (
            <p className="text-[13px] leading-relaxed text-zinc-400">Manual repositories default to monitored when added above. You can enable, disable and synchronize them any time from the Repositories page.</p>
          )}
          <div className="flex justify-between">
            <Button variant="ghost" onClick={() => setStep(4)}>Back</Button>
            {isProvider
              ? <Button onClick={() => enableSelected.mutate()} disabled={enableSelected.isPending || picked.size === 0}>{enableSelected.isPending ? "Enabling…" : `Enable monitoring (${picked.size})`}</Button>
              : <Button onClick={() => setStep(6)}>Finish</Button>}
          </div>
        </div>
      )}

      {step === 6 && (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15"><Check className="h-6 w-6 text-emerald-400" /></div>
          <div>
            <h3 className="text-base font-semibold text-zinc-50">Git account connected</h3>
            <p className="mx-auto mt-1 max-w-md text-[13px] leading-relaxed text-zinc-500">
              {account ? <>“{account.account_name}” is ready. Open the Repositories page and press <span className="text-zinc-300">Synchronize</span> to clone monitored repositories and import their history.</> : "Setup complete."}
            </p>
          </div>
          <div className="flex justify-center gap-2">
            <Button variant="secondary" onClick={() => { close(); onDone() }}>View repositories</Button>
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}

function Footer({ onCancel, submitLabel, submitting }: { onCancel: () => void; submitLabel: string; submitting: boolean }) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
      <Button type="submit" disabled={submitting}>{submitLabel}</Button>
    </div>
  )
}
