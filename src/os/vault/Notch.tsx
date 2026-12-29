import { useFire } from '../apex/lit'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { markQuestsSeen, useNewQuests } from '../fanbase/fresh'
import { useAccount } from '../fanbase/account'
import SignIn from '../fanbase/SignIn'
import CallCard from './CallCard'
import ContribGraph from './ContribGraph'
import { questSound } from './forgeSound'
import { takeMoments, useMoments, useQuestBoard, visit, type Moment, type QuestGo } from './quests'

// The notch: a black cutout hanging from the top edge of the screen, the
// height of the menu bar, that carries the daily streak. At rest it is a ring
// that fills with today's three. When something happens (a quest done, a
// secret found, the first visit of the day) it grows for a moment to say so.
// Opened, it shows the contribution graph, today's three and today's call.

const ACCENT = '#8572fc'
// Square at the top where it meets the screen edge, rounded only below.
const REST = { w: 148, h: 32, r: 11 }
const PEEK = { w: 158, h: 36, r: 13 }
// A new quest: a little taller than rest, so it reads as the notch breathing
// out rather than a popup. Its width, like a moment's, is whatever its words
// need, up to `w`: the notch never hangs around empty space.
const NUDGE = { w: 340, h: 42, r: 19 }
const SOFT = { type: 'spring', stiffness: 170, damping: 22, mass: 1 } as const
const MOMENT = { w: 360, h: 48, r: 22 }
const HUG_MIN = 164
const OPEN_W = 440
const LOCKED_W = 320
const OPEN_R = 28
const SPRING = { type: 'spring', stiffness: 420, damping: 36, mass: 0.9 } as const
const EASE = [0.2, 0.8, 0.2, 1] as const

type Mode = 'rest' | 'moment' | 'nudge' | 'open'

function useViewport() {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1440 : window.innerWidth))
  useEffect(() => {
    const on = () => setW(window.innerWidth)
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return w
}

export default function Notch({ paused, onGo, onQuests, onCommunity }: { paused: boolean; onGo: (go: QuestGo) => void; onQuests: () => void; onCommunity: () => void }) {
  const apex = useFire()
  const reduce = Boolean(useReducedMotion())
  const board = useQuestBoard()
  const moments = useMoments()
  const vw = useViewport()
  const [mode, setMode] = useState<Mode>('rest')
  const [current, setCurrent] = useState<Moment | null>(null)
  const [openH, setOpenH] = useState(360)
  // A mouse over the resting notch, or keyboard focus on it, makes it give a
  // little, like it can open. That growth is its focus mark: no outline.
  const [hover, setHover] = useState(false)
  const [kbd, setKbd] = useState(false)
  const peek = hover || kbd
  const rootRef = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLButtonElement>(null)
  const ro = useRef<ResizeObserver | null>(null)
  // Today's count as the pill last showed it, so a moment's ring fills from there.
  const shown = useRef(0)

  const account = useAccount()
  // Someone coming back sees their notch as usual while their account loads.
  const locked = account.status === 'out' || (account.status === 'loading' && !account.returning)
  // New community quests. The notch says so once, silently, then keeps a small
  // "new" mark in place of the count until it is opened.
  const fresh = useNewQuests()
  const openNow = account.quests?.length ?? 0
  // Signed out it stays quiet: the resting notch already says what to do.
  const freshKey = locked ? '' : fresh.map((q) => q.id).join()
  const nudge = { lines: [fresh.length > 1 ? `${fresh.length} new quests` : 'New quest', fresh[0]?.title ?? ''], reward: fresh[0]?.reward ?? '' }
  const nudged = useRef('')
  // Which line of the nudge is showing. The notch resizes to fit each one.
  const [beat, setBeat] = useState(0)
  const line = nudge.lines[Math.min(reduce ? 1 : beat, nudge.lines.length - 1)]
  // Kept for the panel, since opening it marks them as seen.
  const [news, setNews] = useState(fresh)

  const done = board.dailies.filter((d) => d.done).length
  const total = board.dailies.length

  useEffect(() => visit(), [])

  // One moment at a time. It opens for the first, only while the notch is at
  // rest and nothing covers it, and stays open until the last has been said.
  const queue = useRef(moments)
  queue.current = moments
  const covered = useRef(paused)
  covered.current = paused
  const say = useCallback((m: Moment) => {
    setCurrent(m)
    setMode('moment')
    if (m.kind === 'secret') questSound.secret()
    else if (m.kind === 'missed') questSound.notch(false)
    else if (m.kind !== 'streak') questSound.done()
  }, [])
  useEffect(() => {
    if (current || mode !== 'rest' || paused || !moments.length) return
    const t = window.setTimeout(() => say(moments[0]), 380)
    return () => window.clearTimeout(t)
  }, [current, mode, paused, moments, say])

  useEffect(() => {
    if (!current) return
    const t = window.setTimeout(() => {
      const next = queue.current.find((m) => m.id !== current.id)
      takeMoments([current.id])
      if (next && !covered.current) return say(next)
      setCurrent(null)
      setMode((m) => (m === 'moment' ? 'rest' : m))
    }, current.kind === 'done' || current.kind === 'level' ? 2600 : 3000)
    return () => window.clearTimeout(t)
  }, [current, say])

  // After any moment, and never while something covers the notch.
  useEffect(() => {
    if (!freshKey || nudged.current === freshKey || mode !== 'rest' || current || paused || moments.length) return
    const t = window.setTimeout(() => {
      nudged.current = freshKey
      setBeat(0)
      setMode('nudge')
    }, 1600)
    return () => window.clearTimeout(t)
  }, [freshKey, mode, current, paused, moments])
  useEffect(() => {
    if (mode !== 'nudge') return
    const t = window.setTimeout(() => setBeat(1), 1500)
    return () => window.clearTimeout(t)
  }, [mode])
  // Stays while the pointer is on it, so it never closes under a click.
  useEffect(() => {
    if (mode !== 'nudge' || peek) return
    const t = window.setTimeout(() => setMode((m) => (m === 'nudge' ? 'rest' : m)), 4200)
    return () => window.clearTimeout(t)
  }, [mode, peek])

  // Held back while a moment waits, so its ring fills from the old count.
  useEffect(() => {
    if (mode === 'rest' && !current && !moments.length) shown.current = done
  }, [mode, done, current, moments])

  const open = useCallback(() => {
    if (current) {
      takeMoments([current.id])
      setCurrent(null)
    }
    if (!locked) {
      setNews(fresh)
      markQuestsSeen()
    }
    setMode('open')
    questSound.notch(true)
  }, [current, fresh, locked])

  const close = useCallback((focusPill: boolean) => {
    setMode('rest')
    questSound.notch(false)
    if (focusPill) requestAnimationFrame(() => pillRef.current?.focus())
  }, [])

  useEffect(() => {
    if (mode !== 'open') return
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close(true)
      }
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [mode, close])

  // The open panel's height follows its content.
  const measure = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect()
    if (!el) return
    setOpenH(el.offsetHeight)
    ro.current = new ResizeObserver(() => setOpenH(el.offsetHeight))
    ro.current.observe(el)
  }, [])
  useLayoutEffect(() => () => ro.current?.disconnect(), [])

  // A hidden copy of what the notch is saying, laid out at its natural width.
  const [hugW, setHugW] = useState(HUG_MIN)
  const sizer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = sizer.current
    if (!el) return
    const fit = () => setHugW(Math.max(HUG_MIN, Math.ceil(el.getBoundingClientRect().width)))
    fit()
    const o = new ResizeObserver(fit)
    o.observe(el)
    return () => o.disconnect()
  }, [mode, current])

  const room = Math.max(280, vw - 16)
  const box =
    mode === 'open'
      ? { w: Math.min(locked ? LOCKED_W : OPEN_W, room), h: openH, r: OPEN_R }
      : mode === 'moment'
        ? { ...MOMENT, w: Math.min(hugW, MOMENT.w, room) }
        : mode === 'nudge'
          ? { ...NUDGE, w: Math.min(hugW, NUDGE.w, room) }
        : peek
          ? PEEK
          : REST
  const size = { width: box.w, height: box.h, borderBottomLeftRadius: box.r, borderBottomRightRadius: box.r }

  const go = (g: QuestGo) => {
    close(false)
    onGo(g)
  }

  const fade = reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0, transition: { duration: 0.08 } } }
    : {
        initial: { opacity: 0, scale: 0.94, filter: 'blur(6px)' },
        animate: { opacity: 1, scale: 1, filter: 'blur(0px)', transition: { duration: 0.24, delay: 0.06, ease: EASE } },
        exit: { opacity: 0, scale: 0.96, filter: 'blur(4px)', transition: { duration: 0.1 } },
      }

  return (
    <div className="os-notch" ref={rootRef}>
      <span className="os-notch-shoulder is-left" aria-hidden="true" />
      <span className="os-notch-shoulder is-right" aria-hidden="true" />
      <motion.div
        className={`os-notch-island${mode === 'open' ? ' is-open' : ''}${apex ? ' is-apex' : ''}`}
        initial={false}
        animate={size}
        transition={reduce ? { duration: 0 } : mode === 'nudge' ? SOFT : SPRING}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(true)}
        onPointerLeave={() => setHover(false)}
      >
        <AnimatePresence initial={false}>
          {mode === 'rest' ? (
            <motion.button
              key="rest"
              ref={pillRef}
              type="button"
              className={`os-notch-rest${locked ? ' is-out' : ''}`}
              style={{ width: REST.w }}
              onClick={open}
              onFocus={(e) => setKbd(e.currentTarget.matches(':focus-visible'))}
              onBlur={() => setKbd(false)}
              aria-expanded={false}
              aria-controls="os-notch-panel"
              aria-label={locked ? (account.status === 'loading' ? 'Signing in' : 'Sign in to quest. Open') : `Day ${board.streak} streak, ${done} of ${total} done today.${fresh.length ? ` ${fresh.length} new.` : ''} Open`}
              {...fade}
            >
              {locked ? (
                <>
                  <span className="os-notch-who" aria-hidden="true">
                    <svg width="9" height="9" viewBox="0 0 24 24" fill="#fff">
                      <circle cx="12" cy="7" r="5.5" />
                      <path d="M1.5 23a10.5 9 0 0 1 21 0Z" />
                    </svg>
                  </span>
                  <span className="os-notch-day">{account.status === 'loading' ? 'Signing in' : 'Sign in'}</span>
                  {account.status === 'loading' ? null : <span className="os-notch-to">to quest</span>}
                </>
              ) : (
                <>
                  <Ring size={16} stroke={2.2} value={done / total} />
                  <span className="os-notch-day">Day {board.streak}</span>
                </>
              )}
              {locked ? null : fresh.length ? (
                <motion.span className="os-notch-new" initial={reduce ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ ...SOFT, delay: 0.15 }}>
                  {fresh.length} new
                </motion.span>
              ) : (
                <span className="os-notch-count">
                  {done}/{total}
                </span>
              )}
            </motion.button>
          ) : null}

          {mode === 'nudge' && !locked && fresh.length ? (
            <motion.button
              key="nudge"
              type="button"
              className="os-notch-nudge"
              style={{ width: Math.min(hugW, NUDGE.w, room) }}
              onClick={open}
              onFocus={(e) => setKbd(e.currentTarget.matches(':focus-visible'))}
              onBlur={() => setKbd(false)}
              aria-label={`${nudge.lines.join('. ')}. Open`}
              {...fade}
            >
              <NudgeDot />
              <span className="os-notch-nudge-text">
                <AnimatePresence mode="popLayout" initial={!reduce}>
                  <motion.span
                    key={line}
                    initial={reduce ? false : { y: '110%', opacity: 0 }}
                    animate={{ y: '0%', opacity: 1, transition: { duration: 0.5, delay: 0.12, ease: EASE } }}
                    exit={reduce ? { opacity: 0 } : { y: '-110%', opacity: 0, transition: { duration: 0.32, ease: 'easeIn' } }}
                  >
                    {line}
                  </motion.span>
                </AnimatePresence>
              </span>
              {nudge.reward ? <span className="os-notch-xp">{nudge.reward}</span> : null}
            </motion.button>
          ) : null}

          {mode === 'moment' && current ? (
            <motion.button
              key={`m${current.id}`}
              type="button"
              className="os-notch-moment"
              style={{ width: Math.min(hugW, MOMENT.w, room) }}
              onClick={open}
              aria-label={`${current.title}. ${current.detail}. Open today`}
              {...fade}
            >
              <MomentIcon
                m={current}
                from={shown.current / total}
                to={current.kind === 'streak' ? board.streak / (board.next?.day ?? board.streak) : done / total}
                streak={board.streak}
              />
              <span className="os-notch-moment-text">
                <span className="os-notch-moment-title">{current.title}</span>
                <span className="os-notch-moment-detail">{current.detail}</span>
              </span>
              {current.xp ? <span className="os-notch-xp">+{current.xp} XP</span> : null}
            </motion.button>
          ) : null}

          {mode === 'open' && locked ? (
            <motion.div key="signin" id="os-notch-panel" ref={measure} className="os-notch-panel is-signin" role="dialog" aria-label="Sign in" style={{ width: Math.min(LOCKED_W, room) }} {...fade}>
              <span className="os-notch-title">{openNow > 1 ? `${openNow} quests are live` : 'Start questing'}</span>
              <span className="os-notch-sub">Earn Shards, build a streak, level up your card</span>
              <SignIn to="quests" />
            </motion.div>
          ) : null}

          {mode === 'open' && !locked ? (
            <motion.div
              key="open"
              id="os-notch-panel"
              ref={measure}
              className="os-notch-panel"
              role="dialog"
              aria-label="Today"
              style={{ width: Math.min(OPEN_W, room) }}
              {...fade}
            >
              <div className="os-notch-head">
                <Ring size={54} stroke={5} value={done / total} label={String(board.streak)} />
                <div className="os-notch-head-text">
                  <span className="os-notch-title">Day {board.streak} streak</span>
                  <span className="os-notch-sub">
                    {board.contrib.today} {board.contrib.today === 1 ? 'contribution' : 'contributions'} today
                    {done === total ? '' : `, ${total - done} more to go`}
                  </span>
                </div>
                {/* Focus goes back to the notch only for a keyboard press. */}
                <button type="button" className="os-notch-close" aria-label="Close" onClick={(e) => close(e.detail === 0)}>
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              </div>

              <ContribGraph days={board.contrib.days} min={10} shieldKey={false} className="os-notch-graph" />

              {news.length ? (
                <>
                  <p className="os-notch-eyebrow">New</p>
                  <ul className="os-notch-quests">
                    {news.slice(0, 2).map((q) => (
                      <li key={q.id}>
                        <QuestRow
                          done={false}
                          name={q.title}
                          note="From the XBorg community"
                          xp={q.reward}
                          onGo={() => {
                            close(false)
                            onCommunity()
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}

              <p className="os-notch-eyebrow">Today</p>
              <Dailies dailies={board.dailies} onGo={go} />

              <CallCard call={board.call} kicker="Today's call" />

              {board.next ? (
                <div className="os-notch-next">
                  <IconBadge />
                  <span>{board.next.line}</span>
                  <span className="os-notch-next-in">
                    {board.next.day - board.streak === 1 ? 'Tomorrow' : `In ${board.next.day - board.streak} days`}
                  </span>
                </div>
              ) : null}

              <div className="os-notch-foot">
                <span className="os-demo-badge">Sample data</span>
                {board.shields ? (
                  <span className="os-notch-shields">
                    <IconShield /> {board.shields} {board.shields === 1 ? 'shield' : 'shields'} ready
                  </span>
                ) : null}
                <button
                  type="button"
                  className="os-notch-all"
                  onClick={() => {
                    close(false)
                    onQuests()
                  }}
                >
                  All quests
                  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                    <path d="M4.5 2.5L8 6l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </motion.div>
      {mode === 'nudge' ? (
        <div ref={sizer} className="os-notch-nudge os-notch-sizer" aria-hidden="true">
          <span className="os-notch-dot" />
          <span className="os-notch-nudge-text">
            <span>{line}</span>
          </span>
          {nudge.reward ? <span className="os-notch-xp">{nudge.reward}</span> : null}
        </div>
      ) : mode === 'moment' && current ? (
        <div ref={sizer} className="os-notch-moment os-notch-sizer" aria-hidden="true">
          <span className="os-notch-tile" />
          <span className="os-notch-moment-text">
            <span className="os-notch-moment-title">{current.title}</span>
            <span className="os-notch-moment-detail">{current.detail}</span>
          </span>
          {current.xp ? <span className="os-notch-xp">+{current.xp} XP</span> : null}
        </div>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite">
        {current ? `${current.title}. ${current.detail}` : mode === 'nudge' ? nudge.lines.join('. ') : ''}
      </p>
    </div>
  )
}

// A single soft pulse: the dot arrives, breathes out once and settles.
function NudgeDot() {
  const reduce = useReducedMotion()
  return (
    <span className="os-notch-dot" aria-hidden="true">
      {reduce ? null : <motion.span initial={{ scale: 1, opacity: 0.55 }} animate={{ scale: 3.4, opacity: 0 }} transition={{ duration: 1.5, delay: 0.35, ease: EASE }} />}
      <motion.span initial={reduce ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ ...SOFT, delay: 0.1 }} />
    </span>
  )
}

export function Ring({ size, stroke, value, from, label }: { size: number; stroke: number; value: number; from?: number; label?: string }) {
  const reduce = useReducedMotion()
  const r = size / 2 - stroke / 2 - 0.5
  const c = size / 2
  return (
    <svg className="os-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={c} cy={c} r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={stroke} />
      <motion.circle
        cx={c}
        cy={c}
        r={r}
        fill="none"
        stroke={ACCENT}
        strokeWidth={stroke}
        strokeLinecap="round"
        transform={`rotate(-90 ${c} ${c})`}
        initial={{ pathLength: from ?? value, opacity: (from ?? value) > 0 ? 1 : 0 }}
        animate={{ pathLength: value, opacity: value > 0 ? 1 : 0 }}
        transition={reduce ? { duration: 0 } : { pathLength: { duration: 0.7, delay: from === undefined ? 0 : 0.25, ease: EASE }, opacity: { duration: 0.15 } }}
      />
      {label ? (
        <text x={c} y={c} dy="0.36em" textAnchor="middle" className="os-ring-label">
          {label}
        </text>
      ) : null}
    </svg>
  )
}

function MomentIcon({ m, from, to, streak }: { m: Moment; from: number; to: number; streak: number }) {
  if (m.kind === 'streak') return <Ring size={28} stroke={3} value={to} label={String(streak)} />
  if (m.kind === 'called' || m.kind === 'missed')
    return (
      <span className={`os-notch-tile${m.kind === 'missed' ? ' is-quiet' : ''}`}>
        {m.kind === 'called' ? (
          <IconCheck />
        ) : (
          <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <circle cx="5" cy="5" r="3.6" fill="none" stroke="#fff" strokeWidth="1.6" />
          </svg>
        )}
      </span>
    )
  if (m.kind === 'done')
    return (
      <span className="os-notch-moment-ring">
        <Ring size={28} stroke={3} value={to} from={from} />
        <IconCheck />
      </span>
    )
  return (
    <span className="os-notch-tile">
      {m.kind === 'unlock' ? (
        <svg width="12" height="16" viewBox="0 0 12 16" aria-hidden="true">
          <rect x="1" y="1" width="10" height="14" rx="2.4" fill="#fff" />
          <rect x="3" y="3" width="6" height="10" rx="1" fill="#8572fc" />
        </svg>
      ) : m.kind === 'secret' ? (
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 1.5l1.9 4 4.4.6-3.2 3 .8 4.4L8 11.4 4.1 13.5l.8-4.4-3.2-3 4.4-.6z" fill="#fff" />
        </svg>
      ) : (
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 7.5L6 4l3.5 3.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  )
}

// Today's three. While any is open they are rows to press; once all three are
// in they fold into one card that says so, with what was done.
type DailyView = ReturnType<typeof useQuestBoard>['dailies'][number]
export function Dailies({ dailies, onGo, notes = false }: { dailies: DailyView[]; onGo: (go: QuestGo) => void; notes?: boolean }) {
  if (dailies.every((d) => d.done)) {
    const xp = dailies.reduce((a, d) => a + d.xp, 0)
    return (
      <div className="os-done">
        <span className="os-done-cells" aria-hidden="true">
          {dailies.map((d) => (
            <span key={d.id} />
          ))}
        </span>
        <span className="os-done-text">
          <span className="os-done-title">Today's three are in</span>
          <span className="os-done-names">{dailies.map((d) => d.name).join(' · ')}</span>
        </span>
        <span className="os-done-xp">+{xp} XP</span>
      </div>
    )
  }
  return (
    <ul className="os-notch-quests">
      {dailies.map((d) => (
        <li key={d.id}>
          <QuestRow
            done={d.done}
            name={d.name}
            note={notes ? (d.done ? 'Done today' : 'Changes at midnight') : undefined}
            xp={d.xp}
            onGo={d.done ? undefined : () => onGo(d.go)}
          />
        </li>
      ))}
    </ul>
  )
}

export function QuestRow({
  done,
  name,
  xp,
  note,
  locked,
  onGo,
}: {
  done: boolean
  name: ReactNode
  // A number, or a reward: '+20 XP' reads as XP, anything else as a chip.
  xp: number | string
  note?: ReactNode
  locked?: boolean
  onGo?: () => void
}) {
  const points = typeof xp === 'number' ? `+${xp} XP` : xp.startsWith('+') ? xp : null
  const body = (
    <>
      <span className={`os-qdot${done ? ' is-done' : ''}`} aria-hidden="true">
        {done ? <IconCheck /> : null}
      </span>
      <span className="os-qrow-text">
        <span className="os-qrow-name">{name}</span>
        {note ? <span className="os-qrow-note">{note}</span> : null}
      </span>
      {points ? <span className="os-qrow-xp">{points}</span> : xp ? <span className="os-qrow-chip">{xp}</span> : null}
    </>
  )
  if (!onGo)
    return (
      <div className={`os-qrow${done ? ' is-done' : ''}${locked ? ' is-locked' : ''}`}>
        {body}
        {done ? <span className="sr-only">Done</span> : null}
      </div>
    )
  return (
    <button type="button" className="os-qrow is-go" onClick={onGo}>
      {body}
    </button>
  )
}

export function IconCheck() {
  return (
    <svg className="os-icon-check" width="11" height="9" viewBox="0 0 11 9" aria-hidden="true">
      <path d="M1 4.5L4 7.5 10 1.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function IconShield() {
  return (
    <svg width="12" height="13" viewBox="0 0 13 14" aria-hidden="true">
      <path d="M6.5 1L12 3v4c0 3-2.4 5.2-5.5 6C3.4 12.2 1 10 1 7V3z" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

function IconBadge() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3" y="1.5" width="10" height="13" rx="2" fill="none" stroke="#b9adff" strokeWidth="1.5" />
      <circle cx="8" cy="6.5" r="2" fill="#b9adff" />
    </svg>
  )
}
