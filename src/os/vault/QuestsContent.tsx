import { useState } from 'react'
import ScrollArea from '../ScrollArea'
import { useAccount } from '../fanbase/account'
import SignIn from '../fanbase/SignIn'
import CallCard from './CallCard'
import CommunityPane from './CommunityPane'
import ContribGraph from './ContribGraph'
import { Dailies, IconShield, QuestRow, Ring } from './Notch'
import { SEASON } from './holder'
import { useQuestBoard, type ChapterId, type QuestGo } from './quests'

// The quest log, the Vault's first tab. Across the top, the holder's year of
// contributions with their streak and level; below, chapters down the side
// and the chapter's quests on the right. Today carries the dailies and the
// streak milestones; Predictions holds today's call, the long ones and the
// record; Holding and Season 20 fill on their own; Explorer keeps its secrets
// as hints.

const SHORT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' })
const said = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return SHORT.format(new Date(y, m - 1, d))
}

export default function QuestsContent({ onGo, start = 'today' }: { onGo: (go: QuestGo) => void; start?: ChapterId | 'community' }) {
  const board = useQuestBoard()
  const [at, setAt] = useState<ChapterId | 'community'>(start)
  const live = useAccount()
  const ch = board.chapters.find((c) => c.id === at) ?? board.chapters[0]
  const { level, st } = board
  const gatePct = Math.round((st.gate / SEASON.gates) * 100)

  // Nothing to do here until someone is signed in, so that is all it shows.
  if (live.status === 'loading' && live.returning)
    return (
      <div className="vq vq-locked" role="status">
        <span className="os-spinner" aria-hidden="true" />
        <span className="sr-only">Loading your quests</span>
      </div>
    )
  if (live.status !== 'in')
    return (
      <div className="vq vq-locked">
        <h2 className="vq-title">{live.status === 'loading' ? 'Signing in' : live.quests && live.quests.length > 1 ? `${live.quests.length} quests are live` : 'Start questing'}</h2>
        <p className="vq-blurb">
          Earn Shards, build a streak and make your calls.
        </p>
        <SignIn to="quests" />
      </div>
    )

  return (
    <div className="vq">
      <section className="vq-profile" aria-label="Your contributions">
        <div className="vq-profile-top">
          <span className="vq-streak-chip">
            <Ring size={18} stroke={2.4} value={board.dailies.filter((d) => d.done).length / board.dailies.length} />
            Day {board.streak} streak
          </span>
          {board.shields ? (
            <span className="vq-profile-shields">
              <IconShield /> {board.shields} {board.shields === 1 ? 'shield' : 'shields'} ready
            </span>
          ) : null}
          <span className="vq-level">
            <span className="vq-level-n">Level {level.level}</span>
            <span className="vq-bar" role="progressbar" aria-label="Progress to the next level" aria-valuemin={0} aria-valuemax={level.need} aria-valuenow={level.into}>
              <span style={{ width: `${(level.into / level.need) * 100}%` }} />
            </span>
            <span className="vq-level-xp">
              {level.into.toLocaleString('en-GB')} / {level.need.toLocaleString('en-GB')} XP
            </span>
          </span>
        </div>
        <ContribGraph days={board.contrib.days} min={9} weekdays />
      </section>

      <div className="vq-body">
        <nav className="vq-chapters" aria-label="Chapters">
          <button type="button" className={`vq-chapter${at === 'community' ? ' is-on' : ''}`} aria-current={at === 'community' ? 'true' : undefined} onClick={() => setAt('community')}>
            <span className="vq-chapter-top">
              <span>Community</span>
              <span className="vq-chapter-count">
                {live.quests ? `${live.quests.filter((q) => q.done).length}/${live.quests.length}` : ''}
              </span>
            </span>
            <span className="vq-bar vq-bar-thin" aria-hidden="true">
              <span style={{ width: `${live.quests?.length ? (live.quests.filter((q) => q.done).length / live.quests.length) * 100 : 0}%` }} />
            </span>
          </button>
          {board.chapters.map((c) => {
            const season = c.id === 'season'
            const pct = season ? gatePct : c.total ? Math.round((c.got / c.total) * 100) : 0
            return (
              <button key={c.id} type="button" className={`vq-chapter${c.id === at ? ' is-on' : ''}`} aria-current={c.id === at ? 'true' : undefined} onClick={() => setAt(c.id)}>
                <span className="vq-chapter-top">
                  <span>{c.name}</span>
                  <span className="vq-chapter-count">{season ? (st.holder ? `Gate ${st.gate}` : 'Not started') : `${c.got}/${c.total}`}</span>
                </span>
                <span className="vq-bar vq-bar-thin" aria-hidden="true">
                  <span style={{ width: `${pct}%` }} />
                </span>
              </button>
            )
          })}
        </nav>

        <ScrollArea key={at} className="vq-pane" role="region" aria-label={at === 'community' ? 'Community' : ch.name}>
          {at === 'community' ? (
            <CommunityPane />
          ) : (
            <>
              <h2 className="vq-title">{ch.name}</h2>
              <p className="vq-blurb">{ch.blurb}</p>
            </>
          )}

          {at === 'today' ? (
            <>
              <Dailies dailies={board.dailies} onGo={onGo} notes />
              <p className="vq-eyebrow">Streak</p>
              <div className="vq-list">
                {ch.quests.map((q) => (
                  <QuestRow key={q.id} done={q.done} name={q.name} note={q.done && q.doneOn ? `Reached ${said(q.doneOn)}` : q.progressText} xp={q.reward} />
                ))}
              </div>
            </>
          ) : null}

          {at === 'calls' ? (
            <>
              <CallCard call={board.call} kicker="Today's call" />
              <p className="vq-eyebrow">Until launch</p>
              {board.longCalls.map((c) => (
                <CallCard key={c.key} call={c} kicker="Long call" />
              ))}
              <p className="vq-eyebrow">Your record</p>
              <div className="vq-gate">
                <div className="vq-gate-top">
                  <span className="vq-gate-n">
                    {board.record.right} of {board.record.total} called
                  </span>
                  <span className="vq-gate-next">Settled after midnight</span>
                </div>
                <span className="vq-bar" aria-hidden="true">
                  <span style={{ width: `${board.record.total ? (board.record.right / board.record.total) * 100 : 0}%` }} />
                </span>
              </div>
              <div className="vq-list">
                {board.record.settled.map((p) => (
                  <QuestRow
                    key={`${p.date}${p.id}`}
                    done={p.right}
                    name={`${p.past}: ${p.answerLabel}`}
                    note={`${said(p.date)}. You said ${p.pickLabel}`}
                    xp={p.right ? p.xp : 'No XP'}
                  />
                ))}
              </div>
            </>
          ) : null}

          {at === 'explorer' ? (
            <div className="vq-list">
              {ch.quests.map((q) =>
                q.done ? (
                  <QuestRow key={q.id} done name={q.name} note={`Found ${said(q.doneOn!)}`} xp={q.reward} />
                ) : (
                  <QuestRow key={q.id} done={false} name={<span className="vq-hint">{q.note}</span>} note="Not found yet" xp={q.reward} />
                ),
              )}
            </div>
          ) : null}

          {at === 'season' ? (
            <>
              <div className="vq-gate">
                <div className="vq-gate-top">
                  <span className="vq-gate-n">{st.holder ? `Gate ${st.gate} of ${SEASON.gates}` : 'Not started'}</span>
                  <span className="vq-gate-next">
                    {!st.holder ? 'Starts once a wallet is proven' : st.gate >= SEASON.gates ? 'Season complete' : `Next gate in ${st.daysToGate} ${st.daysToGate === 1 ? 'day' : 'days'}`}
                  </span>
                </div>
                <span className="vq-bar" aria-hidden="true">
                  <span style={{ width: `${gatePct}%` }} />
                </span>
              </div>
              <div className="vq-list">
                {SEASON.marks.map((m) => (
                  <QuestRow key={m.gate} done={st.holder && st.gate >= m.gate} name={m.label} note={`Gate ${m.gate}`} xp="" />
                ))}
              </div>
              <button type="button" className="vq-open" onClick={() => onGo('season')}>
                Open Season 20
              </button>
            </>
          ) : null}

          {at === 'first' || at === 'chomp' || at === 'studio' || at === 'holding' ? (
            <div className="vq-list">
              {ch.quests.map((q) => (
                <QuestRow
                  key={q.id}
                  done={q.done}
                  name={q.name}
                  note={q.done && q.doneOn ? `Done ${said(q.doneOn)}` : q.locked ?? q.progressText ?? q.note}
                  xp={q.reward}
                  locked={Boolean(q.locked) && !q.done}
                  onGo={!q.done && !q.locked && q.go ? () => onGo(q.go!) : undefined}
                />
              ))}
            </div>
          ) : null}
        </ScrollArea>
      </div>
    </div>
  )
}
