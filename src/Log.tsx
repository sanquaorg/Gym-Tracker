import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { db, msg, must } from './supabase'
import { DAYS, type Exercise, type GymSet, type Run, type RunType, type SetType } from './types'
import { addDays, avgFromSplits, fmtDate, fmtPace, num, parseNum, parsePace, plannedFor, today } from './lib'
import { ErrorNote, Field, Segments } from './ui'
import { Exercises } from './Exercises'

type Kind = 'gym' | 'run' | 'rest'
type DayData = { date: string; sets: GymSet[]; runs: Run[]; rest: boolean }
export const RUN_LABEL: Record<RunType, string> = { easy: 'Easy run', interval: 'Interval run', long: 'Long run' }
const kindFor = (date: string): Kind => { const p = plannedFor(date); return p === 'Run' ? 'run' : p === 'Rest' ? 'rest' : 'gym' }

export function Log({ exercises, reload }: { exercises: Exercise[]; reload: () => Promise<void> }) {
  const [managing, setManaging] = useState(false)
  const [date, setDate] = useState(today)
  const [kind, setKind] = useState<Kind>(() => kindFor(today()))
  const [day, setDay] = useState<DayData | null>(null)
  const [error, setError] = useState('')
  const wanted = useRef(date)
  wanted.current = date

  const load = useCallback(async () => {
    try {
      const [sets, runs, rest] = await Promise.all([
        must(db.from('gym_sets').select('*').eq('log_date', date).order('created_at')),
        must(db.from('runs').select('*').eq('log_date', date).order('created_at')),
        must(db.from('rest_days').select('log_date').eq('log_date', date)),
      ])
      // Ignore a slow answer for a day the user has already left.
      if (wanted.current === date) setDay({ date, sets, runs, rest: rest.length > 0 } as DayData)
    } catch (e) { setError(msg(e)) }
  }, [date])
  useEffect(() => { void load() }, [load])

  function pick(d: string) {
    if (!d || d > today()) return
    setError(''); setDay(null); setDate(d); setKind(kindFor(d))
  }
  async function act(f: () => Promise<unknown>) {
    setError('')
    try { await f(); await load() } catch (e) { setError(msg(e)) }
  }

  if (managing) return <Exercises exercises={exercises} reload={reload} onClose={() => setManaging(false)} />
  const current = day?.date === date ? day : null
  const trained = Boolean(current && (current.sets.length || current.runs.length))
  return (
    <section>
      <div className="head"><h1>{date === today() ? 'Today' : fmtDate(date, { weekday: 'long' })}</h1><button onClick={() => setManaging(true)}>Edit exercises</button></div>
      <div className="datebar">
        <button aria-label="Previous day" onClick={() => pick(addDays(date, -1))}>‹</button>
        <input type="date" aria-label="Date" max={today()} value={date} onChange={e => pick(e.target.value)} />
        <button aria-label="Next day" disabled={date >= today()} onClick={() => pick(addDays(date, 1))}>›</button>
      </div>
      <p className="muted">Planned: {plannedFor(date)}</p>
      <Segments label="Activity" value={kind} onChange={setKind} options={[['gym', 'Gym'], ['run', 'Run'], ['rest', 'Rest']]} />
      <ErrorNote text={error} />
      {!current ? !error && <p className="center muted">Loading…</p>
        : kind === 'gym' ? <Gym key={date} date={date} exercises={exercises} sets={current.sets} load={load} act={act} />
        : kind === 'run' ? <Runs key={date} date={date} runs={current.runs} load={load} act={act} />
        : <div className="card">
            {current.rest ? <><p><strong>Logged as a rest day.</strong></p>
              <button onClick={() => void act(() => must(db.from('rest_days').delete().eq('log_date', date)))}>Remove rest day</button></>
              : trained ? <p>You already logged training on this day.</p>
              : <button className="primary" onClick={() => void act(() => must(db.from('rest_days').upsert({ log_date: date }, { onConflict: 'user_id,log_date' })))}>Log as rest</button>}
          </div>}
    </section>
  )
}

type Act = (f: () => Promise<unknown>) => Promise<void>
/** Training on a day replaces a rest entry for it. */
const clearRest = (date: string) => must(db.from('rest_days').delete().eq('log_date', date))

function Gym({ date, exercises, sets, load, act }: { date: string; exercises: Exercise[]; sets: GymSet[]; load: () => Promise<void>; act: Act }) {
  const planned = plannedFor(date)
  const [filter, setFilter] = useState<string>((DAYS as readonly string[]).includes(planned) ? planned : 'All')
  const [exId, setExId] = useState('')
  const [type, setType] = useState<SetType>('working')
  const [setNo, setSetNo] = useState('1')
  const [weight, setWeight] = useState('')
  const [reps, setReps] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [last, setLast] = useState<GymSet[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const shown = exercises.filter(e => e.id === exId || (!e.archived && (filter === 'All' || e.days.includes(filter))))
  const ex = exercises.find(e => e.id === exId)
  const nextNo = (id: string, t: SetType, list = sets) =>
    String(Math.max(0, ...list.filter(s => s.exercise_id === id && s.set_type === t).map(s => s.set_number)) + 1)

  useEffect(() => {
    let live = true
    setLast([])
    if (exId) void (async () => {
      // Sets from the most recent earlier session of this exercise.
      const { data } = await db.from('gym_sets').select('*').eq('exercise_id', exId).lt('log_date', date)
        .order('log_date', { ascending: false }).order('set_number').limit(30)
      if (live && data?.length) setLast((data as GymSet[]).filter(s => s.log_date === data[0].log_date && s.set_type === 'working'))
    })()
    return () => { live = false }
  }, [exId, date])

  function choose(id: string) { setExId(id); setSetNo(nextNo(id, type)); setWeight(''); setReps(''); setEditing(null); setError('') }
  function chooseType(t: SetType) { setType(t); if (!editing) setSetNo(nextNo(exId, t)) }
  function edit(s: GymSet) {
    setEditing(s.id); setExId(s.exercise_id); setType(s.set_type); setSetNo(String(s.set_number))
    setWeight(String(s.weight_kg)); setReps(String(s.reps)); setError('')
    document.getElementById('set-form')?.scrollIntoView({ block: 'nearest' })
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    const w = parseNum(weight), r = parseNum(reps), n = parseNum(setNo)
    if (!exId) return setError('Choose an exercise.')
    if (!n || !Number.isInteger(n) || n > 50) return setError('Set number must be a whole number from 1 to 50.')
    if (w === null || w > 1000) return setError('Enter the weight in kg. Use 0 for bodyweight.')
    if (!r || !Number.isInteger(r) || r > 1000) return setError('Enter reps as a whole number.')
    setBusy(true); setError('')
    const row = { log_date: date, exercise_id: exId, set_type: type, set_number: n, weight_kg: w, reps: r }
    try {
      if (editing) await must(db.from('gym_sets').update(row).eq('id', editing))
      else await must(db.from('gym_sets').insert(row))
      const saved = [...sets.filter(s => s.id !== editing), { ...row, id: '' }]
      setEditing(null); setReps(''); setSetNo(nextNo(exId, type, saved))
      await clearRest(date)
      await load()
    } catch (err) { setError(msg(err)) }
    setBusy(false)
  }

  const groups = [...new Set(sets.map(s => s.exercise_id))]
  return (
    <>
      <form id="set-form" className="card" onSubmit={save}>
        <Field label="Show exercises from">
          <select value={filter} onChange={e => setFilter(e.target.value)}>{['All', ...DAYS].map(d => <option key={d}>{d}</option>)}</select>
        </Field>
        <Field label="Exercise" hint={ex?.target ? `Target: ${ex.target}` : undefined}>
          <select value={exId} onChange={e => choose(e.target.value)}>
            <option value="" disabled>Choose an exercise</option>
            {shown.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </Field>
        {last.length > 0 && <p className="note">Last time, {fmtDate(last[0].log_date)}: {last.map(s => `${num(s.weight_kg, 2)} kg × ${s.reps}`).join(', ')}</p>}
        <Segments label="Set type" value={type} onChange={chooseType} options={[['warmup', 'Warm-up'], ['working', 'Working']]} />
        <div className="grid3">
          <Field label="Set"><input inputMode="numeric" value={setNo} onChange={e => setSetNo(e.target.value)} /></Field>
          <Field label="Weight (kg)"><input inputMode="decimal" placeholder="0" value={weight} onChange={e => setWeight(e.target.value)} /></Field>
          <Field label="Reps"><input inputMode="numeric" value={reps} onChange={e => setReps(e.target.value)} /></Field>
        </div>
        <ErrorNote text={error} />
        <div className="row"><button className="primary" disabled={busy}>{editing ? 'Save changes' : 'Log set'}</button>
          {editing && <button type="button" onClick={() => choose(exId)}>Cancel</button>}</div>
      </form>
      {groups.length === 0 ? <p className="center muted">No sets logged for this day.</p> : groups.map(id => (
        <div key={id} className="card">
          <h2>{exercises.find(e => e.id === id)?.name ?? 'Exercise'}</h2>
          <ul className="list">{sets.filter(s => s.exercise_id === id)
            .sort((a, b) => a.set_type.localeCompare(b.set_type) || a.set_number - b.set_number).map(s => {
              const name = `${s.set_type === 'warmup' ? 'Warm-up' : 'Working'} ${s.set_number}`
              return (
                <li key={s.id}><div><strong>{num(s.weight_kg, 2)} kg × {s.reps}</strong><small className="muted">{name}</small></div>
                  <button className="link" aria-label={`Edit ${name}`} onClick={() => edit(s)}>Edit</button>
                  <button className="link danger" aria-label={`Delete ${name}`} onClick={() => {
                    if (!confirm('Delete this set?')) return
                    if (editing === s.id) choose(exId)
                    void act(() => must(db.from('gym_sets').delete().eq('id', s.id)))
                  }}>Delete</button></li>)
            })}</ul>
        </div>
      ))}
    </>
  )
}

function Runs({ date, runs, load, act }: { date: string; runs: Run[]; load: () => Promise<void>; act: Act }) {
  const [type, setType] = useState<RunType>('easy')
  const [km, setKm] = useState('')
  const [pace, setPace] = useState('')
  const [splits, setSplits] = useState<string[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const dist = parseNum(km)
  const rows = dist && dist <= 100 ? Math.ceil(dist) : 0
  const cells = Array.from({ length: rows }, (_, i) => splits[i] ?? '')
  const parsed = cells.map(parsePace)
  const auto = dist && rows && parsed.every(p => p !== null) ? avgFromSplits(parsed as number[], dist) : null

  function reset() { setEditing(null); setKm(''); setPace(''); setSplits([]); setError('') }
  function edit(r: Run) {
    setEditing(r.id); setType(r.run_type); setKm(String(r.distance_km)); setPace(fmtPace(r.avg_pace_sec)); setSplits(r.splits.map(fmtPace)); setError('')
    scrollTo({ top: 0 })
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!dist || dist > 500) return setError('Enter the distance in km.')
    const filled = cells.some(c => c.trim())
    if (filled && auto === null) return setError('Fill in a pace for every km, like 5:30, or clear them all.')
    const avg = pace.trim() ? parsePace(pace) : auto
    if (avg === null) return setError('Enter the average pace as minutes and seconds, like 5:30.')
    setBusy(true); setError('')
    const row = { log_date: date, run_type: type, distance_km: dist, avg_pace_sec: avg, splits: filled ? parsed : [] }
    try {
      await must(editing ? db.from('runs').update(row).eq('id', editing) : db.from('runs').insert(row))
      reset()
      await clearRest(date)
      await load()
    } catch (err) { setError(msg(err)) }
    setBusy(false)
  }

  return (
    <>
      <form className="card" onSubmit={save}>
        <Segments label="Run type" value={type} onChange={setType} options={[['easy', 'Easy'], ['interval', 'Interval'], ['long', 'Long']]} />
        <div className="grid2">
          <Field label="Total km"><input inputMode="decimal" value={km} onChange={e => setKm(e.target.value)} /></Field>
          <Field label="Average pace (min/km)"><input inputMode="decimal" placeholder={auto ? fmtPace(auto) : '5:30'} value={pace} onChange={e => setPace(e.target.value)} /></Field>
        </div>
        {rows > 0 && (
          <details open={cells.some(Boolean) || undefined}>
            <summary>Pace per km (optional)</summary>
            <p className="muted">Type 530 for 5:30. Fill in every km and the average is worked out for you.</p>
            <div className="grid3">{cells.map((c, i) => (
              <Field key={i} label={i === rows - 1 && dist! % 1 ? `Last ${num(dist! % 1, 2)} km` : `Km ${i + 1}`}>
                <input inputMode="decimal" value={c} onChange={e => setSplits(cells.map((x, j) => (j === i ? e.target.value : x)))} />
              </Field>
            ))}</div>
          </details>
        )}
        <ErrorNote text={error} />
        <div className="row"><button className="primary" disabled={busy}>{editing ? 'Save changes' : 'Log run'}</button>
          {editing && <button type="button" onClick={reset}>Cancel</button>}</div>
      </form>
      {runs.length === 0 ? <p className="center muted">No runs logged for this day.</p> : (
        <ul className="list card">{runs.map(r => (
          <li key={r.id}><div><strong>{RUN_LABEL[r.run_type]}, {num(r.distance_km, 2)} km</strong>
            <small className="muted">{fmtPace(r.avg_pace_sec)} per km{r.splits.length > 0 && ` · Splits ${r.splits.map(fmtPace).join(', ')}`}</small></div>
            <button className="link" onClick={() => edit(r)}>Edit</button>
            <button className="link danger" onClick={() => {
              if (!confirm('Delete this run?')) return
              if (editing === r.id) reset()
              void act(() => must(db.from('runs').delete().eq('id', r.id)))
            }}>Delete</button></li>
        ))}</ul>
      )}
    </>
  )
}
