// The live FanBase API, pointed at the XBorg community (community.xborg.com):
// the same accounts, quests and levels. A small client with the same routes as
// @xborglabs/fanbase-core, which is a private package this site can't install
// yet. Swap it for the SDK once there is a package token.
//
// Every request names the community in the xb-tenant header. Without it the
// quest list comes back with every community's quests mixed together.

const env = import.meta.env as Record<string, string | undefined>
export const API = env.VITE_FANBASE_API ?? 'https://api.gamerbase.gg'
export const TENANT = env.VITE_FANBASE_TENANT ?? 'community.xborg.com'
const OAUTH = env.VITE_FANBASE_OAUTH ?? 'https://oauth.gamerbase.gg/'
export const COMMUNITY = env.VITE_FANBASE_COMMUNITY ?? 'urn:xb-community:10j8iq1i4jidkk8e'
export const QUESTS_URL = `https://${TENANT}/quests`

export class ApiError extends Error {
  readonly status: number
  readonly data: unknown
  constructor(status: number, data: unknown) {
    super(`FanBase answered ${status}`)
    this.status = status
    this.data = data
  }
}

// ---------- Session ----------

type Session = { access: string; refresh: string }
const SESSION_KEY = 'xborg-os-session'
const PENDING_KEY = 'xborg-os-signing-in'
const LAST_KEY = 'xborg-os-last-sign-in'

function read<T>(store: () => Storage, key: string): T | null {
  try {
    return JSON.parse(store().getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
function write(store: () => Storage, key: string, value: unknown) {
  try {
    if (value === null) store().removeItem(key)
    else store().setItem(key, JSON.stringify(value))
  } catch {
    // Storage blocked: the session lasts until the page is closed.
  }
}

let session: Session | null = typeof window === 'undefined' ? null : read<Session>(() => window.localStorage, SESSION_KEY)
export const hasSession = () => session !== null
function keep(next: Session | null) {
  session = next
  write(() => window.localStorage, SESSION_KEY, next)
}
export const clearSession = () => keep(null)
// Signed in or out in another tab: follow it.
export function onSessionElsewhere(then: () => void) {
  window.addEventListener('storage', (e) => {
    if (e.key !== SESSION_KEY && e.key !== null) return
    session = read<Session>(() => window.localStorage, SESSION_KEY)
    then()
  })
}

// ---------- Requests ----------

async function send(path: string, init: { method?: string; body?: unknown; token?: string }, base = API) {
  const res = await fetch(`${base}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      'xb-tenant': TENANT,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15000),
  })
  const text = await res.text()
  let data: unknown = text
  try {
    data = JSON.parse(text)
  } catch {
    // Plain text, as the wallet nonce can be.
  }
  if (!res.ok) throw new ApiError(res.status, data)
  return data
}

let refreshing: Promise<void> | null = null
function refresh() {
  refreshing ??= (async () => {
    const old = session
    if (!old) throw new ApiError(401, null)
    try {
      const r = (await send('/v1/user/auth/refresh-session', { method: 'POST', body: { refreshToken: old.refresh } })) as { sessionToken: string; refreshToken?: string }
      keep({ access: r.sessionToken, refresh: r.refreshToken ?? old.refresh })
    } catch (e) {
      // Only a refusal ends the session. A dropped connection keeps it.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) keep(null)
      throw e
    }
  })().finally(() => (refreshing = null))
  return refreshing
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}, base = API): Promise<T> {
  try {
    return (await send(path, { ...init, token: session?.access }, base)) as T
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || !session) throw e
    await refresh()
    return (await send(path, { ...init, token: session?.access }, base)) as T
  }
}

// This site's own functions, with the same session.
export const site = <T>(path: string, init: { method?: string; body?: unknown } = {}) => api<T>(path, init, '')

// ---------- Sign in ----------

export type LoginProvider = 'google' | 'discord' | 'twitter' | 'twitch'
// Which one this browser signed in with last, so it can be pointed out: a
// different one would be a different account.
export const lastProvider = () => read<LoginProvider>(() => window.localStorage, LAST_KEY)
export type ReturnTo = 'forge' | 'quests' | 'desktop'
type Pending = { provider: LoginProvider; to: ReturnTo; at: number }

// Leaves for the provider's own page and comes back with ?token=.
export async function beginLogin(provider: LoginProvider, to: ReturnTo) {
  // The community's login app id, from the same public config its own site reads.
  const config = (await send('/v1/config', {})) as Record<string, string>
  const app = config['community.proxySecret']
  if (!app) throw new Error('No login app for this community')
  const url = new URL(app, OAUTH)
  url.searchParams.set('action', 'login')
  url.searchParams.set('provider', `${provider}Login`)
  url.searchParams.set('redirect_url', `${window.location.origin}/`)
  write(() => window.sessionStorage, PENDING_KEY, { provider, to, at: Date.now() } satisfies Pending)
  window.location.assign(url.toString())
}

// Back from the provider. The token is taken out of the address bar at once,
// and is only used when this tab started a sign in in the last 15 minutes, so
// a link can't sign someone into an account that isn't theirs.
export function takeCallback(): { token: string; pending: Pending } | null {
  const url = new URL(window.location.href)
  const token = url.searchParams.get('token')
  if (!token) return null
  url.searchParams.delete('token')
  window.history.replaceState(null, '', url)
  const pending = read<Pending>(() => window.sessionStorage, PENDING_KEY)
  write(() => window.sessionStorage, PENDING_KEY, null)
  return pending && Date.now() - pending.at < 15 * 60_000 ? { token, pending } : null
}

export async function finishLogin(provider: LoginProvider, token: string) {
  const r = (await send(`/v1/user/auth/${provider}/login`, { method: 'POST', body: { token, referrerHandle: '' } })) as { sessionToken: string; refreshToken: string }
  keep({ access: r.sessionToken, refresh: r.refreshToken })
  write(() => window.localStorage, LAST_KEY, provider)
}
