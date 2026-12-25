import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { FieldLive } from './CardWallpaper'
import { refreshAccount, shortAddress, useAccount } from '../fanbase/account'
import { useGuest, type Found } from '../fanbase/guest'
import SignIn from '../fanbase/SignIn'
import WalletButton from '../fanbase/WalletButton'
import { readXbg } from '../fanbase/xbg'
import HolderCard from './HolderCard'
import { forgeSound, setSoundEnabled, stopForgeSound, useSoundEnabled } from './forgeSound'
import {
  BACKGROUNDS,
  SAMPLE,
  finish,
  forgeCard,
  fmt,
  standing,
  useHolderState,
  type BackgroundId,
  type FinishId,
  type LiveFacts,
  type Provider,
} from './holder'

// Make your card: the holder onboarding, after the McLaren Racing Club forge
// but in XBorg's own terms.
//
// It opens like the OS booting: the screen goes black, the holder record's
// lines tick in, a hairline draws and the stage opens. Beside a graphite
// blank, three steps: sign in with FanBase (the handle lands on the plate as
// it types), prove a wallet with one signature (the weeks held arrive on the
// blank as particles while it reads), and pick a first background from the
// ones already owned. Then the forge: the frame is cut in the holder's
// material, light floods up the card and the weeks come back in date order,
// the number is pressed in digit by digit, the numbers land and it seals.
// The card then drops into the Vault. About five seconds, skippable (Skip,
// Escape or a click). Under reduced motion every beat is a cut. Someone
// without XBG gets Graphite with an empty field. Replay runs the ceremony
// again on the card already made.

type Phase = 'boot' | 'steps' | 'forging' | 'landing'
type Step = 1 | 2 | 3
type Wallet = 'idle' | 'signing' | 'reading' | 'proven'

const LAND_MS = 620

// The ceremony, in milliseconds from the press.
// The McLaren order: the card's planes come apart, the frame is cut and the
// weeks flood the glass while it is open, then the planes slam back into one.
const T = {
  apart: [0, 700] as const,
  cut: [250, 1350] as const,
  wash: [800, 2300] as const,
  slam: [2300, 2680] as const,
  digits: [2900, 2990, 3080, 3170],
  digit: 420,
  stats: [3450, 4050] as const,
  seal: [4250, 4850] as const,
  land: 5100,
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const span = (t: number, [a, b]: readonly [number, number]) => clamp01((t - a) / (b - a))
const outCubic = (x: number) => 1 - (1 - x) ** 3
const inOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2)

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export default function Forge({ replay, onLand, onClose }: { replay: boolean; onLand: () => void; onClose: () => void }) {
  const s = useHolderState()
  const reduce = reducedMotion()
  const root = useRef<HTMLDivElement>(null)
  const fieldLive = useRef<FieldLive>({ reveal: 0, wash: 1, flash: 0 })
  const [phase, setPhase] = useState<Phase>('boot')
  const [step, setStep] = useState<Step>(1)
  const [provider, setProvider] = useState<Provider | null>(replay ? (s.card?.provider ?? null) : null)
  const [handle, setHandle] = useState(replay ? (s.card?.handle ?? '') : '')
  const [wallet, setWallet] = useState<Wallet>(replay ? 'proven' : 'idle')
  const [holder, setHolder] = useState(replay ? Boolean(s.card?.holder) : true)
  const [background, setBackground] = useState<BackgroundId>(replay ? (s.card?.background ?? 'chrome') : 'chrome')
  const [caption, setCaption] = useState('')
  const sound = useSoundEnabled()
  // Someone really signed in, unless they chose to look around with the
  // sample card. Their card uses only what is really known about them.
  const account = useAccount()
  const [sample, setSample] = useState(false)
  const guest = useGuest()
  const [trouble, setTrouble] = useState('')
  const [live, setLive] = useState<LiveFacts | undefined>(replay ? s.card?.live : undefined)
  const me = replay || sample ? null : account.me
  useEffect(() => {
    if (!me || phase !== 'steps') return
    setProvider((p) => p ?? 'google')
    setHandle((h) => h || me.handle.replace(/[^\w.]/g, '').slice(0, 18).toLowerCase() || 'member')
    // A wallet already linked to the account: nothing to connect or sign.
    if (me.held) {
      setLive(me.held)
      setHolder(true)
      fieldLive.current.reveal = 1
      setWallet('proven')
    }
  }, [me, phase])
  const weeksText = useRef<HTMLSpanElement>(null)
  const firstField = useRef<HTMLElement | null>(null)

  // What the card would show for this person, before it is made.
  const preview = useMemo(
    () => standing({ ...s, card: { handle, provider: provider ?? 'discord', holder, background, forgedAt: '', live } }),
    [s, handle, provider, holder, background, live],
  )
  const tier: FinishId = replay
    ? s.equipped
    : holder
      ? ((['violet', 'gold', 'funded', 'steel'] as FinishId[]).find((id) => preview.looks[id].owned) ?? 'graphite')
      : 'graphite'
  const forging = phase === 'forging' || phase === 'landing'
  const showWeeks = forging || wallet === 'reading' || wallet === 'proven'
  const cardStanding = showWeeks ? preview : { ...preview, weeks: 0, stakedWeeks: 0 }

  const setVar = (k: string, v: number) => root.current?.style.setProperty(k, String(v))

  // ---------- Boot ----------
  useEffect(() => {
    if (phase !== 'boot') return
    forgeSound.boot()
    const t = window.setTimeout(() => (replay ? startForge() : setPhase('steps')), 0)
    return () => window.clearTimeout(t)
  }, [phase])

  // Steps: the blank shows no numbers and no member number yet.
  useEffect(() => {
    if (phase === 'boot' || phase === 'steps') {
      setVar('--cut', 1)
      setVar('--apart', 0)
      setVar('--turn', 0)
      setVar('--jolt', 0)
      setVar('--stats', 0)
      setVar('--num', 0)
      setVar('--seal', 0)
      fieldLive.current.wash = 1
      fieldLive.current.flash = 0
    }
    if (phase === 'steps') forgeSound.open()
    if (phase === 'steps') window.setTimeout(() => (firstField.current ?? root.current?.querySelector<HTMLElement>('.os-signin button'))?.focus({ preventScroll: true }), 50)
  }, [phase])

  // ---------- Step 1: the handle types itself onto the plate ----------
  function signIn(p: Provider) {
    setSample(true)
    setProvider(p)
    forgeSound.tick()
    if (reduce) {
      setHandle(SAMPLE.handle)
      return
    }
    let i = 0
    setHandle('')
    const tick = () => {
      i++
      setHandle(SAMPLE.handle.slice(0, i))
      if (i < SAMPLE.handle.length) window.setTimeout(tick, 45)
    }
    window.setTimeout(tick, 220)
  }

  // ---------- Step 2: one signature, then the weeks arrive ----------
  async function realSign(picked?: Found) {
    if (!me) return
    setTrouble('')
    setWallet('signing')
    // Loaded here, so the signing code only arrives when it is needed.
    const w = await import('../fanbase/wallet')
    try {
      const address = await w.proveWallet(me.wallets.map((x) => x.address), picked?.eth)
      const xbg = await readXbg(address).catch(() => null)
      const known = me.wallets.find((x) => x.address.toLowerCase() === address.toLowerCase())
      setLive({
        since: [(known?.createdAt ?? new Date().toISOString()).slice(0, 10), ...(xbg?.since ? [xbg.since] : [])].sort()[0],
        number: String(me.rank ?? 0).padStart(4, '0'),
        wallet: `${address.slice(0, 6)}…${address.slice(-4)}`,
        xbg: xbg?.total ?? null,
        stake: xbg?.staked ? { amount: xbg.staked, since: xbg.since!, months: xbg.months } : null,
        level: me.level,
        shards: me.shards,
      })
      setHolder(true)
      fieldLive.current.reveal = 1
      setWallet('proven')
      void refreshAccount()
    } catch (e) {
      setWallet('idle')
      setTrouble(w.walletError(e))
    }
  }

  function sign(picked?: Found) {
    if (me) return void realSign(picked)
    setWallet('signing')
    fieldLive.current.reveal = 0
    window.setTimeout(
      () => {
        setWallet('reading')
        const total = preview.weeks
        if (reduce) {
          fieldLive.current.reveal = 1
          setWallet('proven')
          return
        }
        const start = performance.now()
        const DUR = 1900
        const run = () => {
          const e = clamp01((performance.now() - start) / DUR)
          fieldLive.current.reveal = outCubic(e)
          if (weeksText.current) weeksText.current.textContent = fmt(Math.round(outCubic(e) * total))
          if (e < 1) requestAnimationFrame(run)
          else setWallet('proven')
        }
        requestAnimationFrame(run)
      },
      reduce ? 0 : 900,
    )
  }

  function noXbg() {
    setHolder(false)
    setWallet('idle')
    fieldLive.current.reveal = 0
    setBackground('mist')
    startForge(false)
  }

  // ---------- The forge ----------
  const raf = useRef(0)
  const skipRef = useRef<() => void>(() => {})

  const startForge = useCallback(
    (asHolder: boolean = holder) => {
      if (!replay) forgeCard({ handle: handle || SAMPLE.handle, provider: provider ?? 'discord', holder: asHolder, background: asHolder ? background : 'mist', live: asHolder ? live : undefined })
      setPhase('forging')
      fieldLive.current = { reveal: 0, wash: 0, flash: 0 }
      const reels = () => Array.from(root.current?.querySelectorAll<HTMLElement>('.hc-front .hc-strip') ?? [])
      const labels = asHolder
        ? [`Cutting the frame in ${finish(tier).name}`, `Your ${fmt(preview.weeks)} weeks, oldest first`, `Pressing No. ${(live?.number ?? (replay ? preview.facts.number : SAMPLE.number))}`, 'Sealed']
        : ['Cutting the frame in Graphite', 'An empty field, ready for your weeks', `Pressing No. ${(live?.number ?? (replay ? preview.facts.number : SAMPLE.number))}`, 'Sealed']
      let said = ''
      const say = (text: string) => {
        if (text !== said) {
          said = text
          setCaption(text)
        }
      }
      // The sound is scored on the audio clock when the forge starts (the
      // digits spin in silence and speak only as each one locks); under
      // reduced motion only the seal is heard.
      let start = 0
      const apply = (t: number) => {
        // The planes part and the card turns side on; it turns slowly while it
        // stands apart, then slams shut (an in back curve, so it gathers first).
        const slam = span(t, T.slam)
        const inBack = 2.4 * slam ** 3 - 1.4 * slam ** 2
        const apart = outCubic(span(t, T.apart)) * (1 - clamp01(inBack))
        setVar('--apart', apart)
        setVar('--turn', (-36 + 12 * span(t, [0, T.slam[0]])) * (1 - inOut(slam)) * outCubic(span(t, T.apart)))
        const dt = t - T.slam[1]
        setVar('--jolt', dt > 0 && dt < 500 ? Math.exp(-dt / 110) * Math.sin(dt / 30) : 0)
        setVar('--cut', outCubic(span(t, T.cut)))
        fieldLive.current.wash = inOut(span(t, T.wash))
        fieldLive.current.reveal = clamp01((t - T.wash[0] - 250) / (T.wash[1] - T.wash[0]))
        setVar('--num', t >= T.digits[0] ? 1 : 0)
        reels().forEach((el, i) => {
          const d = Number(el.style.getPropertyValue('--d') || 0)
          const e = outCubic(span(t, [T.digits[i] ?? T.digits[0], (T.digits[i] ?? T.digits[0]) + T.digit]))
          const pos = (d + (1 - e) * 20) % 10
          el.style.transform = `translateY(${-pos}em)`
        })
        setVar('--stats', outCubic(span(t, T.stats)))
        const sealK = span(t, T.seal)
        setVar('--seal', sealK)
        // A white blow of light when the planes close, then the seal's.
        const blow = dt > 0 && dt < 600 ? Math.exp(-dt / 140) * 0.6 : 0
        fieldLive.current.flash = Math.max(blow, Math.sin(Math.PI * sealK) * 0.55)
        say(t < T.wash[0] ? labels[0] : t < T.digits[0] ? labels[1] : t < T.seal[0] ? labels[2] : labels[3])
      }
      const finishUp = () => {
        cancelAnimationFrame(raf.current)
        // Skipped before the seal: cut the beats still to come and seal at once.
        if (!reduce && performance.now() - start < T.seal[0]) {
          stopForgeSound()
          forgeSound.seal()
        }
        apply(T.land)
        fieldLive.current.flash = 0
        reels().forEach((el) => (el.style.transform = ''))
        setPhase('landing')
      }
      skipRef.current = finishUp
      if (reduce) {
        apply(T.land)
        forgeSound.seal()
        fieldLive.current.flash = 0
        window.setTimeout(finishUp, 700)
        return
      }
      start = performance.now()
      forgeSound.score(
        { cut: T.cut[0], flood: T.wash[0], slam: T.slam[1] - 40, latches: T.digits.map((d) => d + T.digit), seal: T.seal[0] },
        asHolder,
      )
      const loop = () => {
        const t = performance.now() - start
        if (t >= T.land) return finishUp()
        apply(t)
        raf.current = requestAnimationFrame(loop)
      }
      raf.current = requestAnimationFrame(loop)
    },
    [holder, handle, provider, background, replay, tier, preview.weeks, live],
  )

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  // Landing: the Vault opens and the overlay lets go of the card.
  useEffect(() => {
    if (phase !== 'landing') return
    onLand()
    forgeSound.land()
    const t = window.setTimeout(onClose, reduce ? 0 : LAND_MS)
    return () => window.clearTimeout(t)
  }, [phase])

  // Escape: skips the boot or the forge, closes the steps. It never reaches
  // the desktop's own Escape (which closes the window in front).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      if (phase === 'boot') replay ? startForge() : setPhase('steps')
      else if (phase === 'forging') skipRef.current()
      else if (phase === 'steps') onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [phase, replay, startForge, onClose])

  const owned = BACKGROUNDS.filter((b) => preview.looks[b.id].owned)
  const cardFinish: FinishId = forging ? tier : 'graphite'

  return (
    <div
      ref={root}
      className={`vforge is-${phase}`}
      role="dialog"
      aria-modal="true"
      aria-label="Make your holder card"
      style={{ '--tier-lit': finish(tier).lit } as CSSProperties}
      onClick={phase === 'forging' ? () => skipRef.current() : phase === 'boot' ? () => (replay ? startForge() : setPhase('steps')) : undefined}
    >
      <div className="vforge-boot" aria-hidden={phase !== 'boot'}>
        <svg className="vforge-mark" width="22" height="23" viewBox="0 0 19 20" fill="currentColor" aria-hidden="true">
          <path d="M18.54.06c.19-.14.46 0 .46.23V5.1c0 .28-.13.54-.34.7l-4.8 3.67a.83.83 0 0 1-.52.18H5.66a.83.83 0 0 1-.52-.18L.34 5.8A.88.88 0 0 1 0 5.1V.29C0 .05.27-.09.46.06l8.87 6.71c.1.08.24.08.34 0L18.54.06Z" />
          <path d="M18.54 19.94c.19.15.46.01.46-.23V14.9a.88.88 0 0 0-.34-.7l-4.8-3.67a.83.83 0 0 0-.52-.18H5.66a.83.83 0 0 0-.52.18L.34 14.2a.88.88 0 0 0-.34.7v4.81c0 .24.27.38.46.23l8.87-6.71c.1-.08.24-.08.34 0l8.87 6.71Z" />
        </svg>
        <ol className="vforge-lines">
          <li>
            <span>Holder record</span>
            <span>{replay ? `No. ${(live?.number ?? (replay ? preview.facts.number : SAMPLE.number))}` : 'new'}</span>
          </li>
          <li>
            <span>FanBase identity</span>
            <span>{replay ? 'signed in' : 'ready'}</span>
          </li>
          <li>
            <span>Wallet proof</span>
            <span>{replay ? 'proven' : 'waiting'}</span>
          </li>
          <li>
            <span>Card</span>
            <span>{replay ? 'forging' : 'blank'}</span>
          </li>
        </ol>
        <span className="vforge-hair" />
      </div>

      <div className="vforge-stage">
        <div className="vforge-card">
          <HolderCard
            finishId={cardFinish}
            background={background}
            standing={cardStanding}
            handle={handle}
            holder={holder}
            stamps={s.stamps}
            live={fieldLive}
            label={handle ? `Your card, ${handle}` : 'A blank graphite card'}
          />
          <p className="vforge-caption" aria-live="polite">
            {forging ? caption : ''}
          </p>
        </div>

        <div className="vforge-steps" aria-hidden={forging}>
          <ol className="vforge-index" aria-label="Steps">
            {['Sign in', 'Prove a wallet', 'Pick a background'].map((label, i) => (
              <li key={label} className={step === i + 1 ? 'is-on' : step > i + 1 ? 'is-done' : undefined}>
                <span>0{i + 1}</span>
                {label}
              </li>
            ))}
          </ol>

          {step === 1 ? (
            <section className="vforge-step" aria-label="Sign in">
              <h2 className="vforge-title">Sign in with FanBase</h2>
              {me ? (
                <p className="vforge-note">
                  Signed in as {me.handle}. {me.held ? `Your wallet is connected, ${me.held.wallet}.` : `Level ${me.level} in the XBorg community.`}
                </p>
              ) : (
                <div className="vforge-signin">
                  <SignIn to="forge" />
                </div>
              )}
              {provider ? (
                <label className="vforge-field">
                  <span>Handle on your card</span>
                  <input value={handle} maxLength={18} spellCheck={false} onChange={(e) => setHandle(e.target.value.replace(/[^\w.]/g, '').toLowerCase())} />
                </label>
              ) : null}
              <div className="vforge-foot">
                {me || provider ? (
                  <span />
                ) : (
                  <button type="button" className="vv-ghost" onClick={() => signIn('discord')}>
                    Try a sample card
                  </button>
                )}
                {/* Signed out, the one button to press is the way in above. */}
                {provider ? (
                  <button type="button" className="vv-primary" disabled={!handle} onClick={() => setStep(me?.held ? 3 : 2)}>
                    Continue
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="vforge-step" aria-label="Prove a wallet">
              <h2 className="vforge-title">Prove a wallet</h2>
              <p className="vforge-note">One signature. Nothing is sent or spent.</p>
              {trouble ? <p className="vforge-note" role="alert">{trouble}</p> : null}
              <div className="vforge-wallet" aria-live="polite">
                {wallet === 'idle' ? (
                  me && !guest ? (
                    <WalletButton label="Sign with your wallet" busy={false} className="vv-primary" onPick={sign} onNone={setTrouble} />
                  ) : (
                    <button type="button" className="vv-primary" onClick={() => sign()}>
                      {me && guest ? `Sign with ${shortAddress(guest.address)}` : 'Sign with your wallet'}
                    </button>
                  )
                ) : wallet === 'signing' ? (
                  <p className="vforge-status">Waiting for your signature</p>
                ) : (
                  <p className="vforge-status">
                    <span className="vforge-addr">{live?.wallet ?? SAMPLE.wallet}</span>
                    {live ? (
                      <span>{live.xbg === null ? 'Linked. The balance could not be read' : `Linked. ${fmt(live.xbg)} XBG${live.stake ? `, ${fmt(live.stake.amount)} of it staked` : ''}`}</span>
                    ) : (
                    <span>
                      <span ref={weeksText}>{wallet === 'proven' ? fmt(preview.weeks) : '0'}</span> weeks held
                      {wallet === 'proven' ? `, ${preview.stakedWeeks} staked` : ''}
                    </span>
                    )}
                  </p>
                )}
              </div>
              <div className="vforge-foot">
                {wallet === 'idle' ? (
                  <button type="button" className="vv-ghost" onClick={noXbg}>
                    I don't hold XBG yet
                  </button>
                ) : (
                  <span />
                )}
                <button type="button" className="vv-primary" disabled={wallet !== 'proven'} onClick={() => setStep(3)}>
                  Continue
                </button>
              </div>
            </section>
          ) : null}

          {step === 3 ? (
            <section className="vforge-step" aria-label="Pick a background">
              <h2 className="vforge-title">Pick a background</h2>
              <p className="vforge-note">Start with one of these. Streaks, Chomp Run and holding unlock the rest.</p>
              <div className="vforge-bgs" role="radiogroup" aria-label="Background">
                {BACKGROUNDS.map((b) => {
                  const has = owned.includes(b)
                  return (
                    <button
                      key={b.id}
                      ref={b.id === owned[0]?.id ? (el) => void (firstField.current = el) : undefined}
                      type="button"
                      role="radio"
                      aria-checked={background === b.id}
                      disabled={!has}
                      className={`vforge-bg${background === b.id ? ' is-on' : ''}${has ? '' : ' is-locked'}`}
                      onClick={() => setBackground(b.id)}
                    >
                      <span className="vforge-bg-name">{b.name}</span>
                      <span className="vforge-bg-from">{has ? 'Ready' : preview.looks[b.id].tag}</span>
                    </button>
                  )
                })}
              </div>
              <div className="vforge-foot">
                <button type="button" className="vv-ghost" onClick={() => setStep(2)}>
                  Back
                </button>
                <button type="button" className="vv-primary" onClick={() => startForge()}>
                  Forge the card
                </button>
              </div>
            </section>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        className="vforge-sound"
        aria-pressed={sound}
        onClick={(e) => {
          e.stopPropagation()
          setSoundEnabled(!sound)
        }}
      >
        {sound ? 'Sound on' : 'Sound off'}
      </button>
      {phase === 'steps' ? (
        <button type="button" className="vforge-close" aria-label="Close" onClick={onClose}>
          <img src="/os/close.svg" alt="" width={24} height={24} />
        </button>
      ) : null}
      {phase === 'boot' || phase === 'forging' ? (
        <button
          type="button"
          className="vforge-skip"
          onClick={(e) => {
            e.stopPropagation()
            if (phase === 'boot') replay ? startForge() : setPhase('steps')
            else skipRef.current()
          }}
        >
          Skip
        </button>
      ) : null}
    </div>
  )
}
