import { useReducedMotion } from 'motion/react'
import { useRef, useState, type CSSProperties, type MutableRefObject, type PointerEvent } from 'react'
import CardEffect from './CardEffect'
import CardWallpaper, { materialFor, type FieldLive } from './CardWallpaper'
import MaterialAura from './MaterialAura'
import { LIVE_SEASON, boostAt } from './perks'
import Fire from '../apex/Fire'
import Plates from '../apex/Plates'
import { useLit } from '../apex/lit'
import { BACKGROUNDS, STAMPS, finish, fmt, fmtDate, type BackgroundId, type EffectId, type FinishId, type Standing, type StampId } from './holder'

// The holder card. The frame is the finish's material; the whole glass is the
// background's animated wallpaper (or, for Gold leaf and Obsidian, their own
// sky), with the numbers resting on top. It tilts under the pointer
// and turns over to the holder record. An effect (CardEffect) bends the
// whole body, both faces; it rests during the forge. The forge drives four CSS variables on
// a parent (--cut, --stats, --num, --seal); outside the forge they are unset
// and everything shows.

export default function HolderCard({
  level,
  finishId,
  background,
  effect,
  standing: st,
  handle,
  holder,
  stamps,
  forgedAt,
  flipped = false,
  onFlip,
  live,
  pressed,
  className,
  label,
}: {
  level: number
  finishId: FinishId
  background: BackgroundId
  effect?: EffectId
  standing: Standing
  handle: string
  holder: boolean
  stamps: StampId[]
  forgedAt?: string
  flipped?: boolean
  onFlip?: () => void
  live?: MutableRefObject<FieldLive>
  // A stamp that has just landed, so it presses in.
  pressed?: StampId | null
  className?: string
  label?: string
}) {
  const reduce = useReducedMotion()
  // Prometheus brings its own glass. Not in the forge, which lights that itself.
  const apex = finishId === 'prometheus' && !live
  // So does the Chestplate. On someone who holds a Prometheus too, the fire
  // burns in its seams: the piece was made to be worn on one.
  const plate = finishId === 'chestplate' && !live
  const lit = useLit()
  const forged = plate && lit
  const [turned, setTurned] = useState(flipped)
  if (flipped && !turned) setTurned(true)
  const boost = boostAt(level)
  const f = finish(finishId)
  const root = useRef<HTMLDivElement>(null)
  // The glass is the background's wallpaper, whatever the finish. Gold leaf
  // and Obsidian add an aura of their own around the frame.
  const material = materialFor(f.id)
  const fx = !live && !reduce && effect && effect !== 'still' ? effect : null

  function onMove(e: PointerEvent<HTMLDivElement>) {
    const el = root.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const nx = (e.clientX - r.left) / r.width
    const ny = (e.clientY - r.top) / r.height
    if (reduce) return
    el.style.setProperty('--rx', `${(0.5 - ny) * 18}deg`)
    el.style.setProperty('--ry', `${(nx - 0.5) * 24}deg`)
    el.style.setProperty('--px', (nx * 2 - 1).toFixed(3))
    el.style.setProperty('--py', (ny * 2 - 1).toFixed(3))
    el.style.setProperty('--gx', `${nx * 100}%`)
    el.style.setProperty('--gy', `${ny * 100}%`)
    el.style.setProperty('--glare', '1')
  }
  function onLeave() {
    const el = root.current
    if (!el) return
    el.style.setProperty('--rx', '0deg')
    el.style.setProperty('--ry', '0deg')
    el.style.setProperty('--px', '0')
    el.style.setProperty('--py', '0')
    el.style.setProperty('--glare', '0')
  }

  const bgName = BACKGROUNDS.find((b) => b.id === background)?.name ?? ''
  const style = { '--hc-frame': f.frame, '--hc-lit': f.lit } as CSSProperties
  const said =
    label ??
    (holder
      ? `${handle}, ${f.name} standing. ${fmt(st.days)} days held, ${st.weeks} weeks, ${st.stakedWeeks} staked, level ${level}, ${boost}% season boost.`
      : `${handle}, ${f.name} card.`)

  return (
    <div
      ref={root}
      className={`hc${flipped ? ' is-flipped' : ''}${className ? ` ${className}` : ''}`}
      style={style}
      data-finish={f.id}
      data-apex={apex || undefined}
      data-plate={plate ? (forged ? 'forged' : 'plain') : undefined}
      data-material={material ?? undefined}
      data-bg={background}
      data-fx={fx ?? undefined}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      {material ? <MaterialAura material={material} /> : null}
      {fx ? <CardEffect effect={fx} host={root} /> : null}
      <div
        className="hc-tilt"
        role={onFlip ? 'button' : 'img'}
        tabIndex={onFlip ? 0 : undefined}
        aria-label={onFlip ? `${said} ${flipped ? 'Turn to the front' : 'Turn over'}` : said}
        onClick={onFlip}
        onKeyDown={(e) => {
          if (onFlip && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onFlip()
          }
        }}
      >
        <span className="hc-inner">
          <span className="hc-face hc-front" aria-hidden="true">
            <span className="hc-frame" />
            <span className="hc-glass">
              {forged ? <Fire height={1.1} calm className="apex-card" /> : null}
              {plate ? <Plates forged={forged} host={root} className="plate-card" /> : apex ? <Fire height={0.62} calm className="apex-card" /> : <CardWallpaper look={background} lit={f.lit} finish={f.id} count={st.weeks} staked={st.stakedWeeks} live={live} />}
              <span className="hc-scrim" />
              <span className="hc-glare" />
              <span className="hc-over">
                <span className="hc-head">
                  <span>XBorg · {apex ? 'Prometheus' : plate ? 'Chestplate' : 'Holder'}</span>
                  <span>{apex ? 'Fire' : forged ? 'Forged' : plate ? 'Plates' : bgName}</span>
                </span>
                <span className="hc-centre">
                  {/* Without a wallet there are no days to count, so the level leads. */}
                  <span className="hc-label">{holder ? 'Days held' : 'Level'}</span>
                  <span className="hc-days">{fmt(holder ? st.days : level)}</span>
                  <span className="hc-since">{holder ? `since ${fmtDate(st.facts.since)}` : 'link a wallet to count days'}</span>
                  <span className="hc-stats">
                    <Stat value={String(level)} label="Level" />
                    <Stat value={boost ? `+${boost}%` : '0%'} label="Boost" />
                    <Stat value={String(LIVE_SEASON.number)} label="Season" />
                  </span>
                </span>
                <span className="hc-plate">
                  <span className="hc-handle">{handle || 'your.handle'}</span>
                  <span className="hc-sub">
                    <span>{f.name} standing</span>
                    <span className="hc-no">
                      No.&nbsp;
                      {st.facts.number.split('').map((d, i) => (
                        <span key={i} className="hc-reel">
                          <span className="hc-strip" data-reel={i} style={{ '--d': d } as CSSProperties}>
                            01234567890
                          </span>
                        </span>
                      ))}
                    </span>
                  </span>
                </span>
              </span>
              <span className="hc-seal" />
              {fx === 'crt' ? <span className="fx-crt" /> : null}
            </span>
            {fx === 'hologram' ? (
              <>
                <span className="fx-holo" />
                <span className="fx-holo-glare" />
              </>
            ) : null}
          </span>
          <span className="hc-face hc-back" aria-hidden="true">
            <span className="hc-frame" />
            <span className="hc-glass hc-record">
              {/* Behind the cut mark, like a furnace. Once turned over it stays lit. */}
              {(apex || forged) && turned ? <Fire height={0.7} calm className="apex-back" /> : null}
              {plate && !forged && turned ? <Plates molten className="apex-back" /> : null}
              <span className="hc-cut">
                <XMark />
              </span>
              <span className="hc-cut hc-cut-lit">
                <XMark />
              </span>
              <span className="hc-glare" />
              <span className="hc-over hc-record-in">
              <span className="hc-head">
                <span>Holder record</span>
                <span>No. {st.facts.number}</span>
              </span>
              <span className="hc-rows">
                {holder ? (
                  <>
                    <Row k="Holding since" v={fmtDate(st.facts.since)} />
                    <Row k="Days held" v={fmt(st.days)} />
                    <Row k="Weeks staked" v={`${st.stakedWeeks} of ${st.weeks}`} />
                    {st.facts.rows.slice(0, 2).map(([k, v]) => <Row key={k} k={k} v={v} />)}
                    <Row k="Season boost" v={boost ? `+${boost}%` : 'None yet'} />
                    {st.facts.rows.slice(2).map(([k, v]) => <Row key={k} k={k} v={v} />)}
                  </>
                ) : (
                  <>
                    <Row k="Signed in as" v={handle} />
                    <Row k="Wallet" v="Not proven" />
                  </>
                )}
              </span>
              {SHOW_STAMPS ? (
                <>
                  <span className="hc-stamps-label">Launches</span>
                  <span className="hc-stamps">
                    {STAMPS.map((s) => {
                      const has = stamps.includes(s.id)
                      return (
                        <span key={s.id} className={`hc-stamp${has ? ' is-on' : ''}${pressed === s.id ? ' is-pressed' : ''}`} data-stamp={s.id}>
                          <StampMark id={s.id} />
                          <span>{s.name}</span>
                        </span>
                      )
                    })}
                  </span>
                </>
              ) : null}
              {forgedAt ? <span className="hc-made">Card made {fmtDate(forgedAt)}</span> : null}
              </span>
              <span className="hc-bevel" />
              {fx === 'crt' ? <span className="fx-crt" /> : null}
            </span>
            {fx === 'hologram' ? (
              <>
                <span className="fx-holo" />
                <span className="fx-holo-glare" />
              </>
            ) : null}
          </span>
        </span>
      </div>
    </div>
  )
}

// The XBorg mark cut into the back of the card.
function XMark() {
  return (
    <svg viewBox="-1 -1 21 22" aria-hidden="true">
      <path d="M18.54.06c.19-.14.46 0 .46.23V5.1c0 .28-.13.54-.34.7l-4.8 3.67a.83.83 0 0 1-.52.18H5.66a.83.83 0 0 1-.52-.18L.34 5.8A.88.88 0 0 1 0 5.1V.29C0 .05.27-.09.46.06l8.87 6.71c.1.08.24.08.34 0L18.54.06Z" />
      <path d="M18.54 19.94c.19.15.46.01.46-.23V14.9a.88.88 0 0 0-.34-.7l-4.8-3.67a.83.83 0 0 0-.52-.18H5.66a.83.83 0 0 0-.52.18L.34 14.2a.88.88 0 0 0-.34.7v4.81c0 .24.27.38.46.23l8.87-6.71c.1-.08.24-.08.34 0l8.87 6.71Z" />
    </svg>
  )
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <span className="hc-stat">
      <span className="hc-stat-v">{value}</span>
      <span className="hc-stat-k">{label}</span>
    </span>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <span className="hc-row">
      <span>{k}</span>
      <span>{v}</span>
    </span>
  )
}

// Launch stamps are hidden for now; true brings them back.
const SHOW_STAMPS = false

// Each launch's stamp: a perforated ring with a plain mark inside.
export function StampMark({ id }: { id: StampId }) {
  return (
    <svg className="hc-stamp-mark" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 2.2" />
      <circle cx="20" cy="20" r="13.5" fill="none" stroke="currentColor" strokeWidth="1" />
      {id === 'fanbase' ? <path d="M15 26V14h10M15 20h7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> : null}
      {id === 'propr' ? <path d="M16 27V13h5.5a4 4 0 0 1 0 8H16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> : null}
      {id === 'trigr' ? <path d="M14 14h12M20 14v13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /> : null}
    </svg>
  )
}
