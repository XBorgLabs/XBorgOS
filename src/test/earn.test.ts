import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error plain JavaScript, served by Vercel
import { GET, POST, pledgeMessage as served } from '../../api/earn.js'
import { pledgeMessage, worth, type Earn } from '../os/stake/earn'

const address = `0x${'a1'.repeat(20)}`
const good = () => ({ address, amount: '100000', season: 22, issuedAt: new Date().toISOString(), signature: '0xabcd' })
const post = (body: unknown) => POST(new Request('http://localhost/api/earn', { method: 'POST', body: JSON.stringify(body) })) as Promise<Response>
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('pledging', () => {
  it('signs the same words the server passes on', () => {
    const p = { address, amount: '100000', season: 22, issuedAt: '2026-12-29T00:00:00.000Z' }
    expect(pledgeMessage(p)).toBe(served(p))
  })
  it('sends nothing until it is turned on', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    expect((await (await post(good())).json()).result).toBe('off')
    expect(f).not.toHaveBeenCalled()
  })
  it('refuses anything that is not a fresh, whole pledge', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    vi.stubEnv('PLEDGE_LIVE', '1')
    for (const bad of [{ amount: '0' }, { amount: '0.00' }, { amount: '1e9' }, { amount: '-5' }, { address: 'me' }, { season: '22' }, { issuedAt: '2020-01-01T00:00:00Z' }, { signature: 'yes' }])
      expect((await post({ ...good(), ...bad })).status).toBe(400)
    expect(f).not.toHaveBeenCalled()
  })
  it('never calls a lost answer a failure', async () => {
    vi.stubEnv('PLEDGE_LIVE', '1')
    const says = async (r: () => Promise<Response>) => {
      vi.stubGlobal('fetch', vi.fn(r))
      return (await (await post(good())).json()).result
    }
    expect(await says(() => Promise.reject(new Error('gone')))).toBe('unsure')
    expect(await says(async () => new Response('oops', { status: 502 }))).toBe('unsure')
    expect(await says(async () => Response.json({ success: true, totalPledged: 5 }))).toBe('done')
    expect(await says(async () => Response.json({ details: 'Amount would exceed balance' }, { status: 400 }))).toBe('short')
    expect(await says(async () => Response.json({}, { status: 403 }))).toBe('closed')
  })
  it('turns away an address that is not one', async () => {
    expect((await GET(new Request('http://localhost/api/earn?address=0x1%26endpoint=x'))).status).toBe(400)
  })
})

it('counts only the days left when you pledge late', () => {
  const e = { season: { pool: 1_000_000 }, field: { points: 5_424_185_885, daily: 259_172_120, left: 8 } } as Earn
  const w = worth(e, 100_000, 1)
  expect(Math.round(w.full)).toBe(386)
  expect(Math.round(w.rest)).toBe(107)
})
