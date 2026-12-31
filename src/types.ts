export const DAYS = ['Upper A', 'Lower A', 'Upper B', 'Lower B'] as const
/** What the app calls each day. The database keeps the original names. */
export const DAY_LABEL: Record<string, string> = { 'Upper A': 'Upper 1', 'Lower A': 'Lower 1', 'Upper B': 'Upper 2', 'Lower B': 'Lower 2' }
/** `warmup` lists the reps of each warm-up set, like "10, 5". */
export type DayPlan = { order?: number; warmup: string; sets: number; reps: string; note: string }
export type Exercise = {
  id: string; name: string; days: string[]; target: string; archived: boolean; sort: number
  plan?: Record<string, DayPlan>
}
export type SetType = 'warmup' | 'working'
export type GymSet = {
  id: string; log_date: string; exercise_id: string; set_type: SetType
  set_number: number; weight_kg: number; reps: number
}
export type RunType = 'easy' | 'interval' | 'long'
export type Run = {
  id: string; log_date: string; run_type: RunType; distance_km: number; avg_pace_sec: number; splits: number[]
}
export type Body = {
  week_start: string; weight_kg: number | null; height_cm: number | null; waist_cm: number | null
  body_fat_pct: number | null; sleep_hours: number | null; protein_g: number | null; notes: string
}
export type Metric = 'weight' | 'reps' | 'run'
export type Goal = {
  id: string; name: string; metric: Metric; exercise_id: string | null
  start_value: number; target_value: number; target_date: string | null
}
export type Rule = { id: string; kind: 'rule' | 'caution'; body: string }
