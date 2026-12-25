// The signed-in person's holder card, served by Vercel at /api/card.
//   GET  their card, or { card: null }
//   PUT  { handle, finish, background, effect } saves it
//
// FanBase stays the only login. The caller's FanBase session comes in the
// Authorization header, FanBase says whose it is, and only that person's row
// is touched: the body can never name someone else. The member number and the
// date made are set by the database once and never change.
//
// Needs CARDS_DATABASE_URL: the xborg_site login, which can read and save
// cards and nothing else.

import { answer, handle } from './_who.js'

export const FINISHES = ['graphite', 'steel', 'violet', 'funded', 'gold', 'season20', 'signal', 'obsidian']
export const BACKGROUNDS = ['mist', 'chrome', 'warp', 'neural', 'swirl', 'eclipse', 'plume', 'aurora', 'rays', 'horizon', 'grass']
export const EFFECTS = ['still', 'glitch', 'hologram', 'crt']

// The look, or null when anything in it is not one of ours.
// TODO before launch: also check the holder has earned the finish. Everything
// is unlocked on the site for now, so this can't tell yet.
export function readLook(body) {
  if (!body || typeof body !== 'object') return null
  const { handle, finish, background, effect } = body
  if (typeof handle !== 'string' || !/^[a-z0-9_.]{1,18}$/.test(handle)) return null
  if (!FINISHES.includes(finish) || !BACKGROUNDS.includes(background) || !EFFECTS.includes(effect)) return null
  return { handle, finish, background, effect }
}

export function GET(request) {
  return handle(request, async (sql, userId) => {
    const rows = await sql`select handle, finish, background, effect, member_no as "memberNo", to_char(made_on, 'YYYY-MM-DD') as "madeOn" from public.cards where user_id = ${userId}`
    return answer({ card: rows[0] ?? null })
  })
}

export function PUT(request) {
  return handle(request, async (sql, userId) => {
    if (Number(request.headers.get('content-length') ?? 0) > 2000) return answer({ error: 'not a card' }, 400)
    const look = readLook(await request.json().catch(() => null))
    if (!look) return answer({ error: 'not a card' }, 400)
    // Update first: an insert that turns into an update would still use up a
    // member number.
    let rows = await sql`update public.cards set handle = ${look.handle}, finish = ${look.finish}, background = ${look.background}, effect = ${look.effect}, updated_at = now()
      where user_id = ${userId}
      returning handle, finish, background, effect, member_no as "memberNo", to_char(made_on, 'YYYY-MM-DD') as "madeOn"`
    if (!rows.length)
      rows = await sql`insert into public.cards (user_id, handle, finish, background, effect) values (${userId}, ${look.handle}, ${look.finish}, ${look.background}, ${look.effect})
        on conflict (user_id) do update set handle = excluded.handle, finish = excluded.finish, background = excluded.background, effect = excluded.effect, updated_at = now()
        returning handle, finish, background, effect, member_no as "memberNo", to_char(made_on, 'YYYY-MM-DD') as "madeOn"`
    return answer({ card: rows[0] })
  })
}
