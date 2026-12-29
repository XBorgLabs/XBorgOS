import { loadCommunity, useAccount } from '../fanbase/account'
import { QUESTS_URL } from '../fanbase/client'
import { QuestRow } from './Notch'
import { fmt } from './holder'

// The XBorg community's own quests, live from FanBase. Read here, done there:
// most need a post, a follow or an upload, which the community site already
// handles. It is the same account, so what is done there is ticked off here.

export default function CommunityPane() {
  const { me, members, quests, questsFailed, error } = useAccount()
  const groups = [...new Set((quests ?? []).map((q) => q.group))]

  return (
    <>
      <h2 className="vq-title">Community</h2>
      <p className="vq-blurb">
        Live from the XBorg community{members ? `, ${fmt(members)} members` : ''}.{me ? ` You have ${fmt(me.shards)} Shards${me.shards && me.rank ? `, rank ${fmt(me.rank)}` : ''}.` : ''}
      </p>
      <p className="vq-blurb" role="status">
        {error || (quests ? '' : questsFailed ? 'The quests did not load.' : 'Loading quests')}
      </p>
      {questsFailed && !quests ? (
        <button type="button" className="vv-ghost" onClick={() => void loadCommunity()}>
          Try again
        </button>
      ) : null}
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
