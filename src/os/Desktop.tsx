import { AnimatePresence, motion } from 'motion/react'
import {
  Fragment,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import type { DockAppId } from '../components/Dock'
import { isStakeScreen, type NavigationSource, type ProductId, type ScreenId } from '../screens'
import type { WalletState } from '../wallet'
import Boot from './Boot'
import ContextMenu, { type MenuItem } from './ContextMenu'
import {
  AboutOsContent,
  ClientsContent,
  FolderContent,
  InfoContent,
  PreferencesContent,
  ProductContent,
  ReadmeContent,
  SecretContent,
} from './Contents'
import { useKonami } from './konami'
import LiveWallpaper from './LiveWallpaper'
import { formatPrice } from './XbgChart'
import { getMarket } from './xbgMarket'
import { APP_INFO, OS_WALLPAPERS, STAKE_PAGE, XBG_CHART_URL, XBG_CONTRACTS, osProduct, type OsWallpaper } from './data'
import MessagesApp from './MessagesApp'
import MenuBar from './MenuBar'
import WallpaperWave from './WallpaperWave'
import ClickCombo from './ClickCombo'
import PackSeason, { SEASON_DAYS, type PackDemo } from './pack/PackSeason'
import DesktopIcon, { PACK_ICONS, isPack, type DesktopItemKind, type PackKind } from './DesktopIcon'
import MissionControl from './MissionControl'
import Notifications from './Notifications'
import OsDock from './OsDock'
import OsWindow, { type OsWindowOrigin } from './OsWindow'
import XbgWidget from './XbgWidget'
import ChompRun from './ChompRun'
import ChompIcon, { ChompFace } from './chomp/ChompIcon'
import { clearBack, startAccount, useAccount } from './fanbase/account'
import Forge from './vault/Forge'
import { LIVE_SEASON } from './vault/perks'
import StakeContent from './stake/StakeContent'
import { STAKE_TABS, type StakeTab } from './stake/StakeTabs'
import Tabs from './Tabs'
import { useApexWatch } from './apex/apex'
import { useFire, useLit, usePlated } from './apex/lit'
import Fire from './apex/Fire'
import Ignition from './apex/Ignition'
import SeasonContent from './vault/SeasonContent'
import Notch from './vault/Notch'
import QuestsContent from './vault/QuestsContent'
import VaultContent, { VaultTabs, type VaultTab } from './vault/VaultContent'
import UnlocksContent from './vault/UnlocksContent'
import VaultIcon from './vault/VaultIcon'
import { finish, resetHolder, useHolderState, wear, worn, type StampId } from './vault/holder'
import { resetQuests, track, type ChapterId, type QuestGo } from './vault/quests'
import type { Look, Track } from './vault/ladder'
import './os.css'
import './vault/vault.css'
import './vault/quests.css'

const Cursor3D = lazy(() => import('./Cursor3D'))

type AppWin = 'stake' | 'earn' | 'prefs' | 'chat' | 'about' | 'vault'
type InfoWin = `info-${string}`
type WinId = ProductId | DesktopItemKind | AppWin | InfoWin
type OpenWin = { id: WinId; origin: OsWindowOrigin; cascade: number }

const PRODUCT_IDS: ProductId[] = ['propr', 'fanbase', 'trigr']
const isProduct = (id: string): id is ProductId => (PRODUCT_IDS as string[]).includes(id)
const isDesktopItem = (id: string): id is DesktopItemKind =>
  id === 'readme' || id === 'docs' || id === 'changelog' || id === 'secret' || id === 'chomp' || isPack(id)
const isInfo = (id: string): id is InfoWin => id.startsWith('info-')

// The left column stays clear of the dock, which reaches over it on small
// laptops: it moves up as the screen gets shorter, but not into the notifications.
const CLIENTS_TOP = 'max(380px, min(558px, 100% - 266px))'

// Two ways to open a season pack, side by side so the team can pick one. The
// rewards inside are samples. Turn off before launch.
const PACK_TRIAL = true
const PackOpening = lazy(() => import('./pack/PackOpening'))

const ICONS: {
  kind: DesktopItemKind
  label: string
  position: CSSProperties
}[] = [
  { kind: 'docs', label: 'Clients', position: { left: 82, top: CLIENTS_TOP } },
  // Above Clients, in the column the Messages window leaves free.
  { kind: 'chomp', label: 'do_not_delete', position: { left: 82, top: `${CLIENTS_TOP} - 154px` } },
  {
    kind: 'readme',
    label: 'about_us.txt',
    // Lower on short screens, which keeps it clear of the packs.
    position: { right: 81, bottom: PACK_TRIAL ? 'clamp(84px, 100% - 667px, 143px)' : 143 },
  },
  ...(PACK_TRIAL
    ? [
        { kind: 'pack-tear' as const, label: 'tear_me.pack', position: { right: 174, top: 346 } },
        { kind: 'pack-heat' as const, label: 'hold_me.pack', position: { right: 34, top: 346 } },
      ]
    : []),
]
// Shown with "Show Hidden Files" in the desktop's right click menu.
const SECRET_ICON = {
  kind: 'secret' as const,
  label: '.secret',
  position: (PACK_TRIAL ? { right: 240, bottom: 143 } : { right: 81, bottom: 282 }) as CSSProperties,
}

// Deep links: ?open=propr opens that window. Copy Link writes these.
const OPEN_PARAM: Record<string, WinId> = {
  propr: 'propr',
  fanbase: 'fanbase',
  trigr: 'trigr',
  stake: 'stake',
  messages: 'chat',
  about: 'readme',
  clients: 'docs',
  preferences: 'prefs',
  secret: 'secret',
  vault: 'vault',
  chomp: 'chomp',
  ...(PACK_TRIAL ? { 'pack-tear': 'pack-tear' as const, 'pack-heat': 'pack-heat' as const } : {}),
  // Quests, Season 20 and drops live in the Vault; these land on their tab.
  quests: 'vault',
  unlocks: 'vault',
  season: 'vault',
  drop: 'vault',
}
const paramFor = (id: string) => Object.keys(OPEN_PARAM).find((k) => OPEN_PARAM[k] === id) ?? id

const NAMES: Record<string, string> = {
  propr: 'Propr',
  fanbase: 'FanBase',
  trigr: 'Trigr',
  stake: 'Stake',
  chat: 'Messages',
  readme: 'about_us.txt',
  docs: 'Clients',
  secret: '.secret',
  vault: 'Vault',
  chomp: 'do_not_delete',
  'pack-tear': 'tear_me.pack',
  'pack-heat': 'hold_me.pack',
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  }
}

// Chomp Run is hidden. Its folder looks empty and asks not to be deleted, so the
// way in is to try: he puts up with it twice. Found once, it opens like the rest.
const FOUND = 'xborg-os-chomp-found'
function chompFound() {
  try {
    return window.localStorage.getItem(FOUND) === '1' || Number(window.localStorage.getItem('xborg-os-chomp')) > 0
  } catch {
    return false
  }
}
// What the other files say to the Bin.
const KEEPS: Partial<Record<DesktopItemKind, string>> = {
  readme: 'We would rather keep this one',
  docs: 'The clients would notice',
  secret: 'Nice try',
  'pack-tear': 'Open it first',
  'pack-heat': 'Open it first',
}

const WINDOW_META: Record<Exclude<DesktopItemKind, PackKind>, { title: string; width: number; top?: number }> = {
  readme: { title: 'about_us.txt', width: 760, top: 150 },
  docs: { title: 'Clients', width: 760, top: 120 },
  changelog: { title: 'Changelog', width: 560 },
  secret: { title: '.secret', width: 420, top: 260 },
  chomp: { title: 'Chomp Run', width: 752, top: 170 },
}

// Where a window grows from: its dock tile, or its desktop icon.
const WALLPAPER_KEY = 'xborg-os-wallpaper'

function savedWallpaper(): string {
  try {
    const id = window.localStorage.getItem(WALLPAPER_KEY)
    if (id && OS_WALLPAPERS.some((w) => w.id === id)) return id
  } catch {
    // Storage blocked: use the default.
  }
  return OS_WALLPAPERS[0].id
}

function originOf(id: WinId): OsWindowOrigin {
  const el = isDesktopItem(id)
    ? document.querySelector<HTMLElement>(`[data-desktop-item="${id}"]`)
    : id === 'prefs'
      ? document.querySelector<HTMLElement>('.os-menubar-logo')
      : document.querySelector<HTMLElement>(`[data-dock="${id}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
}

// Whether this person has said "skip for now" to making a card.
const SKIPPED = 'xborg-os-card-skipped'
function skippedCard(userId: string, now?: boolean): boolean {
  try {
    if (now) window.localStorage.setItem(SKIPPED, userId)
    if (now === false) window.localStorage.removeItem(SKIPPED)
    return window.localStorage.getItem(SKIPPED) === userId
  } catch {
    return false
  }
}

// MOCK, not built: the pack opening, on the dev server with ?pack=tear, heat or quiet.
const PackMock = import.meta.env.DEV && new URLSearchParams(window.location.search).has('pack') ? lazy(() => import('./pack/PackMock')) : null
const PackInline = PackMock ? lazy(() => import('./pack/PackInline')) : Fragment

export default function Desktop({
  screen,
  wallet,
  onGo,
}: {
  screen: ScreenId
  navigationSource?: NavigationSource
  wallet: WalletState
  onGo: (id: ScreenId) => void
  onConnectWallet?: () => void
  onResetDemo?: () => void
}) {
  // Messages is already open when the desktop appears, on every screen size.
  const [windows, setWindows] = useState<OpenWin[]>([{ id: 'chat', origin: null, cascade: 0 }])
  const [mission, setMission] = useState(false)
  const [selected, setSelected] = useState<DesktopItemKind | null>(null)
  const [pack, setPack] = useState<PackKind | null>(null)
  const [found, setFound] = useState(chompFound)
  const pokes = useRef(0)
  // The packs start ready to open. The explainer between them moves the season.
  const [packDay, setPackDay] = useState(SEASON_DAYS)
  // Who opens it is whoever the wallet says, until the explainer says otherwise.
  const [packAs, setPackAs] = useState<PackDemo | null>(null)
  const lit = useLit()
  const plated = usePlated()
  const packDemo: PackDemo = packAs ?? { who: lit ? 'prometheus' : plated ? 'chestplate' : 'holder', best: null }
  const [moved, setMoved] = useState<Record<string, { x: number; y: number }>>({})
  const [wallpaper, setWallpaper] = useState(savedWallpaper)
  const stakeOpen = isStakeScreen(screen)
  const paper = OS_WALLPAPERS.find((w) => w.id === wallpaper) ?? OS_WALLPAPERS[0]
  const [booted, setBooted] = useState(false)
  const [menu, setMenu] = useState<{
    x: number
    y: number
    items: MenuItem[]
  } | null>(null)
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null)
  const [showHidden, setShowHidden] = useState(false)
  const [tidying, setTidying] = useState(false)
  const [notifKey, setNotifKey] = useState(0)
  const [crt, setCrt] = useState(false)
  const closeMenu = useCallback(() => setMenu(null), [])
  // The holder layer: the forge overlay, and what the Vault should do when it
  // next opens (the card dropping in, or turning over for a new stamp).
  const holder = useHolderState()
  const [forge, setForge] = useState<{ replay: boolean } | null>(null)
  const [vaultFx, setVaultFx] = useState<{ n: number; arrive: boolean; back: boolean; pressed: StampId | null }>({
    n: 0,
    arrive: false,
    back: false,
    pressed: null,
  })
  useEffect(() => {
    if (!vaultFx.arrive && !vaultFx.pressed) return
    const t = window.setTimeout(() => setVaultFx((fx) => ({ ...fx, arrive: false, pressed: null })), 1800)
    return () => window.clearTimeout(t)
  }, [vaultFx])

  // The Vault holds the quests and the card, one tab each. It opens on the
  // quests unless the card has something to show.
  const [vaultTab, setVaultTab] = useState<VaultTab>('quests')
  const [stakeTab, setStakeTab] = useState<StakeTab>('pledge')
  function openVault(fx: { arrive?: boolean; back?: boolean; pressed?: StampId | null; tab?: VaultTab } = {}) {
    const forCard = Boolean(fx.arrive || fx.back || fx.pressed)
    if (forCard) setVaultFx((cur) => ({ n: cur.n + 1, arrive: Boolean(fx.arrive), back: Boolean(fx.back), pressed: fx.pressed ?? null }))
    setVaultTab(fx.tab ?? (forCard ? 'card' : 'quests'))
    openWindow('vault')
  }

  // The Unlocks tab: a look goes to the card, a track to where it is earned. One
  // they own is put on; one they do not is tried on.
  function showLook(id: Look) {
    wear(id)
    setTryOn(id)
    setVaultFx((cur) => ({ ...cur, n: cur.n + 1, arrive: false, back: false, pressed: null }))
    setVaultTab('card')
  }
  // Linking a wallet happens in the season's list. Only someone signed out needs
  // the bigger flow, which signs them in first.
  const [linking, setLinking] = useState(0)
  function goLink() {
    if (!account.me) return setForge({ replay: false })
    setLinking((n) => n + 1)
    openVault({ tab: 'season' })
  }
  function trackGo(go: Track['go'] | 'community') {
    if (go === 'chomp') found ? openWindow('chomp') : say('Chomp is hiding. One file really wants to be left alone.')
    else if (go === 'season') setVaultTab('season')
    else if (go === 'wallet') holder.card?.holder ? setVaultTab('card') : goLink()
    else {
      setQuestStart(go)
      setQuestN((k) => k + 1)
      setVaultTab('quests')
    }
  }

  // Where a quest row takes you: the window, the forge, or the dock's search.
  function questGo(go: QuestGo) {
    if (go === 'vault') openVault({ tab: 'card' })
    else if (go === 'season') openVault({ tab: 'season' })
    else if (go === 'wallet') goLink()
    else if (go === 'forge') setForge({ replay: Boolean(holder.card) })
    else if (go === 'mission') setMission(true)
    else if (go === 'ask') {
      // After this click settles, so the search does not close on it.
      window.setTimeout(() => document.querySelector<HTMLInputElement>('.os-search-field input')?.focus(), 0)
    } else openWindow(go)
  }

  // Each Vault tab counts as opening it, for the quests that ask for one.
  const vaultOpen = windows.some((w) => w.id === 'vault')
  useEffect(() => {
    if (vaultOpen) track(`open:${vaultTab}`)
    // Asked once: coming back to the season later asks nothing.
    if (!vaultOpen || vaultTab !== 'season') setLinking(0)
  }, [vaultOpen, vaultTab])

  useEffect(() => {
    if (showHidden) track('hidden')
  }, [showHidden])
  useEffect(() => {
    if (mission) track('mission')
  }, [mission])

  function say(text: string) {
    setToast((t) => ({ text, n: (t?.n ?? 0) + 1 }))
  }
  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 1800)
    return () => window.clearTimeout(t)
  }, [toast])

  // Konami code: the whole OS turns into a green phosphor CRT, and back.
  useKonami(() => {
    track('konami')
    setCrt((on) => {
      say(on ? 'CRT mode off' : 'CRT mode on')
      return !on
    })
  })

  function chooseWallpaper(w: OsWallpaper) {
    if (w.id !== wallpaper) track('wallpaper')
    setWallpaper(w.id)
    try {
      window.localStorage.setItem(WALLPAPER_KEY, w.id)
    } catch {
      // Not remembered, still applied.
    }
  }

  function openWindow(id: WinId) {
    setMission(false)
    track(`open:${id}`)
    // A pack takes the whole screen instead of a window.
    if (isPack(id)) {
      if (packDay < SEASON_DAYS) say('Locked until the season ends')
      else setPack(id)
      return
    }
    setWindows((list) => {
      const existing = list.find((w) => w.id === id)
      const rest = list.filter((w) => w.id !== id)
      return [...rest, existing ?? { id, origin: originOf(id), cascade: rest.length % 6 }]
    })
  }

  function closeWindow(id: WinId) {
    if (id === 'stake' && stakeOpen) onGo('workspace')
    else setWindows((list) => list.filter((w) => w.id !== id))
  }

  function focusWindow(id: WinId) {
    setWindows((list) => {
      const win = list.find((w) => w.id === id)
      // A window still animating out can take a click after it has left the list.
      if (!win || list[list.length - 1] === win) return list
      return [...list.filter((w) => w !== win), win]
    })
  }

  // The live season, on the pledge.
  function openStake() {
    setStakeTab('pledge')
    openWindow('stake')
  }

  function openApp(id: DockAppId) {
    if (id === 'stake') openStake()
    else if (id !== 'earn') openWindow(id)
  }

  // Dock: a click opens the app, brings it to the front if another window
  // covers it, and closes it when it is already the window in front.
  function toggleWindow(id: WinId, open: () => void) {
    const top = windows[windows.length - 1]?.id
    if (top === id && !mission) closeWindow(id)
    else open()
  }
  function toggleApp(id: DockAppId) {
    toggleWindow(id, () => openApp(id))
  }

  // The FanBase account: finishes a sign in on the way back from the provider,
  // then reopens what the visitor left.
  const account = useAccount()
  // Prometheus holders: the moment, then a desktop on fire.
  const apexOn = useFire()
  const apex = useApexWatch(booted && !forge)
  const [questStart, setQuestStart] = useState<ChapterId | 'community'>('today')
  // A look picked in Unlocks, shown on the card until the card is next opened.
  const [tryOn, setTryOn] = useState<Look | null>(null)
  const [questN, setQuestN] = useState(0)
  function openCommunity() {
    setQuestStart('community')
    setQuestN((n) => n + 1)
    openVault({ tab: 'quests' })
  }
  useEffect(() => void startAccount(), [])
  useEffect(() => {
    if (!booted || !account.back || account.status === 'loading') return
    // Someone whose card is already here goes straight to it.
    if (account.back !== 'quests') {
      if (!account.me) {
        if (account.back === 'forge') setForge({ replay: false })
      } else if (holder.card) openVault({ tab: 'card' })
      else setForge({ replay: false })
    } else {
      setQuestStart('community')
      setVaultTab('quests')
      openWindow('vault')
    }
    clearBack()
  }, [booted, account.back, account.status])

  // Signing in for the first time goes straight on to making a card. Skipped, it
  // does not ask again. Never when the account could not say whether there is
  // one already, so a saved card is not made over.
  const newcomer = account.status === 'in' && account.cardRead && !holder.card ? (account.me?.userId ?? '') : ''
  useEffect(() => {
    if (!booted || !newcomer || skippedCard(newcomer)) return
    const t = window.setTimeout(() => setForge((f) => f ?? { replay: false }), 500)
    return () => window.clearTimeout(t)
  }, [booted, newcomer])

  // ?open=propr (from Copy Link) opens that window once the desktop is up.
  useEffect(() => {
    if (!booted) return
    const want = new URLSearchParams(window.location.search).get('open')
    const id = want ? OPEN_PARAM[want.toLowerCase()] : undefined
    if (new URLSearchParams(window.location.search).get('forge') === '1') setForge({ replay: false })
    if (!id) return
    if (id === 'secret') setShowHidden(true)
    const tab = ({ quests: 'quests', unlocks: 'unlocks', season: 'season', drop: 'unlocks' } as Record<string, VaultTab>)[want?.toLowerCase() ?? '']
    if (tab) setVaultTab(tab)
    openWindow(id)
  }, [booted])

  // Shift+R resets the holder demo (the card, finishes, stamps and skipped days).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.key.toLowerCase() !== 'r') return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      skippedCard('', false)
      resetHolder()
      resetQuests()
      setForge(null)
      // Chomp goes back to sleep, so he can be found again.
      window.localStorage.removeItem(FOUND)
      pokes.current = 0
      setFound(false)
      say('Holder demo reset')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Review links such as #propr open that window on the desktop.
  useEffect(() => {
    if (isProduct(screen)) openWindow(screen)
  }, [screen])

  // Links such as #stake open that window too.
  useEffect(() => {
    for (const [id, open] of [['stake', stakeOpen]] as const) {
      setWindows((list) => {
        const has = list.some((w) => w.id === id)
        if (open && !has) return [...list, { id, origin: originOf(id), cascade: list.length % 6 }]
        if (!open && has) return list.filter((w) => w.id !== id)
        return list
      })
    }
  }, [stakeOpen])

  // Escape closes All apps first, then the window in front.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || menu) return
      if (document.querySelector('.portal-modal-backdrop')) return
      if (mission) setMission(false)
      else if (windows.length) closeWindow(windows[windows.length - 1].id)
      else setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const running = windows
    .map((w) => w.id)
    .filter((id): id is DockAppId => id === 'propr' || id === 'fanbase' || id === 'trigr' || id === 'stake')
  const frontId = windows[windows.length - 1]?.id

  // ---------- Right click menus ----------

  const folder = () => document.querySelector<HTMLElement>('[data-desktop-item="chomp"]')
  function shakeFolder(far: number) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    folder()?.firstElementChild?.animate(
      [0, -1, 1, -0.7, 0.6, -0.3, 0].map((k) => ({ transform: `translateX(${k * far}px) rotate(${k * far * 0.4}deg)` })),
      { duration: 420, easing: 'ease-out' },
    )
  }
  function toBin(id: string) {
    if (id !== 'chomp') return say(KEEPS[id as DesktopItemKind] ?? 'That one stays')
    if (found) return say('He lives here now')
    pokes.current += 1
    shakeFolder(pokes.current * 5)
    if (pokes.current === 1) return say('It says do not delete')
    folder()?.dispatchEvent(new Event('chomp-peek'))
    if (pokes.current === 2) return say('Something in there moved')
    say('You woke him up')
    setFound(true)
    try {
      window.localStorage.setItem(FOUND, '1')
    } catch {
      // Not remembered: he can be found again.
    }
    window.setTimeout(() => openWindow('chomp'), 1300)
  }

  function openTarget(id: string) {
    if (id === 'stake') openStake()
    else if (id === 'chomp' && !found) {
      shakeFolder(3)
      say('This folder is empty. Please do not delete it.')
    }
    else openWindow(id as WinId)
  }

  async function copyLink(id: string) {
    const url = `${window.location.origin}${window.location.pathname}?open=${paramFor(id)}`
    say((await copyText(url)) ? 'Link copied' : 'Could not copy the link')
  }

  function cleanUp() {
    setTidying(true)
    setMoved({})
    setNotifKey((k) => k + 1)
    window.setTimeout(() => setTidying(false), 700)
  }

  function itemMenu(id: string): MenuItem[] {
    return [
      { label: 'Open', shortcut: '⌘O', onSelect: () => openTarget(id) },
      {
        label: 'Get Info',
        shortcut: '⌘I',
        onSelect: () => openWindow(`info-${id}`),
      },
      { type: 'separator' },
      // A link would give the hiding place away.
      ...(id === 'chomp' && !found ? [] : [{ label: 'Copy Link', shortcut: '⌘C', onSelect: () => copyLink(id) }]),
      ...(isDesktopItem(id) ? [{ label: 'Move to Bin', shortcut: '⌫', onSelect: () => toBin(id) }] : []),
    ]
  }

  function desktopMenu(): MenuItem[] {
    return [
      {
        label: 'Change Wallpaper',
        submenu: OS_WALLPAPERS.map((w) => ({
          label: w.name,
          checked: w.id === paper.id,
          onSelect: () => chooseWallpaper(w),
        })),
      },
      { label: 'Clean Up', onSelect: cleanUp },
      { type: 'separator' },
      {
        label: 'Get Info',
        shortcut: '⌘I',
        onSelect: () => openWindow('about'),
      },
      {
        label: showHidden ? 'Hide Hidden Files' : 'Show Hidden Files',
        shortcut: '⇧⌘.',
        onSelect: () => setShowHidden((v) => !v),
      },
    ]
  }

  function widgetMenu(): MenuItem[] {
    const price = getMarket().quote.price
    return [
      {
        label: 'Copy Price',
        shortcut: '⌘C',
        disabled: price === null,
        onSelect: async () => {
          if (price !== null) say((await copyText(formatPrice(price))) ? `Copied ${formatPrice(price)}` : 'Could not copy')
        },
      },
      {
        label: 'Copy Contract Address',
        submenu: XBG_CONTRACTS.map((c) => ({
          label: c.network,
          onSelect: async () => say((await copyText(c.address)) ? `${c.network} address copied` : 'Could not copy'),
        })),
      },
      {
        label: 'Open Chart',
        shortcut: '⌘O',
        onSelect: () => window.open(XBG_CHART_URL, '_blank', 'noopener'),
      },
      { type: 'separator' },
      { label: 'Stake', onSelect: openStake },
    ]
  }

  // Which menu belongs where the visitor right clicked (or long pressed).
  function menuFor(target: Element): MenuItem[] | null {
    if (target.closest('.os-ctx')) return null
    const icon = target.closest<HTMLElement>('[data-desktop-item]')
    if (icon) {
      const kind = icon.dataset.desktopItem as DesktopItemKind
      setSelected(kind)
      return itemMenu(kind)
    }
    const dock = target.closest<HTMLElement>('[data-dock]')
    if (dock) {
      const id = dock.dataset.dock!
      if (id === 'all') return [{ label: 'Show All Apps', onSelect: () => setMission(true) }]
      return itemMenu(id)
    }
    if (target.closest('.os-widget')) return widgetMenu()
    if (target.closest('.os-win, .os-menubar, .os-dock, .os-notifs, .os-mc, .os-boot, .vforge')) return null
    track('context')
    return desktopMenu()
  }

  function onContextMenu(e: ReactMouseEvent) {
    // Android fires contextmenu after our own long press: keep one menu.
    if (performance.now() - longPress.current.fired < 800) {
      e.preventDefault()
      return
    }
    const items = menuFor(e.target as Element)
    if (!items) return
    e.preventDefault()
    setMenu({ x: e.clientX, y: e.clientY, items })
  }

  // Touch screens: a long press opens the same menus.
  const longPress = useRef<{
    timer: number
    x: number
    y: number
    fired: number
  }>({ timer: 0, x: 0, y: 0, fired: -1e9 })
  function onTouchDown(e: ReactPointerEvent) {
    if (e.pointerType !== 'touch') return
    const lp = longPress.current
    window.clearTimeout(lp.timer)
    lp.x = e.clientX
    lp.y = e.clientY
    const target = e.target as Element
    lp.timer = window.setTimeout(() => {
      const items = menuFor(target)
      if (!items) return
      lp.fired = performance.now()
      navigator.vibrate?.(10)
      setMenu({ x: lp.x, y: lp.y, items })
    }, 520)
  }
  function onTouchMove(e: ReactPointerEvent) {
    const lp = longPress.current
    if (e.pointerType === 'touch' && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) window.clearTimeout(lp.timer)
  }
  function onTouchEnd() {
    window.clearTimeout(longPress.current.timer)
  }

  // Keyboard: ⌘I Get Info, ⌘O and ⌘C on a selected icon, ⇧⌘. hidden files.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || menu) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      const key = e.key.toLowerCase()
      if (key === 'i' && !e.shiftKey) {
        // Get Info: the selected icon, else the OS itself.
        e.preventDefault()
        openWindow(selected ? `info-${selected}` : 'about')
      } else if (key === 'o' && selected && !e.shiftKey) {
        e.preventDefault()
        openTarget(selected)
      } else if (key === 'c' && selected && !e.shiftKey && !window.getSelection()?.toString()) {
        e.preventDefault()
        copyLink(selected)
      } else if (e.shiftKey && (e.key === '.' || e.key === '>')) {
        e.preventDefault()
        setShowHidden((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function renderWindow(w: OpenWin, i: number) {
    const common = {
      id: w.id,
      z: 10 + i,
      front: w.id === frontId && !mission,
      origin: w.origin,
      cascade: w.cascade,
      onFocus: () => focusWindow(w.id),
      onClose: () => closeWindow(w.id),
    }
    if (isProduct(w.id)) {
      const p = osProduct(w.id)
      return (
        <OsWindow
          key={w.id}
          {...common}
          title={p.name}
          icon={<img src={p.icon} alt="" width={32} height={32} />}
          width={1050}
          top={277}
          className="os-win-product"
        >
          <ProductContent product={p} />
        </OsWindow>
      )
    }
    if (w.id === 'stake') {
      return (
        <OsWindow
          key={w.id}
          {...common}
          title="Stake"
          icon={
            <span className="os-win-tile">
              <img src="/os/stake-icon.svg" alt="" width={14} height={15} />
            </span>
          }
          width={860}
          height={660}
          className="os-win-app os-win-stake is-native"
          accessory={
            <>
            <Tabs name="Stake" tabs={STAKE_TABS} tab={stakeTab} onTab={setStakeTab} />
            <a
              className="os-win-btn os-win-open-out"
              href={STAKE_PAGE}
              target="_blank"
              rel="noreferrer"
              aria-label="Open Stake in a new tab"
              title="Open in a new tab"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#fff"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M8 16 16 8" />
                <path d="M9 8h7v7" />
              </svg>
            </a>
            </>
          }
        >
          <div className="vt-panel st-panel" role="tabpanel" id="stake-panel" aria-labelledby={`stake-tab-${stakeTab}`}>
            <StakeContent tab={stakeTab} onTab={setStakeTab} onQuests={openCommunity} />
          </div>
        </OsWindow>
      )
    }
    if (w.id === 'chat') {
      return (
        <OsWindow
          key={w.id}
          {...common}
          title="Messages"
          icon={
            // Same tile as the dock icon: dark glass, white bubble.
            <span className="os-win-tile">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
                <path d="M12 3C6.48 3 2 6.94 2 11.8c0 2.47 1.17 4.7 3.05 6.3L4.3 21.4a.5.5 0 0 0 .7.56l3.9-1.8c.98.25 2.02.38 3.1.38 5.52 0 10-3.94 10-8.8S17.52 3 12 3Z" />
              </svg>
            </span>
          }
          width={640}
          height={580}
          top={170}
          className="os-win-app os-win-chat"
        >
          <MessagesApp onOpenApp={openApp} />
        </OsWindow>
      )
    }
    if (w.id === 'vault') {
      return (
        <OsWindow
          key={w.id}
          {...common}
          title="Vault"
          icon={
            <span className="os-win-tile os-vault-tile">
              <VaultIcon size={19} />
            </span>
          }
          width={860}
          height={660}
          className={`os-win-app os-win-vault is-${vaultTab}`}
          accessory={
            <>
              <VaultTabs
                tab={vaultTab}
                onTab={(t) => {
                  setTryOn(null)
                  setQuestStart('today')
                  setVaultTab(t)
                }}
              />
              <span className="os-demo-badge">Draft numbers</span>
            </>
          }
        >
          <div className="vt-panel" role="tabpanel" id="vault-panel" aria-labelledby={`vault-tab-${vaultTab}`}>
            {vaultTab === 'card' ? (
              <VaultContent
                key={vaultFx.n}
                arrive={vaultFx.arrive}
                showBack={vaultFx.back}
                pressed={vaultFx.pressed}
                onForge={() => setForge({ replay: Boolean(holder.card) })}
                onUnlocks={() => setVaultTab('unlocks')}
                tryOn={tryOn}
              />
            ) : vaultTab === 'unlocks' ? (
              <UnlocksContent onTry={showLook} onGo={trackGo} />
            ) : vaultTab === 'season' ? (
              <PackInline>
                <SeasonContent key={linking} linking={linking > 0} onStake={openStake} onSignIn={() => setForge({ replay: false })} onQuests={() => trackGo('community')} />
              </PackInline>
            ) : (
              <QuestsContent key={`${questStart}${questN}`} start={questStart} onGo={questGo} />
            )}
          </div>
        </OsWindow>
      )
    }
    if (w.id === 'about') {
      return (
        <OsWindow
          key={w.id}
          {...common}
          title="About this OS"
          noFull
          icon={<XMark />}
          width={420}
          top={150}
          className="os-win-app os-win-info"
        >
          <AboutOsContent />
        </OsWindow>
      )
    }
    if (isInfo(w.id)) {
      const target = w.id.slice(5)
      const hiding = target === 'chomp' && !found
      const info = hiding ? { kind: 'Folder', rows: [{ label: 'Contents', value: 'Empty' }, { label: 'Note', value: 'Do not delete' }] } : APP_INFO[target]
      const icon = (size: number) => (hiding ? <img src="/os/folder-front.svg" alt="" width={size} height={size} /> : iconFor(target, size))
      return (
        <OsWindow
          key={w.id}
          {...common}
          title={`${NAMES[target] ?? target} Info`}
          icon={icon(32)}
          width={440}
          top={160}
          className="os-win-app os-win-info"
        >
          <InfoContent icon={icon(48)} name={NAMES[target] ?? target} kind={info?.kind ?? ''} rows={info?.rows ?? []} />
        </OsWindow>
      )
    }
    if (w.id === 'prefs') {
      return (
        <OsWindow
          key={w.id}
          {...common}
          title="Preferences"
          icon={
            <span className="os-win-tile">
              <img src="/os/stake-icon.svg" alt="" width={14} height={15} />
            </span>
          }
          width={640}
          className="os-win-app os-win-prefs"
        >
          <PreferencesContent value={paper.id} onChange={chooseWallpaper} />
        </OsWindow>
      )
    }
    if (w.id === 'earn' || isPack(w.id)) return null
    const meta = WINDOW_META[w.id]
    if (w.id === 'chomp') {
      return (
        <OsWindow
          key={w.id}
          {...common}
          title={meta.title}
          icon={<ChompFace size={30} className="os-win-chomp-icon" />}
          width={meta.width}
          top={meta.top}
          className="os-win-app os-win-chomp"
        >
          <ChompRun active={common.front} />
        </OsWindow>
      )
    }
    return (
      <OsWindow
        key={w.id}
        {...common}
        title={meta.title}
        icon={
          w.id === 'readme' || w.id === 'secret' ? (
            <img src="/os/readme-title-icon.svg" alt="" width={40} height={48} className="os-win-file-icon" />
          ) : (
            <img src="/os/folder-front.svg" alt="" width={32} height={16} className="os-win-folder-icon" />
          )
        }
        width={meta.width}
        top={meta.top}
      >
        {w.id === 'readme' ? (
          <ReadmeContent />
        ) : w.id === 'docs' ? (
          <ClientsContent />
        ) : w.id === 'secret' ? (
          <SecretContent />
        ) : (
          <FolderContent />
        )}
      </OsWindow>
    )
  }

  const icons = showHidden ? [...ICONS, SECRET_ICON] : ICONS
  const live = paper.id === 'live'

  return (
    <div
      className={`os${crt ? ' is-crt' : ''}${tidying ? ' is-tidying' : ''}`}
      onPointerDown={(e) => {
        // A click anywhere but on a desktop icon clears the selection.
        if (!(e.target as Element).closest('.os-icon')) setSelected(null)
        onTouchDown(e)
      }}
      onPointerMove={onTouchMove}
      onPointerUp={onTouchEnd}
      onPointerCancel={onTouchEnd}
      onClickCapture={(e) => {
        // The tap that ends a long press must not also open what is under it.
        if (performance.now() - longPress.current.fired < 700) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
      onContextMenu={onContextMenu}
    >
      {/* Changing wallpaper: the new one fades in over the old one, which
          stays put until it is covered. */}
      <AnimatePresence initial={false}>
        <motion.div
          key={paper.id}
          className={`os-wallpaper${live ? ' is-live' : ''}`}
          aria-hidden="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, zIndex: 1 }}
          exit={{ opacity: 0.99, zIndex: 0, transition: { duration: 0.7 } }}
          transition={{ duration: 0.6, ease: [0.4, 0, 0.2, 1] }}
          style={
            live
              ? undefined
              : ({
                  '--os-wallpaper': `url('${paper.src}')`,
                  '--os-wallpaper-small': `url('${paper.small}')`,
                  '--os-wallpaper-opacity': paper.opacity,
                } as CSSProperties)
          }
        >
          {live ? <LiveWallpaper /> : <WallpaperWave src={paper.src} small={paper.small} opacity={paper.opacity} />}
        </motion.div>
      </AnimatePresence>
      {apexOn ? (
        <div className="apex-wall">
          <Fire height={0.3} calm />
        </div>
      ) : null}
      {apex.due ? <Ignition onDone={apex.done} /> : null}
      <div
        className={`os-tint-wash${holder.card ? ' is-on' : ''}`}
        aria-hidden="true"
        style={{ '--tint': finish(worn(holder)).lit } as CSSProperties}
      />
      <div
        className={`os-tint${holder.card ? ' is-on' : ''}`}
        aria-hidden="true"
        style={{ '--tint': finish(worn(holder)).lit } as CSSProperties}
      />
      <h1 className="sr-only">XBorg</h1>

      {booted ? (
        <>
          <MenuBar
            onOpenApp={openApp}
            onAbout={() => openWindow('readme')}
            onClients={() => openWindow('docs')}
            onMessages={() => openWindow('chat')}
            onPreferences={() => openWindow('prefs')}
            onVault={() => openVault()}
            quiet={Boolean(forge)}
            notch={<Notch paused={Boolean(forge)} onGo={questGo} onQuests={() => openVault({ tab: 'quests' })} onCommunity={openCommunity} />}
          />

          <Notifications key={notifKey} onOpen={(id) => openWindow(id)} />
          <XbgWidget wallet={wallet} onStake={openStake} />

          {icons.map((icon) => {
            const m = moved[icon.kind] ?? { x: 0, y: 0 }
            const p = icon.position
            const position: CSSProperties = {
              left: p.left !== undefined ? `calc(${p.left}px + ${m.x}px)` : undefined,
              top: p.top !== undefined ? `calc(${typeof p.top === 'number' ? `${p.top}px` : p.top} + ${m.y}px)` : undefined,
              right: p.right !== undefined ? `calc(${p.right}px - ${m.x}px)` : undefined,
              bottom: p.bottom !== undefined ? `calc(${typeof p.bottom === 'number' ? `${p.bottom}px` : p.bottom} - ${m.y}px)` : undefined,
            }
            return (
              <DesktopIcon
                key={icon.kind}
                kind={icon.kind}
                label={icon.label}
                position={position}
                selected={selected === icon.kind}
                day={isPack(icon.kind) ? [packDay, SEASON_DAYS] : undefined}
                onSelect={() => setSelected(icon.kind)}
                onBlur={() => setSelected((cur) => (cur === icon.kind ? null : cur))}
                onOpen={() => openTarget(icon.kind)}
                onBin={() => toBin(icon.kind)}
                asleep={icon.kind === 'chomp' && !found}
                onMove={(dx, dy) =>
                  setMoved((all) => ({
                    ...all,
                    [icon.kind]: { x: m.x + dx, y: m.y + dy },
                  }))
                }
              />
            )
          })}

          {PACK_TRIAL ? <PackSeason day={packDay} onDay={setPackDay} demo={packDemo} onDemo={setPackAs} /> : null}

          <AnimatePresence>{windows.map(renderWindow)}</AnimatePresence>

          <AnimatePresence>
            {mission ? <MissionControl onOpen={(id) => openWindow(id)} onClose={() => setMission(false)} /> : null}
          </AnimatePresence>

          <OsDock
            running={running}
            missionOpen={mission}
            messagesOpen={windows.some((w) => w.id === 'chat')}
            vaultOpen={windows.some((w) => w.id === 'vault')}
            onAll={() => setMission((m) => !m)}
            onOpen={toggleApp}
            onMessages={() => toggleWindow('chat', () => openWindow('chat'))}
            onVault={() => toggleWindow('vault', () => openWindow('vault'))}
          />
        </>
      ) : null}

      {forge ? (
        <Forge
          key={forge.replay ? 'replay' : 'make'}
          replay={forge.replay}
          onLand={() => openVault({ arrive: true })}
          onClose={() => {
            if (newcomer) skippedCard(newcomer, true)
            setForge(null)
          }}
        />
      ) : null}

      {pack ? (
        <Suspense fallback={null}>
          <PackOpening
            mode={pack === 'pack-tear' ? 'tear' : 'heat'}
            season={LIVE_SEASON.number}
            {...packDemo}
            preview
            onClose={() => {
              setPack(null)
              document.querySelector<HTMLElement>(`[data-desktop-item="${pack}"]`)?.focus({ preventScroll: true })
            }}
          />
        </Suspense>
      ) : null}

      {PackMock && booted ? (
        <Suspense fallback={null}>
          <PackMock onQuiet={() => openVault({ tab: 'season' })} />
        </Suspense>
      ) : null}

      {menu ? <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={closeMenu} /> : null}

      <AnimatePresence>
        {toast ? (
          <motion.div
            key={toast.n}
            className="os-toast"
            role="status"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            {toast.text}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {crt ? <div className="os-crt" aria-hidden="true" /> : null}

      <Boot image={live ? '' : paper.small} onDone={() => setBooted(true)} />

      <ClickCombo />
      <Suspense fallback={null}>
        <Cursor3D ember={apexOn} />
      </Suspense>
    </div>
  )
}

function XMark() {
  return (
    <span className="os-win-tile">
      <img src="/os/stake-icon.svg" alt="" width={14} height={15} />
    </span>
  )
}

// The icon shown in Get Info windows.
function iconFor(id: string, size: number): ReactNode {
  if (id === 'propr' || id === 'fanbase' || id === 'trigr') {
    const p = osProduct(id)
    return <img src={size > 32 ? p.dockIcon : p.icon} alt="" width={size} height={size} />
  }
  if (id === 'chat')
    return size > 32 ? (
      <span className="os-win-tile os-info-tile">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M12 3C6.48 3 2 6.94 2 11.8c0 2.47 1.17 4.7 3.05 6.3L4.3 21.4a.5.5 0 0 0 .7.56l3.9-1.8c.98.25 2.02.38 3.1.38 5.52 0 10-3.94 10-8.8S17.52 3 12 3Z" />
        </svg>
      </span>
    ) : (
      <span className="os-win-tile">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true">
          <path d="M12 3C6.48 3 2 6.94 2 11.8c0 2.47 1.17 4.7 3.05 6.3L4.3 21.4a.5.5 0 0 0 .7.56l3.9-1.8c.98.25 2.02.38 3.1.38 5.52 0 10-3.94 10-8.8S17.52 3 12 3Z" />
        </svg>
      </span>
    )
  if (isPack(id)) return <img src={PACK_ICONS[id]} alt="" width={size} height={size} style={{ objectFit: 'contain' }} />
  if (id === 'readme' || id === 'secret')
    return (
      <img
        src="/os/readme-title-icon.svg"
        alt=""
        width={size * 0.8}
        height={size}
        className={id === 'secret' ? 'is-hidden-file' : undefined}
      />
    )
  if (id === 'docs') return <img src="/os/folder-front.svg" alt="" width={size} height={size / 2} />
  if (id === 'chomp') return <ChompIcon size={size} />
  if (id === 'vault')
    return (
      <span className={`os-win-tile os-vault-tile${size > 32 ? ' os-info-tile' : ''}`}>
        <VaultIcon size={size > 32 ? 28 : 19} />
      </span>
    )
  return size > 32 ? (
    <span className="os-win-tile os-info-tile">
      <img src="/os/stake-icon.svg" alt="" width={20} height={22} />
    </span>
  ) : (
    <XMark />
  )
}
