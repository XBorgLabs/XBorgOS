import { signOut, useAccount } from '../fanbase/account'
import { QUESTS_URL } from '../fanbase/client'
import { QuestRow } from './Notch'
import { useMyName, fmt } from './holder'

// The XBorg community's own quests, live from FanBase. Read here, done there:
// most need a post, a follow or an upload, which the community site already
// handles. It is the same account, so what is done there is ticked off here.

export default function CommunityPane() {
  const { status, me, members, quests, error } = useAccount()
  const myName = useMyName(me?.handle ?? '')
  const groups = [...new Set((quests ?? []).map((q) => q.group))]

  return (
    <>
      <h2 className="vq-title">Community</h2>
      <p className="vq-blurb">
        Live from the XBorg community{members ? `, ${fmt(members)} members` : ''}.
      </p>
      {status === 'in' && me ? (
        <div className="vq-gate">
          <div className="vq-gate-top">
            <span className="vq-gate-n">
              {myName}, level {me.level}
            </span>
            <span className="vq-gate-next">
              {fmt(me.shards)}
              {me.next ? ` of ${fmt(me.next)}` : ''} Shards{me.rank ? `, rank ${fmt(me.rank)}` : ''}
            </span>
          </div>
          <span className="vq-bar" aria-hidden="true">
            <span style={{ width: `${me.next ? Math.min(100, (me.shards / me.next) * 100) : 0}%` }} />
          </span>
          <button type="button" className="vv-ghost" onClick={signOut}>
            Sign out
          </button>
        </div>
      ) : null}
      <p className="vq-blurb" role="status">
        {error || (quests ? '' : 'Loading quests')}
      </p>
      {groups.map((g) => (
        <div key={g}>
          <p className="vq-eyebrow">{g}</p>
          <div className="vq-list">
            {quests!
              .filter((q) => q.group === g)
              .map((q) => (
                <QuestRow
                  key={q.id}
                  done={q.done}
                  name={q.title}
                  note={q.done ? 'Done' : `${fmt(q.count)} done so far`}
                  xp={q.reward}
                  onGo={q.done ? undefined : () => window.open(QUESTS_URL, '_blank', 'noopener')}
                />
              ))}
          </div>
        </div>
      ))}
    </>
  )
}
