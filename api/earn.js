// The live XBG season, served by Vercel at /api/earn for the Stake window.
//   GET            the season, and what the pool looks like so far
//   GET ?address=  the same, with that wallet's pledge, boosts and standing
//   GET ?part=board            everyone pledging this season
//   GET ?part=past(&address=)  the last six seasons, and what a wallet earned
//   POST           passes a signed pledge on to the earn service
//
// A pledge is a message signed in the visitor's own wallet. Nothing is
// approved, spent or moved, and no key ever comes near this file.
//
// POST is OFF unless PLEDGE_LIVE is 1: turn it on once whoever runs the earn
// service has agreed to take pledges from here. Until then the window sends
// people to xborg.com/earn for the last step.

const EARN = (process.env.EARN_API_URL ?? 'https://www.xborg.com').replace(/\/$/, '')
const live = () => process.env.PLEDGE_LIVE === '1'
const ADDRESS = /^0x[0-9a-f]{40}$/
const AMOUNT = /^(?!0+(\.0+)?$)\d{1,10}(\.\d{1,2})?$/

const say = (body, status = 200, cache = 'no-store') => Response.json(body, { status, headers: { 'Cache-Control': cache } })

// What is the same for everyone is kept a minute: the earn service can take
// seconds to answer. Anything about one wallet is always asked fresh.
const kept = new Map()
function ask(path) {
  if (path.includes('address=')) return fetchEarn(path)
  const had = kept.get(path)
  if (had && Date.now() - had.at < 60_000) return had.answer
  const answer = fetchEarn(path)
  kept.set(path, { at: Date.now(), answer })
  answer.catch(() => kept.delete(path))
  return answer
}
async function fetchEarn(path) {
  const res = await fetch(`${EARN}${path}`, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`earn ${res.status}`)
  return res.json()
}
const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : 0)

// The exact words the earn service checks the signature against.
export const pledgeMessage = ({ address, amount, season, issuedAt }) =>
  `XBorg Pledge XBG\n\nWallet: ${address}\nAmount: ${amount} XBG\nSeason: ${season}\nIssued At: ${issuedAt}\nVersion: 1\n\nSigning is free and does not move your tokens. It confirms the amount you are committing to keep in your wallet.`

const SHARED = 'public, max-age=0, s-maxage=60, stale-while-revalidate=600'

async function board(index) {
  const { leaderboard } = await ask(`/api/pledge?endpoint=leaderboard&index=${index}`)
  if (!Array.isArray(leaderboard)) throw new Error('no board')
  return { season: index, rows: leaderboard.map((r) => ({ rank: r.rank, address: String(r.address).toLowerCase(), pledged: num(r.totalPledged), multiplier: num(r.finalMultiplier) })) }
}

async function past(index, address) {
  const seasons = Array.from({ length: Math.min(6, index) }, (_, i) => index - 1 - i)
  // Two questions at a time: six at once and some time out.
  const mines = {}
  if (address)
    await Promise.all(
      [0, 1].map(async (lane) => {
        for (const n of seasons.filter((_, i) => i % 2 === lane)) {
          const path = `/api/pledge?endpoint=user&address=${address}&seasonIndex=${n}`
          mines[n] = await ask(path).catch(() => ask(path)).catch(() => null)
        }
      }),
    )
  const rows = await Promise.all(
    seasons.map(async (n) => {
      const { season: s } = await ask(`/api/pledge?endpoint=seasons&index=${n}`)
      // One season that does not answer is said to be missing, not empty.
      const mine = mines[n] ?? null
      const earned = mine && num(mine.seasonTotalRewards) > 0 ? (num(mine.userTotalRewards) / mine.seasonTotalRewards) * num(mine.seasonAvailableRewards) : 0
      return { number: n, pool: num(s.rewards), opens: num(s.open_time), closes: num(s.close_time), pledged: num(s.totalPledged), paid: s.reward_status === 'processed', mine: mine && { pledged: num(mine.pledgeAmount), earned } }
    }),
  )
  return rows
}

export async function GET(request) {
  const q = new URL(request.url, 'http://localhost').searchParams
  const address = q.get('address')?.toLowerCase() ?? null
  const part = q.get('part')
  if (address && !ADDRESS.test(address)) return say({ error: 'not a wallet' }, 400)
  try {
    const { totalSeasons } = await ask('/api/pledge?endpoint=seasons')
    if (!Number.isInteger(totalSeasons) || totalSeasons < 1) throw new Error('no season')
    const index = totalSeasons - 1
    if (part === 'board') return say(await board(index), 200, SHARED)
    if (part === 'past') return say(await past(index, address), 200, address ? 'no-store' : SHARED)
    const [{ season }, field, all, mine, fit] = await Promise.all([
      ask(`/api/pledge?endpoint=seasons&index=${index}`),
      ask(`/api/pledge?endpoint=estimate&seasonIndex=${index}`),
      ask(`/api/pledge?endpoint=leaderboard&index=${index}`).catch(() => null),
      address ? ask(`/api/pledge?endpoint=estimate&address=${address}&seasonIndex=${index}`) : null,
      address ? ask(`/api/pledge?endpoint=user&address=${address}&seasonIndex=${index}`) : null,
    ])
    if (!season || !num(season.close_time) || !num(season.rewards)) throw new Error('no season')
    const boosts = {}
    for (const [key, b] of Object.entries(fit?.bonuses?.details ?? {})) if (num(b?.value) > 0) boosts[key] = b.value
    return say(
      {
        season: { number: index, pool: season.rewards, opens: num(season.open_time), closes: season.close_time, pledged: num(season.totalPledged), wallets: all ? num(all.totalParticipants) : null },
        field: { points: num(field.seasonAccruedPoints), daily: num(field.seasonDailyPoints), left: num(field.remainingSnapshots) },
        mine: address ? { address, pledged: num(fit.pledgeAmount), multiplier: num(mine.multiplier) || 1, eligible: mine.eligible === true, estimate: num(mine.estimateXbg), boosts } : null,
        pledging: live(),
      },
      200,
      address ? 'no-store' : SHARED,
    )
  } catch {
    return say({ error: 'unavailable' }, 502)
  }
}

export async function POST(request) {
  if (!live()) return say({ result: 'off' }, 503)
  if (Number(request.headers.get('content-length') ?? 0) > 4000) return say({ result: 'refused' }, 400)
  const body = await request.json().catch(() => null)
  const { address, amount, season, issuedAt, signature } = body ?? {}
  const fresh = Math.abs(Date.now() - Date.parse(issuedAt)) < 10 * 60_000
  if (typeof address !== 'string' || !ADDRESS.test(address) || typeof amount !== 'string' || !AMOUNT.test(amount) || !Number.isInteger(season) || !fresh || typeof signature !== 'string' || !/^0x[0-9a-f]+$/i.test(signature))
    return say({ result: 'refused' }, 400)
  let res
  let out = null
  try {
    res = await fetch(`${EARN}/api/pledge?endpoint=subscribe`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // The message is written again here, so only a pledge can be passed on.
      body: JSON.stringify({ address, amount, network: 'arbitrum', index: season, signature, message: pledgeMessage({ address, amount, season, issuedAt }) }),
      signal: AbortSignal.timeout(20_000),
    })
    out = await res.json().catch(() => null)
  } catch {
    // Sent, but no answer: it may have counted. Never say it failed.
    return say({ result: 'unsure' })
  }
  if (res.ok) return say(out?.success === true ? { result: 'done', pledged: num(Number(out.totalPledged)) || null } : { result: 'unsure' })
  if (res.status >= 500) return say({ result: 'unsure' })
  return say({ result: res.status === 403 ? 'closed' : /exceed balance/i.test(String(out?.details ?? out?.error ?? '')) ? 'short' : 'refused' })
}
