import { useState, type FormEvent } from 'react'
import { db } from './supabase'
import { ErrorNote, Field } from './ui'

type Mode = 'login' | 'signup' | 'forgot'
const TITLES = { login: 'Log in', signup: 'Create account', forgot: 'Reset password' }

export function Auth() {
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const go = (m: Mode) => { setMode(m); setError(''); setNote('') }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setNote('')
    const redirect = location.origin + import.meta.env.BASE_URL
    if (mode === 'login') {
      const { error } = await db.auth.signInWithPassword({ email, password })
      if (error) setError(error.message)
    } else if (mode === 'signup') {
      const { data, error } = await db.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })
      if (error) setError(error.message)
      else if (!data.session) setNote('Check your email for a confirmation link, then log in. If you already have an account, log in instead.')
    } else {
      const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: redirect })
      if (error) setError(error.message)
      else setNote('If that email has an account, a reset link is on its way.')
    }
    setBusy(false)
  }

  return (
    <main className="auth">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="56" height="56" />
      <h1>{TITLES[mode]}</h1>
      <p className="muted">Gym Tracker keeps your training log private to your account.</p>
      <form onSubmit={submit}>
        <Field label="Email"><input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
        {mode !== 'forgot' && (
          <Field label="Password" hint={mode === 'signup' ? 'At least 8 characters' : undefined}>
            <input type="password" required minLength={mode === 'signup' ? 8 : undefined}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} />
          </Field>
        )}
        <ErrorNote text={error} />
        {note && <div className="note" role="status">{note}</div>}
        <button className="primary" disabled={busy}>{mode === 'forgot' ? 'Send reset link' : TITLES[mode]}</button>
      </form>
      <div className="row">
        {mode !== 'login' && <button className="link" onClick={() => go('login')}>Log in</button>}
        {mode !== 'signup' && <button className="link" onClick={() => go('signup')}>Create account</button>}
        {mode === 'login' && <button className="link" onClick={() => go('forgot')}>Forgot password?</button>}
      </div>
    </main>
  )
}

export function NewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    const { error } = await db.auth.updateUser({ password })
    if (error) setError(error.message)
    else onDone()
  }
  return (
    <main className="auth"><h1>Choose a new password</h1>
      <form onSubmit={submit}>
        <Field label="New password" hint="At least 8 characters">
          <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        <ErrorNote text={error} />
        <button className="primary">Save password</button>
      </form>
    </main>
  )
}
