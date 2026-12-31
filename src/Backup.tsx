import { useState, type ChangeEvent } from 'react'
import { allRows, db, msg } from './supabase'
import { today } from './lib'
import { ErrorNote } from './ui'

/** Each table with a unique column to page by. */
const TABLES = [
  ['exercises', 'id'], ['gym_sets', 'id'], ['runs', 'id'], ['rest_days', 'log_date'],
  ['body_metrics', 'week_start'], ['goals', 'id'], ['rules', 'id'],
] as const
type Row = Record<string, unknown>
type Counts = Record<(typeof TABLES)[number][0], number>
const LABELS: [keyof Counts, string, string][] = [
  ['gym_sets', 'set', 'sets'], ['runs', 'run', 'runs'], ['rest_days', 'rest day', 'rest days'], ['body_metrics', 'check-in', 'check-ins'],
  ['exercises', 'exercise', 'exercises'], ['goals', 'goal', 'goals'], ['rules', 'rule or caution', 'rules and cautions'],
]
const list = (c: Counts, all: boolean) =>
  LABELS.filter(([k]) => all || c[k]).map(([k, one, many]) => `${c[k].toLocaleString('en-GB')} ${c[k] === 1 ? one : many}`).join(', ')

export function Backup({ onRestored }: { onRestored: () => Promise<void> }) {
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<{ data: Row; counts: Counts } | null>(null)

  async function download() {
    setBusy(true); setError(''); setNote(''); setPicked(null)
    try {
      // If any table fails, nothing is saved: a partial backup is worse than none.
      const rows = await Promise.all(TABLES.map(([t, key]) =>
        allRows<Row>((a, b) => db.from(t).select('*').order(key).range(a, b))))
      const data = Object.fromEntries(TABLES.map(([t], i) => [t, rows[i]]))
      const names = new Map(data.exercises.map(e => [e.id, e.name]))
      data.gym_sets = data.gym_sets
        .map((s): Row => ({ exercise: names.get(s.exercise_id), ...s }))
        .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      const file = { app: 'Gym Tracker', version: 1, exported_at: new Date().toISOString(), ...data }
      const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = `gym-tracker-${today()}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setNote(`Backup created: ${list(Object.fromEntries(TABLES.map(([t]) => [t, data[t].length])) as Counts, false)}. Check your Downloads folder.`)
    } catch (e) {
      setError(/^No connection/.test(msg(e)) ? 'No connection. Try again when you are online.' : msg(e))
    }
    setBusy(false)
  }

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(''); setNote(''); setPicked(null)
    let data: Row | null = null
    try { data = JSON.parse(await file.text()) } catch { /* reported below */ }
    if (data?.app !== 'Gym Tracker' || data.version !== 1 || !TABLES.every(([t]) => Array.isArray(data[t])))
      return setError('That is not a Gym Tracker backup file.')
    setPicked({ data, counts: Object.fromEntries(TABLES.map(([t]) => [t, (data[t] as unknown[]).length])) as Counts })
  }

  async function restore() {
    if (!picked) return
    setBusy(true); setError('')
    const { data, error } = await db.rpc('restore_backup', { backup: picked.data })
    if (error) {
      setError(error.code === 'PGRST202' ? 'Restore is not set up yet. Run supabase/functions.sql in the Supabase SQL Editor first.'
        : /fetch|network/i.test(error.message) ? 'The connection dropped. Try again when you are online; nothing will be added twice.'
        : `The backup could not be restored, so nothing was added. (${error.message})`)
    } else {
      const added = list(data as Counts, false)
      setPicked(null)
      setNote(added ? `Restored: ${added}.` : 'Everything in that file is already in your account.')
      await onRestored().catch(e => setError(msg(e)))
    }
    setBusy(false)
  }

  return (
    <div className="card">
      <h2>Your data</h2>
      <p className="muted">Saves everything in your account to one file. Do this about once a month and keep the file private.</p>
      <ErrorNote text={error} />
      {note && <div className="note" role="status">{note}</div>}
      {picked ? <>
        <p>This backup from {new Date(String(picked.data.exported_at)).toLocaleDateString('en-GB', { dateStyle: 'medium' })} has {list(picked.counts, true)}.</p>
        <p>Anything missing from your account will be added. Nothing already there will change.</p>
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => void restore()}>{busy ? 'Restoring…' : 'Restore'}</button>
          <button disabled={busy} onClick={() => setPicked(null)}>Cancel</button>
        </div>
      </> : <div className="row">
        <button disabled={busy} onClick={() => void download()}>{busy ? 'Preparing…' : 'Download my data'}</button>
        <label className="button">Restore from backup<input className="sr" type="file" accept=".json,application/json" disabled={busy} onChange={e => void pick(e)} /></label>
      </div>}
    </div>
  )
}
