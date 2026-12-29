import { useState } from 'react'
import ScrollArea from '../ScrollArea'
import WalletButton from '../fanbase/WalletButton'
import { shortAddress, useAccount } from '../fanbase/account'
import { useLinkWallet } from '../fanbase/LinkWallet'
import { useEarn, worth } from '../stake/earn'
import { fmt, standing, useHolderState } from './holder'
import { IconCheck } from './Notch'
import { LIVE_SEASON, PERKS, boostAt, nextPerk } from './perks'
import { useQuestBoard } from './quests'

// The monthly XBG season, and what your level does for it: the boost you have,
// what it is worth on a pledge, and what is left to do to get a share. Pledging
// itself happens in the Stake window. The boost is a draft; the rest is live.

const PLEDGES = [10_000, 100_000, 1_000_000]
const BOOSTS = PERKS.filter((p) => p.boost)

// `linking`: sent here to link a wallet, so the wallet is asked straight away.
// `onSignIn` is only for someone signed out.
export default function SeasonContent({ linking, onStake, onSignIn, onQuests }: { linking?: boolean; onStake: () => void; onSignIn: () => void; onQuests: () => void }) {
  const { level } = useQuestBoard().level
  const { me } = useAccount()
  const st = standing(useHolderState())
  const [pledge, setPledge] = useState(100_000)
  const boost = boostAt(level)
  const next = BOOSTS.find((p) => level < p.level)
  // Someone with no boost yet sees what the next one would add.
  const shown = boost || next!.boost!
  const { busy, said, setSaid, link, guest } = useLinkWallet()
  const address = me?.wallets.find((w) => /^0x[0-9a-f]{40}$/i.test(w.address))?.address ?? guest?.address ?? null
  const { data, failed } = useEarn(address)
  const wait = failed ? 'Not available' : 'Loading'
  const season = data?.season ?? LIVE_SEASON
  const mine = data?.mine
  // Each part on its own line, adding up to the total: multipliers add
  // together on the earn programme, and a level is drafted to work the same.
  const full = (multiplier: number) => (data ? Math.round(worth(data, pledge, multiplier).full) : 0)
  const alone = full(1)
  const boosted = full(mine?.multiplier ?? 1)
  const total = full((mine?.multiplier ?? 1) + shown / 100)
  const steps = [
    { done: Boolean(me?.wallets.length) || st.holder, name: 'Link a wallet', note: said ?? 'One signature. Your XBG stays with you', act: 'Link', go: onSignIn },
    { done: data?.mine ? data.mine.eligible : Boolean(me && me.shards > 0), name: 'Finish a community quest', note: 'Being on the community leaderboard makes you eligible', act: 'See quests', go: onQuests },
    { done: Boolean(data?.mine?.pledged), name: 'Pledge your XBG', note: 'It stays in your wallet the whole time', act: 'Open Stake', go: onStake },
  ]

  return (
    <ScrollArea className="vs" role="region" aria-label={`Season ${season.number}`}>
      <h2 className="vq-title">Season {season.number}</h2>
      <p className="vs-lead">
        Every month {fmt(season.pool)} XBG is shared between everyone who pledges. Your level makes your share bigger.
      </p>

      <div className="vs-pair">
        <section className="vs-box" aria-label="Your boost">
          <p className="vs-boost">
            {boost ? `+${boost}%` : 'No boost yet'} <span>{boost ? `on your share, level ${level}` : `level ${level}`}</span>
          </p>
          <ol className="vs-steps">
            {BOOSTS.map((p) => (
              <li key={p.level} className={level >= p.level ? 'is-got' : p === next ? 'is-next' : undefined}>
                <span className="vs-step-bar" />
                <span>+{p.boost}%</span>
                <span>Level {p.level}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="vs-box" aria-label="What it is worth">
          <div className="vs-pick" role="radiogroup" aria-label="XBG pledged">
            {PLEDGES.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={p === pledge} className={p === pledge ? 'is-on' : undefined} onClick={() => setPledge(p)}>
                {fmt(p)}
              </button>
            ))}
          </div>
          <dl className="vs-worth" aria-live="polite">
            <div>
              <dt>The pledge alone</dt>
              <dd>{data ? `${fmt(alone)} XBG` : wait}</dd>
            </div>
            <div>
              <dt>Your multiplier{mine ? `, ×${mine.multiplier.toFixed(2)}` : ''}</dt>
              <dd>{!mine ? (address ? wait : 'Link a wallet to see it') : mine.multiplier > 1 ? `+${fmt(boosted - alone)} XBG` : 'None yet'}</dd>
            </div>
            <div>
              <dt>
                {boost ? 'Your level' : `At level ${next!.level}`}, +{shown}%
              </dt>
              <dd>{data ? `+${fmt(total - boosted)} XBG` : wait}</dd>
            </div>
            <div className="vs-total">
              <dt>Over a full season</dt>
              <dd>{data ? `about ${fmt(total)} XBG` : wait}</dd>
            </div>
          </dl>
        </section>
      </div>

      <h3 className="vs-h">Get your share</h3>
      <ul className="vs-todo">
        {steps.map((s, i) => (
          <li key={s.name} className={s.done ? 'is-done' : undefined}>
            <span className="vs-tick">{s.done ? <IconCheck /> : null}</span>
            <span className="vs-todo-text">
              <span>{s.name}</span>
              <span role={i === 0 && said && !s.done ? 'alert' : undefined}>{s.note}</span>
            </span>
            {s.done ? (
              <span className="vs-todo-done">Done</span>
            ) : i === 0 && me ? (
              <span className="vs-todo-act">
                {guest ? (
                  <button type="button" className="vv-ghost" disabled={busy} onClick={() => void link()}>
                    {busy ? 'Check your wallet' : `Link ${shortAddress(guest.address)}`}
                  </button>
                ) : (
                  <WalletButton label="Link" className="vv-ghost" start={linking} busy={busy} onPick={(w) => void link(w)} onNone={() => setSaid('No wallet found in this browser.')} />
                )}
              </span>
            ) : (
              <button type="button" className="vv-ghost" onClick={s.go}>
                {s.act}
              </button>
            )}
          </li>
        ))}
      </ul>
    </ScrollArea>
  )
}

// The level, large, with what the next one worth having brings.
export function LevelHero({ onSeason }: { onSeason: () => void }) {
  const { level } = useQuestBoard()
  const next = nextPerk(level.level)
  const boost = boostAt(level.level)
  return (
    <div className="vh">
      <span className="vh-n">Level {level.level}</span>
      <span className="vh-mid">
        <span className="vh-line">
          <span>{next ? `Level ${next.level}: ${next.name}` : 'Every perk is yours'}</span>
          <span>
            {fmt(level.need - level.into)} XP to level {level.level + 1}
          </span>
        </span>
        <span className="vq-bar" role="progressbar" aria-label="Progress to the next level" aria-valuemin={0} aria-valuemax={level.need} aria-valuenow={level.into}>
          <span style={{ width: `${(level.into / level.need) * 100}%` }} />
        </span>
      </span>
      <button type="button" className="vv-ghost" onClick={onSeason}>
        {boost ? `+${boost}% season share` : 'What levels do'}
      </button>
    </div>
  )
}
