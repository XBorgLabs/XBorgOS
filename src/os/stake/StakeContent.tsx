import { useEffect, useRef, useState } from 'react'
import { assertPublicCopy } from '../../copyGuard'
import ScrollArea from '../ScrollArea'
import WalletButton from '../fanbase/WalletButton'
import { shortAddress, useAccount } from '../fanbase/account'
import { useLinkWallet } from '../fanbase/LinkWallet'
import { connectGuest, useGuest } from '../fanbase/guest'
import { readXbg } from '../fanbase/xbg'
import { fmt } from '../vault/holder'
import { PledgeError, loadEarn, sendPledge, useEarn, worth, type PledgeResult } from './earn'
import { History, How, Leaders, Out, type StakeTab } from './StakeTabs'
import './stake.css'

// Stake, in the site's own look: the live season, a pledge, and what makes the
// share bigger. The leaderboard, past seasons and the rules have a tab each.
// What only xborg.com can do opens there, in its own tab.

const QUICK = [10_000, 100_000, 1_000_000]
// As listed on xborg.com/earn.
const BOOSTS = [
  { key: 'streak', name: 'Season streak', note: 'Pledge every season', upTo: '5 to 20%' },
  { key: 'pledge_increase', name: 'Pledge more than last season', note: 'The bigger the step, the bigger the boost', upTo: '5 to 50%' },
  { key: 'governance', name: 'Vote', note: 'XBorg votes on Snapshot', upTo: '10 to 25%' },
  { key: 'prometheus', name: 'Prometheus NFT', note: 'For each one you hold', upTo: '20%' },
  { key: 'chestplate', name: 'Chestplate NFT', note: 'For each one you hold', upTo: '2.5%' },
  { key: 'in_app_store_boost', name: 'Community booster', note: 'From the community store', upTo: '20%' },
  { key: 'premium_boost', name: 'Community premium', note: 'While it is active', upTo: '5%' },
]
const SAID: Record<Exclude<PledgeResult['result'], 'done'>, string> = {
  closed: 'This season is not taking pledges right now. Nothing was pledged.',
  short: 'That is more XBG than this wallet has free. Nothing was pledged.',
  refused: 'The pledge was not accepted. Nothing was pledged. Try again later.',
  unsure: 'We lost contact before it was confirmed. It may have gone through, so check your pledge before trying again.',
  off: 'Pledging from here is not open yet. Nothing was pledged.',
}
for (const b of BOOSTS) [b.name, b.note, b.upTo].forEach(assertPublicCopy)
Object.values(SAID).forEach(assertPublicCopy)

const pct = (v: number) => `+${Math.round(v * 1000) / 10}%`
const xbg = (n: number) => (n > 0 && n < 1 ? 'under 1' : `about ${fmt(Math.round(n))}`)
const day = (s: number) => new Date(s * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
// Digits and one point, two decimals at most.
const clean = (v: string) => v.replace(/[^\d.]/g, '').replace(/^(\d{0,10})\d*(?:(\.\d{0,2}).*)?$/, '$1$2')
const shown = (v: string) => {
  const [a, b] = v.split('.')
  return `${a.replace(/\B(?=(\d{3})+$)/g, ',')}${b === undefined ? '' : `.${b}`}`
}

type Phase = 'form' | 'review' | 'signing' | 'sending' | 'done'

export default function StakeContent({ tab, onTab, onQuests }: { tab: StakeTab; onTab: (t: StakeTab) => void; onQuests: () => void }) {
  const { me } = useAccount()
  const guest = useGuest()
  const linked = (me?.wallets ?? []).map((w) => w.address).filter((a) => /^0x[0-9a-f]{40}$/i.test(a))
  const [picked, setPicked] = useState<string | null>(null)
  const all = linked.length ? linked : guest ? [guest.address] : []
  const address = all.find((a) => a === picked) ?? all[0] ?? null
  if (tab === 'leaders') return <Leaders address={address} />
  if (tab === 'history') return <History address={address} onPledge={() => onTab('pledge')} />
  if (tab === 'how') return <HowTab address={address} onQuests={onQuests} />
  return <Season key={address ?? ''} address={address} all={all} onPick={setPicked} onHow={() => onTab('how')} />
}
const HowTab = ({ address, onQuests }: { address: string | null; onQuests: () => void }) => <How mine={useEarn(address).data?.mine ?? null} onQuests={onQuests} />

function Season({ address, all, onPick, onHow }: { address: string | null; all: string[]; onPick: (a: string) => void; onHow: () => void }) {
  const { data, failed } = useEarn(address)
  // Signed in, a wallet goes on the account; signed out, it is only shown.
  const signedIn = Boolean(useAccount().me)
  const linking = useLinkWallet()
  const [held, setHeld] = useState<{ total: number; staked: number } | null | undefined>(undefined)
  const [typed, setTyped] = useState('100000')
  const [phase, setPhase] = useState<Phase>('form')
  const [said, setSaid] = useState<string | null>(null)
  const [connecting, setConnecting] = useState(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (!address) return
    let on = true
    readXbg(address).then(
      (x) => on && setHeld(x),
      () => on && setHeld(null),
    )
    return () => {
      on = false
    }
  }, [address])

  if (!data)
    return (
      <div className="st-wait" role="status">
        {failed ? (
          <>
            <p>The season did not load.</p>
            <span>
              <button type="button" className="vv-primary vv-primary-sm" onClick={() => void loadEarn(address)}>
                Try again
              </button>
              <Out>Open xborg.com/earn</Out>
            </span>
          </>
        ) : (
          <span className="os-spinner" aria-label="Loading the season" />
        )}
      </div>
    )

  const { season } = data
  const mine = data.mine
  const now = Date.now() / 1000
  const open = now >= season.opens && now < season.closes
  const days = Math.max(0, Math.ceil((season.closes - now) / 86_400))
  const gone = Math.min(1, Math.max(0, (now - season.opens) / Math.max(1, season.closes - season.opens)))
  const amount = Number(typed) || 0
  const multiplier = mine?.multiplier ?? 1
  const gain = worth(data, amount, multiplier)
  // Only what is known: a balance or a pledge that did not load allows nothing.
  const free = held && mine ? Math.max(0, held.total - mine.pledged) : null
  const over = free !== null && amount > free
  const ready = open && amount > 0 && free !== null && !over
  const busy = phase === 'signing' || phase === 'sending'

  async function sign() {
    if (!address || busy) return
    setSaid(null)
    setPhase('signing')
    try {
      const out = await sendPledge(address, String(amount), season.number, () => alive.current && setPhase('sending'))
      if (!alive.current) return
      if (out.result === 'done') setPhase('done')
      else {
        setSaid(SAID[out.result])
        setPhase('form')
      }
      void loadEarn(address)
    } catch (e) {
      if (!alive.current) return
      setSaid(e instanceof PledgeError ? e.message : (e as { code?: number })?.code === 4001 ? 'You closed the request. Nothing was pledged.' : 'The wallet did not answer. Nothing was pledged.')
      setPhase('review')
    }
  }

  return (
    <ScrollArea className="st" role="region" aria-label="Stake">
      <h2 className="vq-title">Season {season.number}</h2>
      <p className="vs-lead">{fmt(season.pool)} XBG, shared between everyone who pledges. Your XBG never leaves your wallet.</p>

      <div className="st-time">
        <span className="vq-bar" role="progressbar" aria-label="How far through the season" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(gone * 100)}>
          <span style={{ width: `${gone * 100}%` }} />
        </span>
        <p>
          <span>{open ? `${days} ${days === 1 ? 'day' : 'days'} left, ends ${day(season.closes)}` : now < season.opens ? `Opens ${day(season.opens)}` : 'Closed. The next one opens soon'}</span>
          <span>
            {(season.pledged / 1e6).toFixed(1)}M XBG pledged{season.wallets ? ` by ${fmt(season.wallets)} wallets` : ''}
          </span>
        </p>
      </div>

      <div className="vs-pair">
        <section className="vs-box st-pledge" aria-label="Pledge">
          {phase === 'form' ? (
            <>
              <div>
                <label className="st-amount">
                  <span>{mine?.pledged ? 'How much more to pledge' : 'How much to pledge'}</span>
                  <span className="st-field">
                    <input inputMode="decimal" autoComplete="off" aria-label="XBG to pledge" aria-invalid={over} value={shown(typed)} placeholder="Enter amount" onChange={(e) => {
                      setTyped(clean(e.target.value))
                      setSaid(null)
                    }} />
                    <span>XBG</span>
                  </span>
                </label>
                <div className="st-quick">
                  {address
                    ? [25, 50, 100].map((p) => (
                        <button key={p} type="button" className="vv-ghost" disabled={!free} onClick={() => setTyped(String(Math.floor(((free ?? 0) * p) / 100)))}>
                          {p === 100 ? 'All' : `${p}%`}
                        </button>
                      ))
                    : QUICK.map((q) => (
                        <button key={q} type="button" className="vv-ghost" onClick={() => setTyped(String(q))}>
                          {fmt(q)}
                        </button>
                      ))}
                </div>
              </div>
              <div className="st-go">
                {address ? (
                  <button
                    type="button"
                    className="vv-primary"
                    disabled={!ready}
                    onClick={() => {
                      setSaid(null)
                      setPhase('review')
                    }}
                  >
                    Review pledge
                  </button>
                ) : (
                  <WalletButton
                    label={signedIn ? 'Link wallet' : 'Connect wallet'}
                    className="is-wide"
                    busy={connecting || linking.busy}
                    onPick={(w) => {
                      setSaid(null)
                      if (signedIn) return void linking.link(w)
                      setConnecting(true)
                      connectGuest(w)
                        .catch((e: { code?: number }) => alive.current && setSaid(e?.code === 4001 ? 'You closed the request.' : 'The wallet did not answer. Try again.'))
                        .finally(() => alive.current && setConnecting(false))
                    }}
                    onNone={() => setSaid('No wallet found in this browser.')}
                  />
                )}
                <p className={`st-note${over || said || linking.said ? ' is-bad' : ''}`} role={said || linking.said || over ? 'alert' : undefined}>
                  {said ??
                    linking.said ??
                    (over
                      ? `You have ${fmt(Math.floor(free ?? 0))} XBG free to pledge.`
                      : !address
                        ? signedIn
                          ? 'One free signature. It cannot move your XBG.'
                          : 'Connecting only shows your address.'
                        : held === null
                          ? 'Your balance did not load. Close Stake and open it again.'
                          : free === null
                            ? 'Reading your balance'
                            : `${fmt(Math.floor(free))} XBG free to pledge${held?.staked ? ', staked XBG included' : ''}.`)}
                </p>
              </div>
            </>
          ) : phase === 'done' ? (
            <>
              <div>
                <p className="vs-boost">{fmt(amount)} XBG</p>
                <p className="st-text">Pledged for Season {season.number}. Keep your whole pledge in your wallet or staked until {day(season.closes)} to earn your share.</p>
              </div>
              <div className="st-go">
                <button type="button" className="vv-ghost" onClick={() => setPhase('form')}>
                  Done
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <p className="vs-boost">
                  {fmt(amount)} <span>XBG for Season {season.number}</span>
                </p>
                <p className="st-text">
                  {data.pledging ? 'Your wallet will ask you to sign a message. It is free, and it cannot move your XBG.' : `The last step is on xborg.com for now. Enter ${fmt(amount)} there and sign.`} Keep at least {fmt(Math.ceil((mine?.pledged ?? 0) + amount))} XBG in your wallet or staked until {day(season.closes)}.
                </p>
              </div>
              <div className="st-go">
                <span className="st-row">
                  {data.pledging ? (
                    <button type="button" className="vv-primary" disabled={busy} onClick={() => void sign()}>
                      {phase === 'signing' ? 'Check your wallet' : phase === 'sending' ? 'Pledging' : 'Sign pledge'}
                    </button>
                  ) : (
                    <Out className="vv-primary">Finish on xborg.com</Out>
                  )}
                  <button type="button" className="vv-ghost" disabled={busy} onClick={() => setPhase('form')}>
                    Back
                  </button>
                </span>
                {said ? (
                  <p className="st-note is-bad" role="alert">
                    {said}
                  </p>
                ) : null}
              </div>
            </>
          )}
        </section>

        <section className="vs-box" aria-label="What it brings">
          <dl className="vs-worth" aria-live="polite">
            <div>
              <dt>If you pledge today</dt>
              <dd>{xbg(gain.rest)} XBG</dd>
            </div>
            <div>
              <dt>Over a full season</dt>
              <dd>{xbg(gain.full)} XBG</dd>
            </div>
            <div>
              <dt>Your multiplier</dt>
              <dd>
                ×{multiplier.toFixed(2)}
                {multiplier > 1 && amount > 0 ? `, adds ${fmt(Math.round(gain.full - worth(data, amount, 1).full))} XBG` : ''}
              </dd>
            </div>
            {mine ? (
              <div>
                <dt>Already pledged</dt>
                <dd>{fmt(Math.round(mine.pledged))} XBG</dd>
              </div>
            ) : null}
          </dl>
          {mine ? (
            <div className="st-who">
              <span className={mine.eligible ? 'is-ok' : undefined}>{mine.eligible ? 'You can earn this season' : 'This wallet can’t earn yet'}</span>
              {mine.eligible ? null : (
                <button type="button" className="vv-ghost" onClick={onHow}>
                  See how
                </button>
              )}
            </div>
          ) : (
            <p className="st-text">Estimates. Your share gets smaller as more people pledge.</p>
          )}
          {all.length > 1 ? (
            <div className="st-wallets" role="radiogroup" aria-label="Wallet">
              {all.map((a) => (
                <button key={a} type="button" role="radio" aria-checked={a === address} className={a === address ? 'is-on' : undefined} disabled={busy} onClick={() => onPick(a)}>
                  {shortAddress(a)}
                </button>
              ))}
            </div>
          ) : null}
        </section>
      </div>

      <h3 className="vs-h">Get a bigger share</h3>
      <ul className="st-boosts">
        {BOOSTS.map((b) => {
          const got = mine?.boosts[b.key]
          return (
            <li key={b.key} className={got ? 'is-got' : undefined}>
              <span className="vs-todo-text">
                <span>{b.name}</span>
                <span>{b.note}</span>
              </span>
              <span className="st-boost-n">{got ? pct(got) : b.upTo}</span>
            </li>
          )
        })}
      </ul>
    </ScrollArea>
  )
}
