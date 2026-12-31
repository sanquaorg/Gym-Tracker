// Dates are handled as local 'YYYY-MM-DD' strings. toISOString() is avoided
// because it converts to UTC, which is the previous day in India before 05:30.
export function toISO(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
export function fromISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const today = () => toISO(new Date())
export function addDays(s: string, n: number): string {
  const d = fromISO(s)
  d.setDate(d.getDate() + n)
  return toISO(d)
}
/** Training weeks run Saturday to Friday. */
export const weekStart = (s: string) => addDays(s, -((fromISO(s).getDay() + 1) % 7))
export const daysBetween = (a: string, b: string) =>
  Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / 86400000)
export const fmtDate = (s: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  fromISO(s).toLocaleDateString('en-GB', o)

/** The planned activity by weekday, Sunday first. */
export const PLAN = ['Lower A', 'Run', 'Upper B', 'Lower B', 'Rest', 'Run', 'Upper A'] as const
export const plannedFor = (s: string) => PLAN[fromISO(s).getDay()]

/** The reps of each warm-up set, from "10, 5". */
export const warmupReps = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)
type Planned = { warmup: string; sets: number; reps: string }
/** "Warm-up 2 sets (10, 5 reps), working 3 × 6-10" */
export function planText(p: Planned): string {
  const w = warmupReps(p.warmup)
  return [
    w.length && `warm-up ${w.length} ${w.length === 1 ? 'set' : 'sets'} (${w.join(', ')} reps)`,
    p.sets && `working ${p.sets} × ${p.reps}`,
  ].filter(Boolean).join(', ')
}

/** Reads a decimal, accepting a comma. Returns null when it is not a plain number. */
export function parseNum(s: string): number | null {
  const t = s.trim().replace(',', '.')
  return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Number(t) : null
}
/** Reads a pace as 5:30, 5.30, 530 or 5 (minutes). Returns seconds, or null. */
export function parsePace(s: string): number | null {
  const t = s.trim()
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(t) ?? /^(\d{1,2})(\d{2})$/.exec(t) ?? /^(\d{1,2})()$/.exec(t)
  if (!m) return null
  const sec = Number(m[2] || 0)
  const total = Number(m[1]) * 60 + sec
  return sec < 60 && total >= 60 && total < 3600 ? total : null
}
export const fmtPace = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`

/** Average pace from per-km splits; the last split may cover a part kilometre. */
export function avgFromSplits(splits: number[], km: number): number | null {
  if (!splits.length || splits.length !== Math.ceil(km)) return null
  const last = km - (splits.length - 1)
  const total = splits.reduce((sum, s, i) => sum + s * (i === splits.length - 1 ? last : 1), 0)
  return Math.round(total / km)
}
export const goalPct = (start: number, target: number, current: number) =>
  Math.max(0, Math.min(100, Math.floor(((current - start) / (target - start)) * 100)))
export const num = (n: number, digits = 1) => n.toLocaleString('en-GB', { maximumFractionDigits: digits })

/** Clean axis ticks from zero, or from near the minimum when zero would flatten the line. */
export function ticks(min: number, max: number, fromZero: boolean): number[] {
  let lo = fromZero ? 0 : min
  let hi = max
  if (hi - lo < 1e-9) { hi += 1; if (!fromZero) lo = Math.max(0, lo - 1) }
  const raw = (hi - lo) / 3
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw - 1e-9)!
  const out: number[] = []
  const first = Math.floor(lo / step + 1e-9)
  const last = Math.ceil(hi / step - 1e-9)
  for (let i = first; i <= last; i++) out.push(Number((i * step).toFixed(6)))
  return out
}
