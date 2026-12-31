import { useState, type FormEvent } from 'react'
import { db, msg, must } from './supabase'
import { DAYS, DAY_LABEL, type Exercise } from './types'
import { planText, warmupReps } from './lib'
import { ErrorNote, Field } from './ui'

type DayForm = { order?: number; warmup: string; sets: string; reps: string; note: string }
const blankDay: DayForm = { warmup: '', sets: '', reps: '', note: '' }
const blank = { id: '', name: '', days: [] as string[], plan: {} as Record<string, DayForm> }
const toForm = (x: Exercise): typeof blank => ({
  id: x.id, name: x.name, days: x.days,
  plan: Object.fromEntries(Object.entries(x.plan ?? {}).map(([d, p]) => [d, { ...p, sets: p.sets ? String(p.sets) : '' }])),
})
/** "Upper 1: working 3 × 6-10" for each day, or the older single target. */
const summary = (x: Exercise) => x.days.map(d => {
  const text = x.plan?.[d] && planText(x.plan[d])
  return text ? `${DAY_LABEL[d]}: ${text}` : DAY_LABEL[d]
}).concat(Object.keys(x.plan ?? {}).length || !x.target ? [] : x.target).join(' · ')

export function Exercises({ exercises, reload, onClose }: { exercises: Exercise[]; reload: () => Promise<void>; onClose: () => void }) {
  const [form, setForm] = useState<typeof blank | null>(null)
  const [error, setError] = useState('')
  const active = exercises.filter(e => !e.archived)
  const archived = exercises.filter(e => e.archived)

  async function run(f: () => Promise<unknown>) {
    setError('')
    try { await f(); await reload(); return true } catch (e) { setError(msg(e)); return false }
  }
  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    const name = form.name.trim()
    if (!name) return setError('Enter a name.')
    const plan: NonNullable<Exercise['plan']> = {}
    for (const d of form.days) {
      const p = form.plan[d] ?? blankDay, sets = p.sets.trim() || '0'
      if (!/^\d{1,2}$/.test(sets) || Number(sets) > 20) return setError(`${DAY_LABEL[d]}: working sets must be a whole number up to 20.`)
      if (Number(sets) && !p.reps.trim()) return setError(`${DAY_LABEL[d]}: enter the working reps.`)
      plan[d] = { ...p, warmup: warmupReps(p.warmup).join(', '), sets: Number(sets), reps: p.reps.trim(), note: p.note.trim() }
    }
    const row = { name, days: form.days, plan }
    if (await run(() => must(form.id ? db.from('exercises').update(row).eq('id', form.id) : db.from('exercises').insert(row)))) setForm(null)
  }
  async function remove(x: Exercise) {
    if (!confirm(`Delete "${x.name}"? If you have logged it, your history is kept and you can restore it later.`)) return
    await run(async () => {
      const { error } = await db.from('exercises').delete().eq('id', x.id)
      // 23503: sets or a goal still point at it, so hide it instead.
      if (error?.code === '23503') await must(db.from('exercises').update({ archived: true }).eq('id', x.id))
      else if (error) throw new Error(error.message)
    })
  }

  const setDay = (d: string, change: Partial<DayForm>) =>
    setForm(f => f && { ...f, plan: { ...f.plan, [d]: { ...(f.plan[d] ?? blankDay), ...change } } })

  const editor = form && (
    <form className="card" onSubmit={save}>
      <Field label="Exercise name"><input autoFocus maxLength={80} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
      <fieldset><legend>Training days</legend>
        <div className="row">{DAYS.map(d => (
          <label key={d} className="check"><input type="checkbox" checked={form.days.includes(d)}
            onChange={e => setForm({ ...form, days: DAYS.filter(x => (x === d ? e.target.checked : form.days.includes(x))) })} />{DAY_LABEL[d]}</label>
        ))}</div>
      </fieldset>
      {form.days.map(d => {
        const p = form.plan[d] ?? blankDay
        return (
          <fieldset key={d} className="dayplan"><legend>{DAY_LABEL[d]}</legend>
            <Field label="Warm-up reps" hint="One number per set, like 10, 5. Leave empty for none.">
              <input maxLength={60} value={p.warmup} onChange={e => setDay(d, { warmup: e.target.value })} /></Field>
            <div className="grid2">
              <Field label="Working sets"><input inputMode="numeric" maxLength={2} value={p.sets} onChange={e => setDay(d, { sets: e.target.value })} /></Field>
              <Field label="Working reps"><input maxLength={20} placeholder="8-10" value={p.reps} onChange={e => setDay(d, { reps: e.target.value })} /></Field>
            </div>
            <Field label="Note"><input maxLength={200} value={p.note} onChange={e => setDay(d, { note: e.target.value })} /></Field>
          </fieldset>
        )
      })}
      <div className="row"><button className="primary">Save exercise</button><button type="button" onClick={() => setForm(null)}>Cancel</button></div>
    </form>
  )

  return (
    <section>
      <div className="head"><h1>Exercises</h1><button onClick={onClose}>Back to log</button></div>
      <ErrorNote text={error} />
      {form && !form.id ? editor : <button className="primary" onClick={() => { setError(''); setForm(blank) }}>Add exercise</button>}
      <ul className="list">
        {active.map(x => form?.id === x.id ? <li key={x.id}>{editor}</li> : (
          <li key={x.id}>
            <div><strong>{x.name}</strong><small className="muted">{summary(x)}</small></div>
            <button className="link" aria-label={`Edit ${x.name}`} onClick={() => { setError(''); setForm(toForm(x)) }}>Edit</button>
            <button className="link danger" aria-label={`Delete ${x.name}`} onClick={() => void remove(x)}>Delete</button>
          </li>
        ))}
      </ul>
      {archived.length > 0 && <><h2>Deleted, history kept</h2><ul className="list">{archived.map(x => (
        <li key={x.id}><div>{x.name}</div>
          <button className="link" onClick={() => void run(() => must(db.from('exercises').update({ archived: false }).eq('id', x.id)))}>Restore</button></li>
      ))}</ul></>}
    </section>
  )
}
