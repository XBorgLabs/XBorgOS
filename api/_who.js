// Shared by api/card.js and api/progress.js: which FanBase user is calling,
// and the database with only their row in reach.

import { neon } from '@neondatabase/serverless'

const FANBASE = process.env.FANBASE_API ?? 'https://api.gamerbase.gg'
const TENANT = process.env.FANBASE_TENANT ?? 'community.xborg.com'

export const answer = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

// Which FanBase user this session belongs to. null: FanBase refused it.
async function whoIs(request) {
  const auth = request.headers.get('authorization') ?? ''
  if (!/^Bearer [\w.~+/=-]{1,4096}$/.test(auth)) return null
  const res = await fetch(`${FANBASE}/v1/user/profile`, { headers: { authorization: auth, 'xb-tenant': TENANT }, signal: AbortSignal.timeout(8000) })
  if (res.status === 401 || res.status === 403) return null
  if (!res.ok) throw new Error(`FanBase answered ${res.status}`)
  const me = await res.json()
  const id = me?.userId ?? me?.profile?.userId
  if (typeof id !== 'string' || !id || id.length > 128) throw new Error('FanBase gave no user id')
  return id
}

export async function handle(request, work) {
  try {
    if (!process.env.CARDS_DATABASE_URL) return answer({ error: 'unavailable' }, 503)
    const userId = await whoIs(request)
    if (!userId) return answer({ error: 'signed out' }, 401)
    return await work(neon(process.env.CARDS_DATABASE_URL), userId)
  } catch (e) {
    console.error('site api', e instanceof Error ? e.message : e)
    return answer({ error: 'unavailable' }, 502)
  }
}
