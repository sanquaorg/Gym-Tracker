import { useState, type FormEvent } from 'react'
import { db, msg, must } from './supabase'
import { DAYS, type Exercise } from './types'
import { ErrorNote, Field } from './ui'

const blank = { id: '', name: '', days: [] as string[], target: '' }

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
    const row = { name: form.name.trim(), days: form.days, target: form.target.trim() }
    if (!row.name) return setError('Enter a name.')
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

  const editor = form && (
    <form className="card" onSubmit={save}>
      <Field label="Exercise name"><input autoFocus maxLength={80} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
      <fieldset><legend>Training days</legend>
        <div className="row">{DAYS.map(d => (
          <label key={d} className="check"><input type="checkbox" checked={form.days.includes(d)}
            onChange={e => setForm({ ...form, days: e.target.checked ? [...form.days, d] : form.days.filter(x => x !== d) })} />{d}</label>
        ))}</div>
      </fieldset>
      <Field label="Target (optional)"><input maxLength={120} placeholder="3 x 8-10" value={form.target} onChange={e => setForm({ ...form, target: e.target.value })} /></Field>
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
            <div><strong>{x.name}</strong><small className="muted">{[x.days.join(', '), x.target].filter(Boolean).join(' · ')}</small></div>
            <button className="link" aria-label={`Edit ${x.name}`} onClick={() => { setError(''); setForm({ id: x.id, name: x.name, days: x.days, target: x.target }) }}>Edit</button>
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
