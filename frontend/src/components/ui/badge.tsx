import { cn } from "@/lib/utils"

const tones: Record<string, string> = {
  green: "bg-emerald-500/10 text-emerald-400 border-emerald-500/25",
  zinc: "bg-zinc-500/10 text-zinc-400 border-zinc-500/25",
  red: "bg-red-500/10 text-red-400 border-red-500/25",
  amber: "bg-amber-500/10 text-amber-400 border-amber-500/25",
  blue: "bg-sky-500/10 text-sky-400 border-sky-500/25",
  violet: "bg-violet-500/10 text-violet-400 border-violet-500/25",
}
export function Badge({ tone = "zinc", className, children }: { tone?: string; className?: string; children: React.ReactNode }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4", tones[tone] ?? tones.zinc, className)}>{children}</span>
}
export function statusTone(s: string): string {
  if (s === "connected" || s === "success") return "green"
  if (s === "error" || s === "failed" || s === "unreachable" || s === "authentication_failed") return "red"
  if (s === "host_key_verification_required" || s === "never_synced" || s === "unknown" || s === "timeout") return "amber"
  if (s === "running") return "blue"
  return "zinc"
}
