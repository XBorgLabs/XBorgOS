import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { assertPublicCopy } from '../../copyGuard'
import { useLit, usePlated } from '../apex/lit'
import { Flame } from '../apex/Ignition'
import { PlateMark } from '../apex/Plates'
import { STAKE_PAGE } from '../data'
import ScrollArea from '../ScrollArea'
import { shortAddress } from '../fanbase/account'
import { readPositions } from '../fanbase/xbg'
import { fmt } from '../vault/holder'
import { readBoard, readPast, type Earn } from './earn'

// The rest of Stake: who is pledging, what past seasons paid, and how it works.

export type StakeTab = 'pledge' | 'leaders' | 'history' | 'how'
export const STAKE_TABS: { id: StakeTab; label: string }[] = [
  { id: 'pledge', label: 'Pledge' },
  { id: 'leaders', label: 'Leaderboard' },
  { id: 'history', label: 'History' },
  { id: 'how', label: 'How it works' },
]

const STEPS = [
  ['Hold XBG', 'It stays in your own wallet the whole time.'],
  ['Pledge it', 'Choose how much you promise to keep there. Staked XBG counts too.'],
  ['Be eligible', 'Any one of the four below is enough.'],
  ['Get your share', 'Paid in XBG when the season ends.'],
]
const WAYS = [
  { id: 'community', name: 'Be on the community leaderboard', note: 'Finish any community quest' },
  { id: 'propr', name: 'Buy a Propr challenge', note: 'Any size counts' },
  { id: 'pro', name: 'Have FanBase Pro', note: 'While it is active' },
  { id: 'prometheus', name: 'Hold a Prometheus NFT', note: 'In the wallet you pledge from' },
]
STEPS.flat().forEach(assertPublicCopy)
for (const w of WAYS) [w.name, w.note].forEach(assertPublicCopy)

const day = (s: number, year = false) => new Date(s * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) })

// A page elsewhere, always in its own tab.
export const Out = ({ href = STAKE_PAGE, className = 'vv-ghost', children }: { href?: string; className?: string; children: ReactNode }) => (
  <a className={`${className} st-out`} href={href} target="_blank" rel="noreferrer">
    {children}
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
    <span className="os-sr">opens in a new tab</span>
  </a>
)

// Reads something once per key, and can be asked again.
function useRead<T>(key: string, read: () => Promise<T>) {
  const [got, setGot] = useState<{ key: string; data?: T; failed?: boolean }>({ key })
  const [n, setN] = useState(0)
  useEffect(() => {
    let on = true
    setGot({ key })
    read().then(
      (data) => on && setGot({ key, data }),
      () => on && setGot({ key, failed: true }),
    )
    return () => {
      on = false
    }
  }, [key, n])
  const again = useCallback(() => setN((x) => x + 1), [])
  return { data: got.key === key ? got.data : undefined, failed: got.key === key && Boolean(got.failed), again }
}

const Waiting = ({ failed, what, again }: { failed: boolean; what: string; again: () => void }) => (
  <div className="st-hold" role="status">
    {failed ? (
      <>
        <p>{what} did not load.</p>
        <button type="button" className="vv-ghost" onClick={again}>
          Try again
        </button>
      </>
    ) : (
      <span className="os-spinner" aria-label="Loading" />
    )}
  </div>
)

export function Leaders({ address }: { address: string | null }) {
  const { data, failed, again } = useRead('board', readBoard)
  const [show, setShow] = useState(20)
  const apex = useLit()
  const plated = usePlated()
  const me = address?.toLowerCase()
  const mine = data?.rows.find((r) => r.address === me)
  const row = (r: { rank: number; address: string; pledged: number; multiplier: number }) => (
    <tr key={r.address} className={r.address === me ? 'is-me' : undefined}>
      <td>{r.rank}</td>
      <td>
        {r.address === me ? 'You' : shortAddress(r.address)}
        {r.address === me && apex ? <Flame /> : null}
        {r.address === me && plated ? <PlateMark /> : null}
      </td>
      <td>{fmt(Math.round(r.pledged))}</td>
      <td>×{r.multiplier.toFixed(2)}</td>
    </tr>
  )
  return (
    <ScrollArea className="st" role="region" aria-label="Leaderboard">
      <h2 className="vq-title">Leaderboard</h2>
      <p className="vs-lead">{data ? `${fmt(data.rows.length)} wallets in Season ${data.season}. A bigger multiplier can beat a bigger pledge.` : 'Who is pledging this season.'}</p>
      {!data ? (
        <Waiting failed={failed} what="The leaderboard" again={again} />
      ) : (
        <>
          <table className="st-table">
            <thead>
              <tr>
                <th scope="col">Rank</th>
                <th scope="col">Wallet</th>
                <th scope="col">XBG pledged</th>
                <th scope="col">Multiplier</th>
              </tr>
            </thead>
            <tbody>
              {mine && mine.rank > show ? row(mine) : null}
              {data.rows.slice(0, show).map(row)}
            </tbody>
          </table>
          {show < data.rows.length ? (
            <button type="button" className="vv-ghost st-more" onClick={() => setShow((n) => n + 20)}>
              Show more
            </button>
          ) : null}
        </>
      )}
    </ScrollArea>
  )
}

export function History({ address, onPledge }: { address: string | null; onPledge: () => void }) {
  const past = useRead(address ?? '', () => readPast(address))
  const staked = useRead(`staked ${address ?? ''}`, async () => (address ? readPositions(address) : []))
  const now = Date.now() / 1000
  return (
    <ScrollArea className="st" role="region" aria-label="History">
      <h2 className="vq-title">Past seasons</h2>
      <p className="vs-lead">{address ? 'What you pledged, and what it paid.' : 'Connect a wallet to see what you pledged and earned.'}</p>
      {!past.data ? (
        <Waiting failed={past.failed} what="Past seasons" again={past.again} />
      ) : (
        <table className="st-table">
          <thead>
            <tr>
              <th scope="col">Season</th>
              <th scope="col">Dates</th>
              <th scope="col">{address ? 'You pledged' : 'Pledged by all'}</th>
              <th scope="col">{address ? 'You earned' : 'Shared out'}</th>
            </tr>
          </thead>
          <tbody>
            {past.data.map((s) => (
              <tr key={s.number}>
                <td>{s.number}</td>
                <td>
                  {day(s.opens)} to {day(s.closes)}
                </td>
                <td>{address ? (s.mine ? (s.mine.pledged ? fmt(Math.round(s.mine.pledged)) : 'None') : 'Not loaded') : fmt(Math.round(s.pledged))}</td>
                <td>{address ? (s.mine ? (s.mine.pledged ? `${fmt(Math.round(s.mine.earned))} XBG${s.paid ? '' : ', on its way'}` : 'None') : 'Not loaded') : `${fmt(s.pool)} XBG`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {address ? (
        <>
          <h3 className="vs-h">Staked XBG</h3>
          {!staked.data ? (
            <Waiting failed={staked.failed} what="Your staked XBG" again={staked.again} />
          ) : staked.data.length ? (
            <>
              <ul className="st-boosts st-staked">
                {staked.data.map((p) => (
                  <li key={p.id}>
                    <span className="vs-todo-text">
                      <span>{fmt(p.amount)} XBG</span>
                      <span>Since {day(p.since, true)}</span>
                    </span>
                    <span className="st-boost-n">{p.until > now ? `Locked until ${day(p.until, true)}` : 'Ready to withdraw'}</span>
                  </li>
                ))}
              </ul>
              {staked.data.some((p) => p.until <= now) ? <Out className="vv-ghost st-more">Withdraw on xborg.com</Out> : null}
            </>
          ) : (
            <p className="st-text">Nothing staked in this wallet.</p>
          )}
        </>
      ) : (
        <button type="button" className="vv-ghost st-more" onClick={onPledge}>
          Connect on the Pledge tab
        </button>
      )}
    </ScrollArea>
  )
}

export function How({ mine, onQuests }: { mine: Earn['mine']; onQuests: () => void }) {
  return (
    <ScrollArea className="st" role="region" aria-label="How it works">
      <h2 className="vq-title">How it works</h2>
      <ol className="st-how">
        {STEPS.map(([name, note], i) => (
          <li key={name}>
            <span className="st-how-n">{i + 1}</span>
            <span className="vs-todo-text">
              <span>{name}</span>
              <span>{note}</span>
            </span>
          </li>
        ))}
      </ol>
      <h3 className="vs-h">Ways to be eligible</h3>
      <ul className="vs-todo">
        {WAYS.map((w) => (
          <li key={w.id}>
            <span className="vs-todo-text">
              <span>{w.name}</span>
              <span>{w.note}</span>
            </span>
            {w.id === 'community' ? (
              <button type="button" className="vv-ghost" onClick={onQuests}>
                See quests
              </button>
            ) : w.id === 'prometheus' ? (
              <Out href="https://opensea.io/collection/xborg-prometheus">See them</Out>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="vs-box st-check">
        <p className="st-text">{mine?.eligible ? 'Your wallet can earn this season. Nothing else to do.' : 'Done one already? Prove it once with the email you used, on xborg.com.'}</p>
        {mine?.eligible ? null : <Out>Prove it</Out>}
      </div>
    </ScrollArea>
  )
}
