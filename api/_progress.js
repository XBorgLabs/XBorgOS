// Someone's desktop progress: checked, and two copies of it joined. Used by
// api/progress.js and by the page, so both join the same way. (Vercel does not
// serve files that start with an underscore.)
//
// Joining only ever adds: a second device, or a tab left open since yesterday,
// can never take a streak day, a quest or an unlock away.

const DATE = /^\d{4}-\d{2}-\d{2}$/
const KEY = /^[\w:.-]{1,60}$/
const DAY = 86_400_000

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const list = (x, re, most) => (Array.isArray(x) ? [...new Set(x.filter((s) => typeof s === 'string' && re.test(s)))].slice(0, most) : [])
const whole = (x, most) => (Number.isFinite(x) ? Math.min(most, Math.max(0, Math.floor(x))) : 0)
const pairs = (x, key, value, most) => Object.fromEntries(Object.entries(obj(x)).filter(([k, v]) => key.test(k) && value(v)).slice(0, most))
const isDate = (v) => typeof v === 'string' && DATE.test(v)
const isKey = (v) => typeof v === 'string' && KEY.test(v)

// Only the fields we know, each in its own shape.
export function clean(raw) {
  const s = obj(raw)
  const daily = obj(s.daily)
  return {
    v: 1,
    seen: list(s.seen, KEY, 200),
    done: pairs(s.done, KEY, isDate, 200),
    daily: isDate(daily.date) ? { date: daily.date, done: list(daily.done, KEY, 10) } : { date: '1970-01-01', done: [] },
    visits: list(s.visits, DATE, 5000).sort(),
    shielded: list(s.shielded, DATE, 1000).sort(),
    shields: whole(s.shields, 2),
    bank: whole(s.bank, 10_000_000),
    calls: pairs(s.calls, KEY, isKey, 60),
    past: (Array.isArray(s.past) ? s.past : [])
      .filter((p) => p && isDate(p.date) && isKey(p.id) && isKey(p.pick) && isKey(p.answer))
      .slice(0, 2000)
      .map(({ date, id, pick, answer }) => ({ date, id, pick, answer })),
    log: pairs(s.log, DATE, (v) => Number.isInteger(v) && v >= 0 && v <= 200, 5000),
    looks: list(s.looks, KEY, 60),
    best: whole(s.best, 99_999),
  }
}

// `now`, on the server, lets a new streak day in only around the day it
// happened (three days for a connection that was down, one ahead for time
// zones), so a streak can't be written in after the fact.
export function join(saved, incoming, now) {
  const a = clean(saved)
  const b = clean(incoming)
  const day = (k) => new Date(now + k * DAY).toISOString().slice(0, 10)
  const fresh = (d) => now === undefined || (d >= day(-3) && d <= day(1))
  const both = (x, y) => [...new Set([...x, ...y])]
  const past = [...new Map([...b.past, ...a.past].map((p) => [`${p.date}:${p.id}`, p])).values()].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0))
  const settled = new Set(past.map((p) => `${p.date}:${p.id}`))
  const done = { ...b.done }
  for (const [k, d] of Object.entries(a.done)) done[k] = done[k] && done[k] < d ? done[k] : d
  const log = { ...a.log }
  for (const [d, k] of Object.entries(b.log)) if (fresh(d)) log[d] = Math.max(k, log[d] ?? 0)
  return {
    v: 1,
    seen: both(a.seen, b.seen),
    done,
    daily: a.daily.date === b.daily.date ? { date: a.daily.date, done: both(a.daily.done, b.daily.done) } : a.daily.date > b.daily.date ? a.daily : b.daily,
    visits: both(a.visits, b.visits.filter(fresh)).sort(),
    shielded: both(a.shielded, b.shielded.filter(fresh)).sort(),
    // Shields are spent, so the copy that was used last has the right count.
    shields: (a.visits.at(-1) ?? '') > (b.visits.at(-1) ?? '') ? a.shields : b.shields,
    bank: Math.max(a.bank, b.bank),
    calls: Object.fromEntries(Object.entries({ ...a.calls, ...b.calls }).filter(([k]) => !settled.has(k))),
    past,
    log,
    looks: both(a.looks, b.looks),
    best: Math.max(a.best, b.best),
  }
}
