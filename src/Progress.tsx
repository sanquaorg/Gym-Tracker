import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { allRows, db, msg, must } from './supabase'
import { DAY_LABEL, type Body, type Exercise, type GymSet, type Run } from './types'
import { addDays, fmtDate, num, parseNum, plannedFor, today, weekStart } from './lib'
import { ErrorNote, Field } from './ui'
import { Chart, type Point } from './Chart'

const WEEKS = 12
type Data = { week: string; sets: GymSet[]; runs: Run[]; rest: string[]; body: Body[]; latest: Body | null }

export function Progress({ exercises }: { exercises: Exercise[] }) {
  const thisWeek = weekStart(today())
  const [week, setWeek] = useState(thisWeek)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [lift, setLift] = useState('')

  const fetchWeek = useCallback(async (): Promise<Data> => {
    const from = addDays(week, -7 * (WEEKS - 1)), to = addDays(week, 6)
    const [sets, runs, rest, body, latest] = await Promise.all([
      allRows<GymSet>((a, b) => db.from('gym_sets').select('*').gte('log_date', from).lte('log_date', to).order('id').range(a, b)),
      allRows<Run>((a, b) => db.from('runs').select('*').gte('log_date', from).lte('log_date', to).order('id').range(a, b)),
      must(db.from('rest_days').select('log_date').gte('log_date', from).lte('log_date', to)),
      must(db.from('body_metrics').select('*').gte('week_start', from).lte('week_start', week).order('week_start')),
      must(db.from('body_metrics').select('*').lt('week_start', week).order('week_start', { ascending: false }).limit(1)),
    ])
    return { week, sets, runs, rest: rest.map(r => r.log_date as string), body: body as Body[], latest: (latest as Body[])[0] ?? null }
  }, [week])

  useEffect(() => {
    let live = true
    setError('')
    fetchWeek().then(d => { if (live) setData(d) }, e => { if (live) setError(msg(e)) })
    return () => { live = false }
  }, [fetchWeek])

  const nav = (
    <div className="datebar">
      <button aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}>‹</button>
      <strong>{fmtDate(week)} to {fmtDate(addDays(week, 6))}</strong>
      <button aria-label="Next week" disabled={week >= thisWeek} onClick={() => setWeek(addDays(week, 7))}>›</button>
    </div>
  )
  if (!data || data.week !== week) return <section><h1>Weekly progress</h1>{nav}<ErrorNote text={error} />{!error && <p className="center muted">Loading…</p>}</section>

  const starts = Array.from({ length: WEEKS }, (_, i) => addDays(week, -7 * (WEEKS - 1 - i)))
  const working = data.sets.filter(s => s.set_type === 'working')
  const stats = (w: string) => {
    const mine = <T extends { log_date: string }>(rows: T[]) => rows.filter(r => weekStart(r.log_date) === w)
    const runs = mine(data.runs), ws = mine(working)
    return {
      gym: new Set(mine(data.sets).map(s => s.log_date)).size,
      km: runs.reduce((a, r) => a + r.distance_km, 0),
      runs: runs.length,
      sets: ws.length,
      volume: ws.reduce((a, s) => a + s.weight_kg * s.reps, 0),
    }
  }
  const weekly = starts.map(stats)
  const now = weekly[WEEKS - 1], prev = weekly[WEEKS - 2]
  const series = (f: (w: string, i: number) => number | null): Point[] => starts.map((w, i) => ({ label: fmtDate(w), value: f(w, i) }))

  const counts = new Map<string, number>()
  working.forEach(s => counts.set(s.exercise_id, (counts.get(s.exercise_id) ?? 0) + 1))
  const lifts = exercises.filter(e => counts.has(e.id))
  const liftId = counts.has(lift) ? lift : lifts.find(e => e.name === 'Barbell bench press')?.id ?? lifts[0]?.id ?? ''
  const liftSets = working.filter(s => s.exercise_id === liftId)
  const bodyweight = liftSets.every(s => s.weight_kg === 0)

  const tile = (label: string, a: number, b: number, suffix = '') => {
    const d = a - b
    return <div className="tile"><span className="muted">{label}</span><strong>{num(a)}{suffix}</strong>
      <small className="muted">{Math.abs(d) < 0.05 ? 'Same as' : `${d > 0 ? '+' : '−'}${num(Math.abs(d))} vs`} last week</small></div>
  }
  return (
    <section>
      <h1>Weekly progress</h1>
      {nav}
      <ErrorNote text={error} />
      <ol className="strip" aria-label="Days this week">
        {Array.from({ length: 7 }, (_, i) => addDays(week, i)).map(d => {
          const done = [data.sets.some(s => s.log_date === d) && 'Gym', data.runs.some(r => r.log_date === d) && 'Run'].filter(Boolean).join(' + ')
            || (data.rest.includes(d) ? 'Rest' : '')
          return <li key={d} className={done ? 'done' : ''} aria-current={d === today() ? 'date' : undefined}>
            <span>{fmtDate(d, { weekday: 'short' })}</span><b aria-hidden="true">{done ? '✓' : '·'}</b>
            <small>{done || (DAY_LABEL[plannedFor(d)] ?? plannedFor(d))}</small><span className="sr">{done ? 'logged' : 'planned, not logged'}</span></li>
        })}
      </ol>
      <div className="tiles">
        {tile('Gym days', now.gym, prev.gym)}
        {tile('Distance run', now.km, prev.km, ' km')}
        {tile('Working sets', now.sets, prev.sets)}
        {tile('Weight lifted', now.volume, prev.volume, ' kg')}
      </div>
      <BodyForm key={week} week={week} entry={data.body.find(b => b.week_start === week) ?? null} previous={data.latest}
        onSaved={async () => setData(await fetchWeek())} />
      <h2>Last {WEEKS} weeks</h2>
      <Chart title="Body weight" unit="kg" kind="line" empty="Save a weekly check-in to start this chart."
        points={series(w => data.body.find(b => b.week_start === w)?.weight_kg ?? null)} />
      {lifts.length > 0 && <Field label="Exercise to chart"><select value={liftId} onChange={e => setLift(e.target.value)}>
        {lifts.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>}
      <Chart title={lifts.length ? `${exercises.find(e => e.id === liftId)!.name}, best working set` : 'Best working set'} unit={liftId && bodyweight ? 'reps' : 'kg'} kind="line"
        empty="Log working sets to see your strength here."
        points={series(w => {
          const v = liftSets.filter(s => weekStart(s.log_date) === w).map(s => (bodyweight ? s.reps : s.weight_kg))
          return v.length ? Math.max(...v) : null
        })} />
      <Chart title="Distance run" unit="km" kind="column" empty="Log a run to start this chart." points={series((_, i) => weekly[i].km)} />
      <Chart title="Weight lifted" unit="kg" kind="column" empty="Log working sets to start this chart." points={series((_, i) => weekly[i].volume)} />
      <p className="muted">Weight lifted is weight × reps, added up over working sets.</p>
    </section>
  )
}

const FIELDS = [
  ['weight_kg', 'Weight (kg)', 20, 400], ['height_cm', 'Height (cm)', 80, 260], ['waist_cm', 'Waist (cm)', 30, 250],
  ['body_fat_pct', 'Body fat (%)', 1, 75], ['sleep_hours', 'Sleep a night (h)', 0, 24], ['protein_g', 'Protein a day (g)', 0, 600],
] as const

function BodyForm({ week, entry, previous, onSaved }: { week: string; entry: Body | null; previous: Body | null; onSaved: () => Promise<void> }) {
  const [vals, setVals] = useState<Record<string, string>>(() => ({
    ...Object.fromEntries(FIELDS.map(([k]) => [k, entry?.[k]?.toString() ?? ''])),
    // Height rarely changes, so carry it over.
    height_cm: (entry ? entry.height_cm : previous?.height_cm)?.toString() ?? '',
  }))
  const [notes, setNotes] = useState(entry?.notes ?? '')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    setError(''); setSaved(false)
    const row: Record<string, unknown> = { week_start: week, notes: notes.trim() }
    for (const [k, label, min, max] of FIELDS) {
      const s = vals[k].trim(), n = parseNum(s)
      if (s && (n === null || n < min || n > max)) return setError(`${label} should be a number from ${min} to ${max}.`)
      row[k] = n !== null && k === 'protein_g' ? Math.round(n) : n
    }
    if (!notes.trim() && FIELDS.every(([k]) => k === 'height_cm' || row[k] === null) && row.height_cm === null) return setError('Fill in at least one field.')
    try {
      await must(db.from('body_metrics').upsert(row, { onConflict: 'user_id,week_start' }))
      setSaved(true)
      await onSaved()
    } catch (err) { setError(msg(err)) }
  }
  const h = parseNum(vals.height_cm), w = parseNum(vals.weight_kg)
  return (
    <form className="card" onSubmit={save}>
      <h2>Weekly check-in</h2>
      <div className="grid2">{FIELDS.map(([k, label]) => (
        <Field key={k} label={label} hint={previous?.[k] != null && k !== 'height_cm' ? `Last: ${num(previous[k]!, 2)}` : undefined}>
          <input inputMode="decimal" value={vals[k]} onChange={e => { setSaved(false); setVals({ ...vals, [k]: e.target.value }) }} /></Field>
      ))}</div>
      <Field label="Notes"><textarea rows={2} maxLength={1000} value={notes} onChange={e => { setSaved(false); setNotes(e.target.value) }} /></Field>
      {h && w && h >= 80 ? <p className="muted">BMI {num(w / (h / 100) ** 2)}. It does not separate muscle from fat.</p> : null}
      <ErrorNote text={error} />
      <div className="row"><button className="primary">Save check-in</button>{saved && <span role="status">Saved</span>}</div>
    </form>
  )
}
