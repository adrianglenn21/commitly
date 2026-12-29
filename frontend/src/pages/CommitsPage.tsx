import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import { useReactTable, getCoreRowModel, flexRender, type ColumnDef } from "@tanstack/react-table"
import { Search, ChevronLeft, ChevronRight, ArrowUpDown } from "lucide-react"
import { api, filterQS } from "@/services/api"
import type { Category, CommitItem, CommitPage } from "@/types/api"
import { useFilters } from "@/context/FiltersContext"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input, Label } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Dialog } from "@/components/ui/dialog"
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table"
import { PageHeader, Loading, ErrorBox } from "@/components/shared"
import { fmtDate } from "@/lib/utils"

const PAGE_SIZE = 25

export default function CommitsPage() {
  const { filters, setFilters } = useFilters()
  const [search, setSearch] = React.useState("")
  const [debounced, setDebounced] = React.useState("")
  const [categoryId, setCategoryId] = React.useState("")
  const [author, setAuthor] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [selectedId, setSelectedId] = React.useState<number | null>(null)

  React.useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1) }, 300); return () => clearTimeout(t) }, [search])
  React.useEffect(() => { setPage(1) }, [categoryId, author, filters])

  const qs = filterQS({ ...filters, author: author || filters.author }, {
    search: debounced || undefined,
    category_id: categoryId ? Number(categoryId) : undefined,
    page, page_size: PAGE_SIZE,
  })
  const commits = useQuery({ queryKey: ["commits", qs], queryFn: () => api.get<CommitPage>(`/api/v1/commits${qs}`) })
  const cats = useQuery({ queryKey: ["all-categories"], queryFn: () => api.get<Category[]>("/api/v1/categories") })
  const detail = useQuery({ queryKey: ["commit", selectedId], queryFn: () => api.get<CommitItem>(`/api/v1/commits/${selectedId}`), enabled: selectedId !== null })

  const columns: ColumnDef<CommitItem>[] = [
    { accessorKey: "short_hash", header: "Commit", cell: ({ row }) => <code className="rounded bg-zinc-800/80 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">{row.original.short_hash}</code> },
    { accessorKey: "subject", header: "Message", cell: ({ row }) => (
      <div className="max-w-[420px]"><p className="truncate font-medium text-zinc-100">{row.original.subject}</p><p className="truncate text-xs text-zinc-500">{row.original.feature_name ?? ""}</p></div>) },
    { accessorKey: "repository_name", header: "Repository" },
    { accessorKey: "branch_name", header: "Branch", cell: ({ row }) => <span className="font-mono text-xs text-zinc-400">{row.original.branch_name ?? "—"}</span> },
    { accessorKey: "author_name", header: "Author" },
    { accessorKey: "committed_at", header: "Date", cell: ({ row }) => <span className="whitespace-nowrap text-zinc-400">{fmtDate(row.original.committed_at)}</span> },
    { accessorKey: "files_changed", header: "Files", cell: ({ row }) => <span className="tabular-nums">{row.original.files_changed}</span> },
    { accessorKey: "insertions", header: "+ / −", cell: ({ row }) => <span className="whitespace-nowrap tabular-nums"><span className="text-emerald-400">+{row.original.insertions}</span> <span className="text-red-400">−{row.original.deletions}</span></span> },
    { accessorKey: "category", header: "Category", cell: ({ row }) => row.original.category ? <Badge>{row.original.category}</Badge> : <span className="text-zinc-600">—</span> },
  ]
  const table = useReactTable({ data: commits.data?.items ?? [], columns, getCoreRowModel: getCoreRowModel() })
  const totalPages = commits.data?.total_pages ?? 1

  return (
    <>
      <PageHeader title="Commit Explorer" description="Search and filter your entire Git history across repositories. Select a commit for full detail — source contents are never exposed by default." />

      <Card>
        <CardContent className="pt-4">
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <div className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-zinc-500" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search subject, message or hash…" className="pl-8" />
            </div>
            <div className="space-y-1"><Label>Category</Label>
              <Select value={categoryId || "all"} onValueChange={(v) => setCategoryId(v === "all" ? "" : v)}>
                <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {(cats.data ?? []).map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Author</Label>
              <Input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Name or email" className="w-[180px]" />
            </div>
            <div className="space-y-1"><Label>Branch</Label>
              <Input value={filters.branch ?? ""} onChange={(e) => setFilters({ branch: e.target.value || undefined })} placeholder="e.g. main" className="w-[150px] font-mono text-xs" />
            </div>
          </div>

          {commits.isLoading ? <Loading /> : commits.error ? <ErrorBox error={commits.error} onRetry={() => commits.refetch()} /> :
            commits.data && commits.data.items.length ? (
              <>
                <Table>
                  <TableHeader>{table.getHeaderGroups().map((hg) => (
                    <TableRow key={hg.id}>{hg.headers.map((h) => (
                      <TableHead key={h.id}>
                        <button className="inline-flex items-center gap-1 hover:text-zinc-200 cursor-pointer" onClick={h.column.getToggleSortingHandler()}>
                          {flexRender(h.column.columnDef.header, h.getContext())}{h.column.getCanSort() && <ArrowUpDown className="h-3 w-3 opacity-50" />}
                        </button>
                      </TableHead>))}
                    </TableRow>))}
                  </TableHeader>
                  <TableBody>{table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id} className="cursor-pointer" onClick={() => setSelectedId(row.original.id)}>
                      {row.getVisibleCells().map((c) => <TableCell key={c.id}>{flexRender(c.column.columnDef.cell, c.getContext())}</TableCell>)}
                    </TableRow>))}
                  </TableBody>
                </Table>
                <div className="mt-3 flex items-center justify-between text-xs text-zinc-500">
                  <span>{commits.data.total} commits · page {commits.data.page} of {totalPages}</span>
                  <div className="flex gap-1">
                    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-3.5 w-3.5" />Previous</Button>
                    <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next<ChevronRight className="h-3.5 w-3.5" /></Button>
                  </div>
                </div>
              </>
            ) : <p className="py-10 text-center text-sm text-zinc-500">No commits match these filters. Try widening the date range or synchronizing a repository.</p>}
        </CardContent>
      </Card>

      <Dialog open={selectedId !== null} onClose={() => setSelectedId(null)} title="Commit detail" description={detail.data ? `${detail.data.repository_name ?? ""} · ${detail.data.branch_name ?? ""}` : undefined} wide>
        {detail.isLoading ? <Loading /> : detail.error ? <ErrorBox error={detail.error} /> : detail.data && (
          <div className="space-y-4 text-[13px]">
            <pre className="whitespace-pre-wrap rounded-md border border-zinc-800 bg-zinc-900/50 p-3 font-sans text-zinc-100">{detail.data.commit_message}</pre>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
              <Info k="Hash" v={detail.data.commit_hash} mono />
              <Info k="Parents" v={detail.data.parent_hashes.length ? detail.data.parent_hashes.map((p) => p.slice(0, 8)).join(", ") : "—"} mono />
              <Info k="Date" v={fmtDate(detail.data.committed_at)} />
              <Info k="Author" v={`${detail.data.author_name ?? ""} <${detail.data.author_email ?? ""}>`} />
              <Info k="Committer" v={`${detail.data.committer_name ?? ""} <${detail.data.committer_email ?? ""}>`} />
              <Info k="Repository" v={detail.data.repository_name ?? "—"} />
              <Info k="Branch" v={detail.data.branch_name ?? "—"} mono />
              <Info k="Category" v={detail.data.category ?? "—"} />
              <Info k="Feature" v={detail.data.feature_name ?? "—"} />
              <Info k="Files changed" v={String(detail.data.files_changed)} />
              <Info k="Insertions" v={`+${detail.data.insertions}`} />
              <Info k="Deletions" v={`−${detail.data.deletions}`} />
            </div>
            {detail.data.classification_method && (
              <p className="text-xs text-zinc-500">
                Classification: <span className="text-zinc-300">{detail.data.classification_method}</span>
                {detail.data.confidence_score !== null ? ` · ${Math.round(detail.data.confidence_score * 100)}% confidence` : ""}
                {detail.data.manually_verified ? " · manually verified" : " · automatic"}
                {detail.data.area ? ` · area: ${detail.data.area}` : ""}
              </p>
            )}
            <div>
              <h3 className="mb-2 text-[13px] font-medium text-zinc-200">Changed files ({detail.data.changed_files?.length ?? 0})</h3>
              {detail.data.changed_files?.length ? (
                <Table>
                  <TableHeader><TableRow><TableHead>Path</TableHead><TableHead>Type</TableHead><TableHead className="text-right">+ / −</TableHead></TableRow></TableHeader>
                  <TableBody>{detail.data.changed_files.map((f, i) => (
                    <TableRow key={i}>
                      <TableCell className="max-w-[380px] truncate font-mono text-xs">{f.file_path}</TableCell>
                      <TableCell><Badge>{f.change_type}</Badge></TableCell>
                      <TableCell className="text-right tabular-nums"><span className="text-emerald-400">+{f.insertions}</span> <span className="text-red-400">−{f.deletions}</span></TableCell>
                    </TableRow>))}
                  </TableBody>
                </Table>
              ) : <p className="text-zinc-500">No file-level data recorded.</p>}
            </div>
          </div>
        )}
      </Dialog>
    </>
  )
}

function Info({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div><p className="text-[11px] uppercase tracking-wider text-zinc-500">{k}</p><p className={`mt-0.5 truncate text-zinc-200 ${mono ? "font-mono text-xs" : ""}`} title={v}>{v}</p></div>
  )
}
