import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { db, msg, must } from './supabase'
import type { Exercise, Goal, Metric, Rule } from './types'
import { daysBetween, fmtDate, goalPct, num, parseNum, today } from './lib'
import { ErrorNote, Field } from './ui'

const UNIT: Record<Metric, string> = { weight: 'kg', reps: 'reps', run: 'km' }
type Best = { value: number; date: string } | null

/** The best logged result for a goal: heaviest or longest working set, or longest run. */
async function bestFor(g: Goal): Promise<Best> {
  if (g.metric === 'run') {
    const [r] = await must(db.from('runs').select('distance_km,log_date').order('distance_km', { ascending: false }).order('log_date').limit(1))
    return r ? { value: r.distance_km, date: r.log_date } : null
  }
  const col = g.metric === 'weight' ? 'weight_kg' : 'reps'
  const [s] = await must(db.from('gym_sets').select('weight_kg,reps,log_date').eq('exercise_id', g.exercise_id!).eq('set_type', 'working')
    .order(col, { ascending: false }).order('log_date').limit(1))
  return s ? { value: s[col], date: s.log_date } : null
}

const blankGoal = { id: '', name: '', metric: 'weight' as Metric, exercise_id: '', start: '', target: '', date: '' }
const blankRule = { id: '', kind: 'rule' as Rule['kind'], body: '' }

export function Goals({ exercises }: { exercises: Exercise[] }) {
  const [goals, setGoals] = useState<(Goal & { best: Best })[] | null>(null)
  const [rules, setRules] = useState<Rule[]>([])
  const [goalForm, setGoalForm] = useState<typeof blankGoal | null>(null)
  const [ruleForm, setRuleForm] = useState<typeof blankRule | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    const [g, r] = await Promise.all([
      must(db.from('goals').select('*').order('created_at').order('name')),
      must(db.from('rules').select('*').order('created_at')),
    ])
    setGoals(await Promise.all((g as Goal[]).map(async x => ({ ...x, best: await bestFor(x) }))))
    setRules(r as Rule[])
  }, [])
  useEffect(() => { load().catch(e => setError(msg(e))) }, [load])

  async function run(f: () => Promise<unknown>) {
    setError(''); setNote('')
    try { await f(); await load(); return true } catch (e) { setError(msg(e)); return false }
  }
  async function saveGoal(e: FormEvent) {
    e.preventDefault()
    const f = goalForm!, start = parseNum(f.start), target = parseNum(f.target)
    if (!f.name.trim()) return setError('Enter a goal name.')
    if (f.metric !== 'run' && !f.exercise_id) return setError('Choose an exercise.')
    if (start === null || target === null || target <= start) return setError('The target must be higher than the starting point.')
    const row = { name: f.name.trim(), metric: f.metric, exercise_id: f.metric === 'run' ? null : f.exercise_id, start_value: start, target_value: target, target_date: f.date || null }
    if (await run(() => must(f.id ? db.from('goals').update(row).eq('id', f.id) : db.from('goals').insert(row)))) setGoalForm(null)
  }
  async function saveRule(e: FormEvent) {
    e.preventDefault()
    const f = ruleForm!, row = { kind: f.kind, body: f.body.trim() }
    if (!row.body) return setError('Enter the text.')
    if (await run(() => must(f.id ? db.from('rules').update(row).eq('id', f.id) : db.from('rules').insert(row)))) setRuleForm(null)
  }
  async function importPlan(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    let added = ''
    const ok = await run(async () => {
      let plan
      try { plan = JSON.parse(await file.text()) } catch { throw new Error('That file is not a valid plan file.') }
      if (plan?.app === 'Gym Tracker') throw new Error('That is a backup file. Restore it from the bottom of the Progress tab.')
      if (!Array.isArray(plan?.goals) || !Array.isArray(plan?.rules)) throw new Error('That file is not a valid plan file.')
      // Skip anything already here, so importing twice adds nothing.
      const newGoals = plan.goals.filter((g: { name: string }) => !goals!.some(x => x.name === g.name)).map((g: Record<string, string | number>) => {
        const ex = exercises.find(x => !x.archived && x.name.toLowerCase() === String(g.exercise).toLowerCase())
        if (g.metric !== 'run' && !ex) throw new Error(`Add the exercise "${g.exercise}" first, then import again.`)
        return { name: g.name, metric: g.metric, exercise_id: g.metric === 'run' ? null : ex!.id, start_value: g.start, target_value: g.target, target_date: g.date ?? null }
      })
      const newRules = plan.rules.filter((r: { text: string }) => !rules.some(x => x.body === r.text)).map((r: { kind: string; text: string }) => ({ kind: r.kind, body: r.text }))
      if (newGoals.length) await must(db.from('goals').insert(newGoals))
      if (newRules.length) await must(db.from('rules').insert(newRules))
      added = `Added ${newGoals.length} goals and ${newRules.length} rules.`
    })
    if (ok) setNote(added)
  }

  const goalEditor = goalForm && (
    <form className="card" onSubmit={saveGoal}>
      <Field label="Goal name"><input autoFocus maxLength={80} value={goalForm.name} onChange={e => setGoalForm({ ...goalForm, name: e.target.value })} /></Field>
      <Field label="Measured by"><select value={goalForm.metric} onChange={e => setGoalForm({ ...goalForm, metric: e.target.value as Metric })}>
        <option value="weight">Heaviest weight for 1 rep (kg)</option><option value="reps">Most reps in a working set</option><option value="run">Longest run (km)</option></select></Field>
      {goalForm.metric !== 'run' && <Field label="Exercise"><select value={goalForm.exercise_id} onChange={e => setGoalForm({ ...goalForm, exercise_id: e.target.value })}>
        <option value="" disabled>Choose an exercise</option>
        {exercises.filter(x => !x.archived || x.id === goalForm.exercise_id).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
      <div className="grid2">
        <Field label={`Starting point (${UNIT[goalForm.metric]})`}><input inputMode="decimal" value={goalForm.start} onChange={e => setGoalForm({ ...goalForm, start: e.target.value })} /></Field>
        <Field label={`Target (${UNIT[goalForm.metric]})`}><input inputMode="decimal" value={goalForm.target} onChange={e => setGoalForm({ ...goalForm, target: e.target.value })} /></Field>
      </div>
      <Field label="Target date (optional)"><input type="date" value={goalForm.date} onChange={e => setGoalForm({ ...goalForm, date: e.target.value })} /></Field>
      <div className="row"><button className="primary">Save goal</button><button type="button" onClick={() => setGoalForm(null)}>Cancel</button></div>
    </form>
  )
  const ruleEditor = ruleForm && (
    <form className="card" onSubmit={saveRule}>
      <Field label="Type"><select value={ruleForm.kind} onChange={e => setRuleForm({ ...ruleForm, kind: e.target.value as Rule['kind'] })}><option value="rule">Rule</option><option value="caution">Caution</option></select></Field>
      <Field label="Text"><textarea autoFocus rows={3} maxLength={500} value={ruleForm.body} onChange={e => setRuleForm({ ...ruleForm, body: e.target.value })} /></Field>
      <div className="row"><button className="primary">Save</button><button type="button" onClick={() => setRuleForm(null)}>Cancel</button></div>
    </form>
  )
  const ruleList = (kind: Rule['kind']) => (
    <ul className={`list card ${kind}`}>{rules.filter(r => r.kind === kind).map(r => ruleForm?.id === r.id ? <li key={r.id}>{ruleEditor}</li> : (
      <li key={r.id}><div>{r.body}</div>
        <button className="link" aria-label={`Edit: ${r.body}`} onClick={() => setRuleForm({ id: r.id, kind: r.kind, body: r.body })}>Edit</button>
        <button className="link danger" aria-label={`Delete: ${r.body}`} onClick={() => { if (confirm('Delete this?')) void run(() => must(db.from('rules').delete().eq('id', r.id))) }}>Delete</button></li>
    ))}</ul>
  )

  if (!goals) return <section><h1>Goals</h1><ErrorNote text={error} />{!error && <p className="center muted">Loading…</p>}</section>
  return (
    <section>
      <h1>Goals</h1>
      <ErrorNote text={error} />
      {note && <div className="note" role="status">{note}</div>}
      {goals.length === 0 && <p className="muted">No goals yet. Add one, or import a plan file.</p>}
      {goals.map(g => {
        if (goalForm?.id === g.id) return <div key={g.id}>{goalEditor}</div>
        const current = Math.max(g.start_value, g.best?.value ?? 0), pct = goalPct(g.start_value, g.target_value, current), u = UNIT[g.metric]
        const left = g.target_date ? daysBetween(today(), g.target_date) : null
        return (
          <article className="card goal" key={g.id}>
            <div className="head"><h2>{g.name}</h2><strong>{pct === 100 ? '✓ Reached' : `${pct}%`}</strong></div>
            <div className="meter" role="progressbar" aria-label={g.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><span style={{ width: `${pct}%` }} /></div>
            <div className="ends muted"><span>Start {num(g.start_value, 2)}</span><span>Target {num(g.target_value, 2)} {u}{g.metric === 'weight' && ' × 1 rep'}</span></div>
            <p>Best so far: <strong>{num(current, 2)} {u}</strong>{g.best && g.best.value >= g.start_value ? ` on ${fmtDate(g.best.date)}` : ' (starting point)'}
              {pct < 100 && `, ${num(g.target_value - current, 2)} ${u} to go`}</p>
            <div className="row"><small className="muted">{left === null ? '' : left >= 0 ? `${left} days left, by ${fmtDate(g.target_date!, { day: 'numeric', month: 'short', year: 'numeric' })}` : `Target date passed ${-left} days ago`}</small>
              <button className="link" aria-label={`Edit goal ${g.name}`} onClick={() => setGoalForm({ id: g.id, name: g.name, metric: g.metric, exercise_id: g.exercise_id ?? '', start: String(g.start_value), target: String(g.target_value), date: g.target_date ?? '' })}>Edit</button>
              <button className="link danger" aria-label={`Delete goal ${g.name}`} onClick={() => { if (confirm(`Delete the goal "${g.name}"? Your logs are kept.`)) void run(() => must(db.from('goals').delete().eq('id', g.id))) }}>Delete</button></div>
          </article>
        )
      })}
      {goalForm && !goalForm.id ? goalEditor : <div className="row">
        <button className="primary" onClick={() => setGoalForm(blankGoal)}>Add goal</button>
        <label className="button">Import plan file<input className="sr" type="file" accept=".json,application/json" onChange={e => void importPlan(e)} /></label></div>}
      <p className="muted">Goals update from the working sets and runs you log. Weight goals need one rep, so a set of any length counts. Warm-up sets don't count.</p>
      <h1>Cautions</h1>
      {ruleList('caution')}
      <h1>Rules</h1>
      {ruleList('rule')}
      {ruleForm && !ruleForm.id ? ruleEditor : <button onClick={() => setRuleForm(blankRule)}>Add rule or caution</button>}
    </section>
  )
}
