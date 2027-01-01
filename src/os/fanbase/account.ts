import { useSyncExternalStore } from 'react'
import { attachAccount, detachAccount, holderNow, type LiveFacts } from '../vault/holder'
import { noteQuests } from './fresh'
import { forgetGuest, settleGuest } from './guest'
import { attachProgress, openQuesting } from '../vault/quests'
import { keepCardSaved, loadCard, saveSoon } from './card'
import { keepProgressSaved, loadProgress, saveProgressSoon } from './progress'
import { ApiError, COMMUNITY, api, clearSession, finishLogin, hasSession, onSessionElsewhere, takeCallback, type ReturnTo } from './client'
import { addXbg, readXbg, type Xbg } from './xbg'

// Who is signed in, and what the XBorg community holds for them: level, Shards
// (its XP), rank, linked wallets and quests. The quests and the member count
// are public, so they load signed out too.

export type Wallet = { walletId: string; address: string; walletType: string; createdAt?: string }
export type LiveQuest = { id: string; title: string; kind: string; group: string; reward: string; done: boolean; count: number }
// `held` is there once a wallet is linked: it is read from the account, so a
// linked wallet connects itself with no wallet popup.
export type Me = { userId: string; held: LiveFacts | null; handle: string; level: number; shards: number; next: number | null; rank: number | null; tier: string | null; wallets: Wallet[] }
export const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`
export type Account = {
  status: 'out' | 'loading' | 'in'
  // While loading: someone already signed in, back on the page. Nothing should
  // say "Signing in", since they did not just do that.
  returning: boolean
  me: Me | null
  members: number | null
  quests: LiveQuest[] | null
  // The quest list could not be read, even after trying again.
  questsFailed: boolean
  // Whether the account said if there is a saved card (it can be down).
  cardRead: boolean
  // Signing in or loading failed, said plainly.
  error: string | null
  // Where a finished sign in should take you.
  back: ReturnTo | null
}

const id = encodeURIComponent(COMMUNITY)
let state: Account = { status: hasSession() ? 'loading' : 'out', returning: hasSession(), me: null, members: null, quests: null, questsFailed: false, cardRead: false, error: null, back: null }
const listeners = new Set<() => void>()
function set(next: Partial<Account>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
  openQuesting(state.status === 'in')
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const useAccount = () => useSyncExternalStore(subscribe, () => state, () => state)
export const clearBack = () => set({ back: null })

// Handles come as name#1234; the tail is for routing.
export const shortHandle = (h: string) => h.replace(/#\w+$/, '')

type Rank = { balance?: number; leaderboardRank?: number; current?: { level?: number } | null; next?: { target?: number } | null }

// A dropped connection or a busy server gets a few more tries before anyone is
// told. A plain refusal does not: asking again would not change it.
const PAUSES = [600, 1800, 4000]
export async function patiently<T>(ask: () => Promise<T>, pauses = PAUSES): Promise<T> {
  const from = Date.now()
  for (let i = 0; ; i++) {
    try {
      return await ask()
    } catch (e) {
      const refused = e instanceof ApiError && e.status < 500 && e.status !== 408 && e.status !== 429
      // Long enough: say so instead of leaving a spinner up.
      if (refused || i >= pauses.length || Date.now() - from > 20_000) throw e
      await new Promise((r) => setTimeout(r, pauses[i]))
    }
  }
}

const maybe = <T,>(p: Promise<T>) => p.catch(() => null)

// The balances come from a public endpoint that can be slow, so nothing waits
// for them: `xbg` is filled in after everything else is on screen.
async function loadMe(): Promise<{ me: Me; xbg: Promise<LiveFacts | null> }> {
  // Someone new to the community has no membership, rank or wallets yet, so
  // only the profile has to answer.
  const [viewer, rank, member, wallets] = await Promise.all([
    patiently(() => api<{ userId?: string; profile?: { userId?: string; handle?: string; displayName?: string } }>('/v1/user/profile')),
    maybe(api<Rank>(`/v1/community/${id}/ranking/xp`)),
    maybe(api<{ tier?: { name?: string } }>(`/v1/community/${id}/membership`)),
    maybe(api<{ results?: Wallet[] }>('/v1/user/wallet')),
  ])
  const linked = wallets?.results ?? []
  // Only Ethereum style addresses can be read here. If any read fails the
  // total would be wrong, so it is left out.
  const evm = linked.filter((w) => /^0x[0-9a-f]{40}$/i.test(w.address))
  const userId = viewer.userId ?? viewer.profile?.userId ?? viewer.profile?.handle ?? 'me'
  const today = new Date().toISOString()
  const wallet = linked.length > 1 ? `${linked.length} linked` : linked.length ? shortAddress(linked[0].address) : ''
  const facts = (xbg: Xbg | null): LiveFacts | null =>
    linked.length
      ? {
          // Whichever came first: linking the wallet, or a stake still locked.
          since: linked.reduce((a, w) => ((w.createdAt ?? today) < a ? w.createdAt! : a), xbg?.since && xbg.since < today ? xbg.since : today).slice(0, 10),
          number: String(rank?.leaderboardRank ?? 0).padStart(4, '0'),
          wallet,
          xbg: xbg?.total ?? null,
          stake: xbg?.staked ? { amount: xbg.staked, since: xbg.since!, months: xbg.months } : null,
          level: rank?.current?.level ?? 0,
          shards: rank?.balance ?? 0,
        }
      : null
  // Until the balances are in, the same wallet shows what it held last time.
  const before = holderNow().owner === userId ? holderNow().card?.live : undefined
  const now = facts(null)
  const held = now && before?.wallet === wallet ? { ...now, since: before.since, xbg: before.xbg, stake: before.stake } : now
  const xbg = Promise.all(evm.map((w) => maybe(readXbg(w.address)))).then((balances) => {
    const all = balances.flatMap((b) => (b ? [b] : []))
    return facts(evm.length && all.length === evm.length ? addXbg(all) : null)
  })
  const me: Me = {
    userId,
    held,
    handle: viewer.profile?.displayName || shortHandle(viewer.profile?.handle ?? '') || 'member',
    level: rank?.current?.level ?? 0,
    shards: rank?.balance ?? 0,
    next: rank?.next?.target ?? null,
    rank: rank?.leaderboardRank ?? null,
    tier: member?.tier?.name ?? null,
    wallets: linked,
  }
  return { me, xbg }
}

type RawQuest = {
  questId: string
  title?: string
  status?: string
  completedAt?: string | null
  completionCount?: number
  published?: boolean
  closed?: boolean
  isEnabled?: boolean
  template: { name: string }
  tags?: { label: string }[] | null
  rewards?: { reward?: { name?: string }; rewardHandlerArgs?: { amount?: number; name?: string } }[]
}

export function toQuest(q: RawQuest): LiveQuest {
  const r = q.rewards?.[0]
  const amount = r?.rewardHandlerArgs?.amount
  return {
    id: q.questId,
    title: q.title ?? 'Quest',
    kind: q.template.name,
    group: q.tags?.[0]?.label ?? 'Community',
    reward: amount && r?.rewardHandlerArgs?.name ? `+${amount} ${r.rewardHandlerArgs.name}` : r ? 'Reward' : '',
    done: Boolean(q.completedAt) || q.status === 'COMPLETED',
    count: q.completionCount ?? 0,
  }
}

let asked = 0
export async function loadCommunity() {
  const mine = ++asked
  if (state.questsFailed) set({ questsFailed: false })
  void maybe(api<{ memberCount?: number }>(`/v1/community/${id}`)).then((c) => c?.memberCount && set({ members: c.memberCount }))
  const had = hasSession()
  const read = () => maybe(patiently(() => api<RawQuest[]>('/v1/quests')))
  let quests = await read()
  // The sign in ran out on the way: the list is still public.
  if (!quests && had && !hasSession()) quests = await read()
  // Asked again since, perhaps as someone else: the newer answer counts.
  if (mine !== asked) return
  if (!Array.isArray(quests)) return set({ questsFailed: true })
  // Level checks complete on their own; the level is already shown.
  const open = quests.filter((q) => q.published && !q.closed && q.isEnabled && q.template.name !== 'basic.check-level').map(toQuest)
  set({ quests: open, questsFailed: false })
  noteQuests(open)
}

let run = 0
export async function refreshAccount() {
  const mine = ++run
  // Alongside the account, not after it: the list is public.
  const community = loadCommunity()
  if (hasSession()) {
    try {
      const [{ me, xbg }, row, progress] = await Promise.all([loadMe(), loadCard(), loadProgress()])
      // Signed out, or asked again, while this was loading.
      if (mine !== run || !hasSession()) return
      settleGuest(me.wallets.map((w) => w.address))
      attachAccount(me.userId, me.handle, me.held, row)
      attachProgress(me.userId, progress)
      saveProgressSoon()
      // A card made before cards were kept on the account goes up now.
      saveSoon()
      set({ me, status: 'in', cardRead: row !== undefined, error: null })
      void xbg.then((held) => {
        if (mine !== run || !hasSession()) return
        attachAccount(me.userId, me.handle, held)
        set({ me: { ...me, held } })
      })
    } catch {
      if (mine !== run) return
      if (hasSession()) set({ status: state.me ? 'in' : 'out', error: 'Could not reach FanBase. Try again in a moment.' })
      else {
        detachAccount()
        set({ status: 'out', me: null, error: 'Your sign in ran out. Sign in again.' })
      }
    }
  } else {
    detachAccount()
    if (state.status !== 'out' || state.me) set({ status: 'out', me: null })
  }
  await community
}

export async function unlinkWallet(walletId: string) {
  await api(`/v1/user/wallet/${encodeURIComponent(walletId)}`, { method: 'DELETE' })
  await refreshAccount()
}

export function signOut() {
  run++
  clearSession()
  forgetGuest()
  detachAccount()
  set({ status: 'out', me: null, error: null })
  void loadCommunity()
}

// Something that should be here is not: asked for again on coming back to the
// tab or back online, so nobody has to reload.
export const missing = () => state.questsFailed || (hasSession() && !state.me && state.status === 'out')
export function retry() {
  if (!hasSession() || state.me) return void loadCommunity()
  set({ status: 'loading', returning: true, error: null })
  void refreshAccount()
}

let started = false
export async function startAccount() {
  if (started) return
  started = true
  keepCardSaved()
  keepProgressSaved()
  onSessionElsewhere(() => void refreshAccount())
  // Coming back to the tab looks for new quests, at most every ten minutes.
  let looked = Date.now()
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return
    if (missing()) return retry()
    if (Date.now() - looked < 10 * 60_000) return
    looked = Date.now()
    void loadCommunity()
  })
  window.addEventListener('online', () => missing() && retry())
  const back = takeCallback()
  if (back) {
    set({ status: 'loading', returning: false })
    try {
      await finishLogin(back.pending.provider, back.token)
      set({ back: back.pending.to })
    } catch {
      set({ status: 'out', error: 'That sign in did not go through. Try again.', back: back.pending.to })
    }
  }
  await refreshAccount()
}
