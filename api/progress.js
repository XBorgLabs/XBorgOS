// The signed-in person's desktop progress, served by Vercel at /api/progress.
//   GET  their progress, or { progress: null }
//   PUT  their page's copy; it is joined with the saved one, never replaces it
//
// The Chomp Run score is what the page says it was. It unlocks card looks and
// nothing of value; a prize would need the server to replay the run.

import { clean, join } from './_progress.js'
import { answer, handle } from './_who.js'

const read = (row) => (row ? { ...clean(row.state), best: row.best } : null)

export function GET(request) {
  return handle(request, async (sql, userId) => {
    const rows = await sql`select state, chomp_best as best from public.progress where user_id = ${userId}`
    return answer({ progress: read(rows[0]) })
  })
}

export function PUT(request) {
  return handle(request, async (sql, userId) => {
    const text = await request.text()
    if (text.length > 150_000) return answer({ error: 'too much' }, 413)
    let body
    try {
      body = JSON.parse(text)
    } catch {
      return answer({ error: 'not progress' }, 400)
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return answer({ error: 'not progress' }, 400)
    const rows = await sql`select state, chomp_best as best from public.progress where user_id = ${userId}`
    const { best, ...state } = join(read(rows[0]), body, Date.now())
    const saved = await sql`insert into public.progress (user_id, chomp_best, state) values (${userId}, ${best}, ${JSON.stringify(state)}::jsonb)
      on conflict (user_id) do update set chomp_best = greatest(public.progress.chomp_best, excluded.chomp_best), state = excluded.state, updated_at = now()
      returning state, chomp_best as best`
    return answer({ progress: read(saved[0]) })
  })
}
