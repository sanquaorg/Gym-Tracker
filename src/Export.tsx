import { useState } from 'react'
import { allRows, db, msg } from './supabase'
import { today } from './lib'
import { ErrorNote } from './ui'

/** Each table with a unique column to page by. */
const TABLES = [
  ['exercises', 'id'], ['gym_sets', 'id'], ['runs', 'id'], ['rest_days', 'log_date'],
  ['body_metrics', 'week_start'], ['goals', 'id'], ['rules', 'id'],
] as const
type Row = Record<string, unknown>

export function Export() {
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  async function download() {
    setBusy(true); setError(''); setNote('')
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
      setNote(`Backup created with ${data.gym_sets.length} sets, ${data.runs.length} runs and ${data.body_metrics.length} check-ins. Check your Downloads folder.`)
    } catch (e) {
      setError(/^No connection/.test(msg(e)) ? 'No connection. Try again when you are online.' : msg(e))
    }
    setBusy(false)
  }

  return (
    <div className="card">
      <h2>Your data</h2>
      <p className="muted">Saves everything in your account to one file. Do this about once a month and keep the file private.</p>
      <ErrorNote text={error} />
      {note && <div className="note" role="status">{note}</div>}
      <button disabled={busy} onClick={() => void download()}>{busy ? 'Preparing…' : 'Download my data'}</button>
    </div>
  )
}
