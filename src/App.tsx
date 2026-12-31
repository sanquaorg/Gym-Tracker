import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configured, db, msg, must } from './supabase'
import type { Exercise } from './types'
import { Auth, NewPassword } from './Auth'
import { Log } from './Log'
import { Progress } from './Progress'
import { Goals } from './Goals'
import { Backup } from './Backup'

const TABS = [['log', 'Log'], ['progress', 'Progress'], ['goals', 'Goals & rules']] as const
type Tab = (typeof TABS)[number][0]
const tabFromHash = (): Tab => TABS.find(([id]) => location.hash === `#${id}`)?.[0] ?? 'log'

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovering, setRecovering] = useState(false)

  useEffect(() => {
    if (!configured) return
    const { data } = db.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (!configured) return (
    <main className="auth"><h1>Setup needed</h1>
      <p>Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_KEY</code>, then rebuild. The README has the steps.</p></main>
  )
  if (session === undefined) return <p className="center muted">Loading…</p>
  if (!session) return <Auth />
  if (recovering) return <NewPassword onDone={() => setRecovering(false)} />
  // Keyed by user so no state survives a change of account.
  return <Main key={session.user.id} email={session.user.email ?? ''} />
}

function Main({ email }: { email: string }) {
  const [tab, setTab] = useState<Tab>(tabFromHash)
  const [exercises, setExercises] = useState<Exercise[] | null>(null)
  const [error, setError] = useState('')
  const [restores, setRestores] = useState(0)

  const reload = useCallback(async () => {
    setExercises(await must(db.from('exercises').select('*').order('sort').order('name')) as Exercise[])
  }, [])
  const start = useCallback(async () => {
    setError('')
    try {
      await must(db.rpc('ensure_starter_data'))
      await reload()
    } catch (e) { setError(msg(e)) }
  }, [reload])

  useEffect(() => { void start() }, [start])
  useEffect(() => {
    const f = () => setTab(tabFromHash())
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])

  return (
    <>
      <header className="top">
        <strong>Gym Tracker</strong>
        <span className="muted email">{email}</span>
        <button className="link" onClick={() => void db.auth.signOut({ scope: 'local' })}>Sign out</button>
      </header>
      <main>
        {error && <div className="error" role="alert">{error} <button className="link" onClick={() => void start()}>Try again</button></div>}
        {!exercises ? !error && <p className="center muted">Loading…</p>
          : tab === 'log' ? <Log exercises={exercises} reload={reload} />
          : tab === 'progress' ? <>
              <Progress key={restores} exercises={exercises} />
              <Backup onRestored={async () => { await reload(); setRestores(n => n + 1) }} />
            </>
          : <Goals exercises={exercises} />}
      </main>
      <nav className="tabs" aria-label="Main">
        {TABS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={tab === id ? 'page' : undefined}>{label}</a>)}
      </nav>
    </>
  )
}
