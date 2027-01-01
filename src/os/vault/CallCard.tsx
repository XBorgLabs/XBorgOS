import { useId, type CSSProperties } from 'react'
import { CALL_CLOSES, makeCall, useQuestBoard } from './quests'

// A prediction: the question, its options, and once you have picked, how
// everyone else split. Picks can change until the call closes. The split is
// the SDK's useQuestResults; here it is SAMPLE DATA.

export type CallView = ReturnType<typeof useQuestBoard>['call']

export default function CallCard({ call, kicker }: { call: CallView; kicker: string }) {
  const id = useId()
  const picked = call.pick !== null
  const when = call.long ? 'Open until launch' : call.closed ? 'Closed' : `Closes ${CALL_CLOSES}:00`
  const foot = call.closed
    ? picked
      ? 'Locked in. The result lands after midnight'
      : 'Closed for today. A new call tomorrow'
    : picked
      ? call.long
        ? 'You can change your call until launch'
        : `You can change it until ${CALL_CLOSES}:00`
      : `A right call earns ${call.xp} XP. A wrong one costs nothing`
  return (
    <div className={`os-call${picked ? ' is-picked' : ''}`}>
      <div className="os-call-top">
        <span className="os-call-k">{kicker}</span>
        <span className="os-call-when">{when}</span>
      </div>
      <p className="os-call-q" id={`${id}q`}>
        {call.q}
      </p>
      <div className="os-call-opts" role="radiogroup" aria-labelledby={`${id}q`} style={{ '--n': call.options.length } as CSSProperties}>
        {call.options.map((o) => {
          const on = call.pick === o.id
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={picked ? `${o.label}, ${o.pct} percent` : o.label}
              disabled={call.closed}
              className={`os-call-opt${on ? ' is-on' : ''}`}
              onClick={() => makeCall(call.key, o.id)}
            >
              <span className="os-call-fill" style={{ transform: `scaleX(${picked ? o.pct / 100 : 0})` }} aria-hidden="true" />
              <span className="os-call-label">{o.label}</span>
              {picked ? <span className="os-call-pct">{o.pct}%</span> : null}
            </button>
          )
        })}
      </div>
      <p className="os-call-foot">
        {foot}
        {picked ? <span className="os-call-sample"> · Sample split</span> : null}
      </p>
    </div>
  )
}
