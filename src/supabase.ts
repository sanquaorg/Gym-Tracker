import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined
export const configured = Boolean(url && key)
export const db = createClient(url || 'http://localhost', key || 'missing')

type Result<T> = { data: T; error: { message: string; code?: string } | null }

/** Awaits a query and throws a readable error if it failed. */
export async function must<T>(q: PromiseLike<Result<T>>): Promise<NonNullable<T>> {
  const { data, error } = await q
  if (error) {
    if (/fetch|network/i.test(error.message)) throw new Error('No connection. Nothing was saved; try again when you are online.')
    if (error.code === '23505') throw new Error('That already exists.')
    if (error.code === 'PGRST204') throw new Error('The database needs an update. Run supabase/functions.sql in the Supabase SQL Editor.')
    throw new Error(error.message)
  }
  return data as NonNullable<T>
}

/** Reads every row; the API returns at most 1000 per request. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<Result<T[] | null>>): Promise<T[]> {
  const out: T[] = []
  for (;;) {
    const rows = await must(page(out.length, out.length + 999))
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}
export const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
