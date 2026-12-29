import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts"
import { Pencil, Plus, RefreshCw, Trash2, Sparkles, BookCheck } from "lucide-react"
import { api, filterQS } from "@/services/api"
import type { Category, CategoryStat, CommitItem, CommitPage, FeatureStat, Rule } from "@/types/api"
import { useFilters } from "@/context/FiltersContext"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Dialog } from "@/components/ui/dialog"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table"
import { PageHeader, Loading, ErrorBox, ChartTip, BarList, fmtInt, EmptyState } from "@/components/shared"

export default function FeaturesPage() {
  const { filters } = useFilters()
  const qc = useQueryClient()
  const qs = filterQS(filters)
  const [editing, setEditing] = React.useState<CommitItem | null>(null)
  const [showCatForm, setShowCatForm] = React.useState(false)
  const [showRuleForm, setShowRuleForm] = React.useState(false)
  const [ruleCategory, setRuleCategory] = React.useState("")
  const [ruleApplies, setRuleApplies] = React.useState("any")
  const [notice, setNotice] = React.useState<string | null>(null)

  const invalidate = () => { qc.invalidateQueries() }

  const categoriesStat = useQuery({ queryKey: ["categories", qs], queryFn: () => api.get<CategoryStat[]>(`/api/v1/analytics/categories${qs}`) })
  const features = useQuery({ queryKey: ["features", qs], queryFn: () => api.get<FeatureStat[]>(`/api/v1/analytics/features${qs}`) })
  const allCategories = useQuery({ queryKey: ["all-categories"], queryFn: () => api.get<Category[]>("/api/v1/categories") })
  const rules = useQuery({ queryKey: ["rules"], queryFn: () => api.get<Rule[]>("/api/v1/classification-rules") })
  const recent = useQuery({ queryKey: ["recent-commits", qs], queryFn: () => api.get<CommitPage>(`/api/v1/commits${filterQS(filters, { page: 1, page_size: 25 })}`) })

  const recalc = useMutation({ mutationFn: () => api.post<{ recalculated: number }>("/api/v1/commits/recalculate-classifications"),
    onSuccess: (d) => { setNotice(`Recalculated ${d.recalculated} classifications.`); invalidate() } })

  const createCat = useMutation({
    mutationFn: (body: unknown) => api.post("/api/v1/categories", body),
    onSuccess: () => { setShowCatForm(false); setNotice("Category created. Recalculate to apply it."); invalidate() },
  })
  const delCat = useMutation({ mutationFn: (id: number) => api.del(`/api/v1/categories/${id}`), onSuccess: invalidate })
  const createRule = useMutation({
    mutationFn: (body: unknown) => api.post("/api/v1/classification-rules", body),
    onSuccess: () => { setShowRuleForm(false); setNotice("Rule saved. Recalculate to apply."); invalidate() },
  })
  const delRule = useMutation({ mutationFn: (id: number) => api.del(`/api/v1/classification-rules/${id}`), onSuccess: invalidate })
  const saveClassification = useMutation({
    mutationFn: (args: { id: number; body: unknown }) => api.put(`/api/v1/commits/${args.id}/classification`, args.body),
    onSuccess: () => { setEditing(null); setNotice("Classification updated and marked manually verified."); invalidate() },
  })

  const catData = categoriesStat.data ?? []
  const featureChart = (features.data ?? []).slice(0, 10).map((f) => ({ name: (f.feature ?? "General").slice(0, 28), commits: f.commits }))

  return (
    <>
      <PageHeader
        title="Feature Intelligence"
        description="Deterministic, rule-based classification of commits into features and categories — from messages, paths, extensions and branches. Counts show development activity, not effort."
        actions={<Button variant="secondary" size="sm" onClick={() => recalc.mutate()} disabled={recalc.isPending}><RefreshCw className={recalc.isPending ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />Recalculate classifications</Button>}
      />
      {notice && <div className="mb-4 rounded-md border border-emerald-900/60 bg-emerald-950/30 px-3.5 py-2.5 text-[13px] text-emerald-300">{notice}</div>}

      {categoriesStat.isLoading || features.isLoading ? <Loading label="Analyzing features…" /> :
        categoriesStat.error ? <ErrorBox error={categoriesStat.error} /> :
        !catData.length ? (
          <EmptyState title="No classified commits yet" description="Synchronize a repository and Commitly will automatically classify every commit into features and categories using configurable rules." />
        ) : (
          <>
            <div className="grid gap-3 xl:grid-cols-5">
              <Card className="xl:col-span-2">
                <CardHeader>
                  <CardTitle>Category distribution</CardTitle>
                  <CardDescription>Share of classified commits</CardDescription>
                </CardHeader>
                <CardContent>
                  <ResponsiveContainer width="100%" height={220}>
                    <PieChart>
                      <Pie data={catData} dataKey="commits" nameKey="name" innerRadius={52} outerRadius={88} paddingAngle={2} stroke="#121214" strokeWidth={2}>
                        {catData.map((c) => <Cell key={c.name} fill={c.color} />)}
                      </Pie>
                      <Tooltip content={<ChartTip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {catData.map((c) => <Badge key={c.name} className="border-transparent" ><span className="mr-1 h-2 w-2 rounded-full" style={{ background: c.color }} />{c.name} · {c.percentage}%</Badge>)}
                  </div>
                </CardContent>
              </Card>

              <Card className="xl:col-span-3">
                <CardHeader>
                  <CardTitle>Most frequently worked-on features</CardTitle>
                  <CardDescription>Derived from commit messages and changed paths</CardDescription>
                </CardHeader>
                <CardContent>
                  {featureChart.length ? (
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart data={featureChart} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
                        <CartesianGrid stroke="#232326" strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" tick={{ fill: "#71717a", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#27272a" }} allowDecimals={false} />
                        <YAxis type="category" dataKey="name" width={170} tick={{ fill: "#a1a1aa", fontSize: 11 }} tickLine={false} axisLine={false} />
                        <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                        <Bar dataKey="commits" name="Commits" fill="#10b981" radius={[0, 4, 4, 0]} barSize={15} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : <p className="py-10 text-center text-sm text-zinc-500">No features yet.</p>}
                </CardContent>
              </Card>
            </div>

            <Card className="mt-3">
              <CardHeader>
                <CardTitle>Category activity</CardTitle>
                <CardDescription>Commits and share per category</CardDescription>
              </CardHeader>
              <CardContent>
                <BarList items={catData.map((c) => ({ label: `${c.name} (${fmtInt(c.commits)})`, value: c.percentage, color: c.color, suffix: "%" }))} max={Math.max(1, ...catData.map((c) => c.percentage))} />
              </CardContent>
            </Card>
          </>
        )}

      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Classification management</CardTitle>
              <CardDescription>Correct recent classifications manually</CardDescription>
            </div>
            <Sparkles className="h-4 w-4 text-zinc-600" />
          </CardHeader>
          <CardContent>
            {recent.isLoading ? <Loading /> : recent.data?.items.length ? (
              <ul className="divide-y divide-zinc-800/70">
                {recent.data.items.slice(0, 12).map((c) => (
                  <li key={c.id} className="flex items-center gap-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] text-zinc-200">{c.feature_name ?? c.subject}</p>
                      <p className="truncate text-xs text-zinc-500">
                        {c.category ?? "Uncategorized"}{c.area ? ` · ${c.area}` : ""} · {c.repository_name}
                      </p>
                    </div>
                    {c.manually_verified
                      ? <Badge tone="green"><BookCheck className="h-3 w-3" />verified</Badge>
                      : <Badge>{c.classification_method ?? "rule"}{c.confidence_score !== null ? ` · ${Math.round(c.confidence_score * 100)}%` : ""}</Badge>}
                    <Button variant="ghost" size="icon" title="Edit classification" onClick={() => setEditing(c)}><Pencil className="h-3.5 w-3.5" /></Button>
                  </li>
                ))}
              </ul>
            ) : <p className="py-6 text-center text-sm text-zinc-500">No commits to classify yet.</p>}
          </CardContent>
        </Card>

        <div className="space-y-3">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Categories</CardTitle>
                <CardDescription>Default and custom development categories</CardDescription>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setShowCatForm((v) => !v)}><Plus className="h-3.5 w-3.5" />Category</Button>
            </CardHeader>
            <CardContent>
              {showCatForm && (
                <form className="mb-3 grid gap-2 rounded-md border border-zinc-800 bg-zinc-900/40 p-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const fd = new FormData(e.currentTarget)
                    createCat.mutate({ name: fd.get("name"), color: fd.get("color") || "#10b981", keywords: String(fd.get("keywords") ?? "").split(",").map((s) => s.trim()).filter(Boolean) })
                  }}>
                  <Input name="name" required placeholder="Category name, e.g. Machine Learning" />
                  <div className="flex gap-2">
                    <Input name="color" type="color" defaultValue="#10b981" className="h-9 w-14 shrink-0 p-1" />
                    <Input name="keywords" placeholder="Keywords (comma separated)" className="flex-1" />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setShowCatForm(false)}>Cancel</Button>
                    <Button type="submit" size="sm" disabled={createCat.isPending}>Create category</Button>
                  </div>
                  {createCat.isError && <p className="text-xs text-red-400">{(createCat.error as Error).message}</p>}
                </form>
              )}
              <div className="flex flex-wrap gap-1.5">
                {(allCategories.data ?? []).map((c) => (
                  <span key={c.id} className="group inline-flex items-center gap-1.5 rounded-full border border-zinc-700/70 bg-zinc-900/60 py-1 pl-2.5 pr-1.5 text-xs text-zinc-300">
                    <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
                    {c.name}<span className="text-zinc-600">{c.commit_count ?? 0}</span>
                    <button title="Delete category" onClick={() => delCat.mutate(c.id)} className="rounded p-0.5 text-zinc-600 hover:text-red-400 cursor-pointer"><Trash2 className="h-3 w-3" /></button>
                  </span>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle>Keyword classification rules</CardTitle>
                <CardDescription>Higher priority rules win during recalculation</CardDescription>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setShowRuleForm((v) => !v)}><Plus className="h-3.5 w-3.5" />Rule</Button>
            </CardHeader>
            <CardContent>
              {showRuleForm && (
                <form className="mb-3 grid grid-cols-2 gap-2 rounded-md border border-zinc-800 bg-zinc-900/40 p-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const fd = new FormData(e.currentTarget)
                    createRule.mutate({ keyword: fd.get("keyword"), category_name: ruleCategory || (allCategories.data?.[0]?.name ?? ""), applies_to: ruleApplies, priority: Number(fd.get("priority") || 50) })
                  }}>
                  <Input name="keyword" required placeholder="Keyword, e.g. mqtt" />
                  <Select value={ruleCategory || (allCategories.data?.[0]?.name ?? "")} onValueChange={setRuleCategory}>
                    <SelectTrigger><SelectValue placeholder="Category" /></SelectTrigger>
                    <SelectContent>
                      {(allCategories.data ?? []).map((c) => <SelectItem key={c.id} value={c.name}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={ruleApplies} onValueChange={setRuleApplies}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Message or path</SelectItem>
                      <SelectItem value="message">Message only</SelectItem>
                      <SelectItem value="path">Path only</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input name="priority" type="number" defaultValue={50} min={1} max={999} />
                  <div className="col-span-2 flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setShowRuleForm(false)}>Cancel</Button>
                    <Button type="submit" size="sm" disabled={createRule.isPending}>Save rule</Button>
                  </div>
                  {createRule.isError && <p className="col-span-2 text-xs text-red-400">{(createRule.error as Error).message}</p>}
                </form>
              )}
              {rules.data?.length ? (
                <Table>
                  <TableHeader><TableRow><TableHead>Keyword</TableHead><TableHead>Category</TableHead><TableHead>Applies</TableHead><TableHead className="w-10" /></TableRow></TableHeader>
                  <TableBody>
                    {rules.data.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-mono text-xs">{r.keyword}</TableCell>
                        <TableCell>{r.category_name}</TableCell>
                        <TableCell><Badge>{r.applies_to}</Badge></TableCell>
                        <TableCell><Button variant="ghost" size="icon" onClick={() => delRule.mutate(r.id)}><Trash2 className="h-3.5 w-3.5 text-zinc-500" /></Button></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : <p className="py-4 text-center text-[13px] text-zinc-500">No custom rules. Built-in keyword rules classify commits automatically.</p>}
            </CardContent>
          </Card>
        </div>
      </div>

      <EditClassificationDialog commit={editing} categories={allCategories.data ?? []} onClose={() => setEditing(null)}
        onSave={(body) => editing && saveClassification.mutate({ id: editing.id, body })} pending={saveClassification.isPending} />
    </>
  )
}

function EditClassificationDialog({ commit, categories, onClose, onSave, pending }: {
  commit: CommitItem | null; categories: Category[]; onClose: () => void; onSave: (body: unknown) => void; pending: boolean
}) {
  const [catId, setCatId] = React.useState<number | "">("")
  const [feature, setFeature] = React.useState("")
  const [area, setArea] = React.useState("")
  React.useEffect(() => {
    if (commit) { setCatId(commit.category_id ?? ""); setFeature(commit.feature_name ?? ""); setArea(commit.area ?? "") }
  }, [commit])
  return (
    <Dialog open={!!commit} onClose={onClose} title="Edit classification" description={commit?.subject ?? ""}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave({ category_id: catId === "" ? null : Number(catId), feature_name: feature, area }) }}>
        <div className="space-y-1.5"><Label>Category</Label>
          <Select value={catId === "" ? "none" : String(catId)} onValueChange={(v) => setCatId(v === "none" ? "" : Number(v))}>
            <SelectTrigger><SelectValue placeholder="Select category…" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Select category…</SelectItem>
              {categories.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label>Feature name</Label><Input value={feature} onChange={(e) => setFeature(e.target.value)} /></div>
        <div className="space-y-1.5"><Label>Area</Label><Input value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Backend, IoT Dashboard" /></div>
        <p className="text-xs text-zinc-500">Saving marks this classification as manually verified. Recalculation will preserve it.</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save classification"}</Button>
        </div>
      </form>
    </Dialog>
  )
}
