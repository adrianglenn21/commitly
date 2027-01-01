import * as React from "react"
import { useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts"
import { Download, FileText, FileSpreadsheet, ListChecks } from "lucide-react"
import { api, downloadExport } from "@/services/api"
import type { Report } from "@/types/api"
import { useFilters } from "@/context/FiltersContext"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label } from "@/components/ui/input"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table"
import { PageHeader, Loading, ErrorBox, StatCard, Delta, ChartTip, BarList, fmtInt } from "@/components/shared"
import { fmtDate, fmtDay } from "@/lib/utils"

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

export default function ReportsPage() {
  const { filters } = useFilters()
  const [searchParams] = useSearchParams()
  const paramKind = searchParams.get("kind")
  const paramDate = searchParams.get("date")
  const [kind, setKind] = React.useState<"daily" | "weekly" | "monthly" | "yearly">(
    paramKind === "weekly" || paramKind === "monthly" || paramKind === "yearly" ? paramKind : "daily")
  const [date, setDate] = React.useState(() =>
    paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate.slice(0, 10)) ? paramDate.slice(0, 10) : new Date().toISOString().slice(0, 10))
  const [exporting, setExporting] = React.useState<string | null>(null)

  const path = `/api/v1/reports/${kind}`
  const qs = new URLSearchParams({ date: `${date}T12:00:00` })
  if (filters.repository_id) qs.set("repository_id", String(filters.repository_id))
  if (filters.account_id) qs.set("account_id", String(filters.account_id))
  const report = useQuery({ queryKey: ["report", kind, date, filters.repository_id, filters.account_id], queryFn: () => api.get<Report>(`${path}?${qs.toString()}`) })

  const doExport = async (format: string) => {
    setExporting(format)
    try { await downloadExport(kind, format, filters, `${date}T12:00:00`) } catch { /* surfaced by browser */ }
    setExporting(null)
  }

  const r = report.data

  // Yearly charts bucket days into months; weekly/monthly stay daily.
  const chartData = React.useMemo(() => {
    const pts = report.data?.daily_activity ?? []
    if (kind === "yearly") {
      const map = new Map<string, number>()
      for (const p of pts) map.set(p.date.slice(0, 7), (map.get(p.date.slice(0, 7)) ?? 0) + p.commits)
      return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => ({ label: `${MONTH_NAMES[Number(k.slice(5, 7)) - 1]} '${k.slice(2, 4)}`, commits: v }))
    }
    return pts.map((p) => ({ label: p.date.slice(5), commits: p.commits }))
  }, [report.data, kind])

  return (
    <>
      <PageHeader title="Development Reports" description="Daily, weekly, monthly and yearly summaries generated from real Git history — accomplishments are taken from your commit messages, never invented. Pick any date; the report covers its day, week (Mon–Sun), month or year."
        actions={
          <>
            <div className="flex rounded-md border border-zinc-700/70 bg-zinc-900/60 p-0.5">
              {(["daily", "weekly", "monthly", "yearly"] as const).map((k) => (
                <button key={k} onClick={() => setKind(k)} className={`rounded px-3 py-1 text-xs font-medium capitalize cursor-pointer ${kind === k ? "bg-zinc-800 text-zinc-50" : "text-zinc-400 hover:text-zinc-200"}`}>{k}</button>
              ))}
            </div>
            <div className="flex items-center gap-2"><Label>Period</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8.5 w-[160px]" /></div>
            <Button variant="secondary" size="sm" onClick={() => doExport("csv")} disabled={exporting !== null}><FileSpreadsheet className="h-3.5 w-3.5" />{exporting === "csv" ? "Exporting…" : "CSV"}</Button>
            <Button size="sm" onClick={() => doExport("pdf")} disabled={exporting !== null}><FileText className="h-3.5 w-3.5" />{exporting === "pdf" ? "Exporting…" : "PDF"}</Button>
          </>
        } />

      {report.isLoading ? <Loading label="Generating report…" /> : report.error ? <ErrorBox error={report.error} onRetry={() => report.refetch()} /> : r && (
        <>
          <p className="mb-3 text-[13px] text-zinc-400">
            {({ daily: "Daily summary", weekly: "Weekly summary", monthly: "Monthly summary", yearly: "Yearly summary" } as const)[kind]} · <span className="text-zinc-200">{fmtDay(r.period_start)} — {fmtDay(r.period_end)}</span>
            {r.repositories_worked_on.length > 0 && <> · repositories: <span className="text-zinc-200">{r.repositories_worked_on.join(", ")}</span></>}
          </p>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <StatCard label="Total commits" value={fmtInt(r.total_commits)} sub={<Delta value={r.change_pct} />} accent />
            <StatCard label="Lines added" value={`+${fmtInt(r.lines_added)}`} sub="insertions" />
            <StatCard label="Lines deleted" value={`−${fmtInt(r.lines_deleted)}`} sub="deletions" />
            <StatCard label="Files modified" value={fmtInt(r.files_modified)} />
            <StatCard label="Most active repository" value={r.most_active_repository ?? "—"} sub={({ daily: "today", weekly: "this week", monthly: "this month", yearly: "this year" } as const)[kind]} />
          </div>

          <div className="mt-3 grid gap-3 xl:grid-cols-2">
            <Card>
              <CardHeader className="flex-row items-center gap-2 space-y-0"><ListChecks className="h-4 w-4 text-emerald-400" /><CardTitle>Accomplishments</CardTitle></CardHeader>
              <CardDescription className="px-4">Summary derived from commit subjects in this period</CardDescription>
              <CardContent className="pt-2">
                {r.accomplishments.length ? (
                  <ul className="space-y-1.5">
                    {r.accomplishments.map((a, i) => <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-zinc-300"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />{a}</li>)}
                  </ul>
                ) : <p className="py-6 text-center text-sm text-zinc-500">No commits in this period.</p>}
              </CardContent>
            </Card>

            <div className="space-y-3">
              <Card>
                <CardHeader><CardTitle>Category distribution</CardTitle><CardDescription>Most active development categories</CardDescription></CardHeader>
                <CardContent>
                  {r.category_distribution.length ? (
                    <BarList items={r.category_distribution.slice(0, 6).map((c) => ({ label: c.name, value: c.percentage, color: c.color, suffix: "%" }))} max={Math.max(1, ...r.category_distribution.map((c) => c.percentage))} />
                  ) : <p className="py-4 text-center text-sm text-zinc-500">No classified activity.</p>}
                </CardContent>
              </Card>
              <Card>
                <CardHeader><CardTitle>Top features</CardTitle><CardDescription>Features touched most in this period</CardDescription></CardHeader>
                <CardContent>
                  {r.top_features.length ? (
                    <ul className="space-y-1.5">
                      {r.top_features.slice(0, 6).map((f, i) => (
                        <li key={i} className="flex items-baseline justify-between gap-3 text-[13px]">
                          <span className="truncate text-zinc-300">{f.feature ?? "General"}{f.area ? <span className="text-zinc-500"> · {f.area}</span> : null}</span>
                          <span className="shrink-0 text-zinc-500">{f.commits} commits</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="py-4 text-center text-sm text-zinc-500">—</p>}
                </CardContent>
              </Card>
            </div>
          </div>

          {kind !== "daily" && (
            <Card className="mt-3">
              <CardHeader>
                <CardTitle>{kind === "yearly" ? "Monthly activity" : kind === "monthly" ? "Daily activity" : "Daily activity comparison"}</CardTitle>
                <CardDescription>{kind === "yearly" ? "Commits per month this year" : kind === "monthly" ? "Commits per day this month" : "Commits per day this week"}</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={chartData} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                    <CartesianGrid stroke="#232326" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: "#71717a", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#27272a" }} interval={kind === "monthly" ? 2 : 0} />
                    <YAxis tick={{ fill: "#71717a", fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip content={<ChartTip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
                    <Bar dataKey="commits" name="Commits" fill="#10b981" radius={[4, 4, 0, 0]} barSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          <Card className="mt-3">
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <div><CardTitle>Commit timeline</CardTitle><CardDescription>{fmtInt(r.timeline.length)} commits</CardDescription></div>
              <Download className="h-4 w-4 text-zinc-600" />
            </CardHeader>
            <CardContent>
              {r.timeline.length ? (
                <Table>
                  <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Repository</TableHead><TableHead>Subject</TableHead><TableHead>Category</TableHead><TableHead className="text-right">Files</TableHead><TableHead className="text-right">+ / −</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {r.timeline.map((t, i) => (
                      <TableRow key={i}>
                        <TableCell className="whitespace-nowrap text-zinc-400">{fmtDate(t.time)}</TableCell>
                        <TableCell>{t.repository_name}</TableCell>
                        <TableCell className="max-w-[380px] truncate text-zinc-200">{t.subject}</TableCell>
                        <TableCell className="text-zinc-400">{t.category ?? "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">{t.files_changed}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums"><span className="text-emerald-400">+{t.insertions}</span> <span className="text-red-400">−{t.deletions}</span></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : <p className="py-8 text-center text-sm text-zinc-500">Nothing committed in this period.</p>}
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}
