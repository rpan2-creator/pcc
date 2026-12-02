// One model of a crew's day, shared by the staff console and the crew app:
// the route order, where the truck is, and how the day fits the shift.
import { CATEGORIES } from './data/city.js'
import { priorityOf, timesOf } from './store.js'

const H = 36e5, D = 24 * H
export const SHIFT = { start: 7, end: 17 }
export const DRIVE_MIN = 15
export const WORK_H = q => timesOf(q).work

// stops in driving order: on-site first, then the most urgent, then nearest neighbour
export function routeOf(jobs, order) {
  if (order) { const ix = id => { const i = order.indexOf(id); return i < 0 ? 999 : i } ; return [...jobs].sort((a, b) => ix(a.id) - ix(b.id)) }
  const first = jobs.filter(q => q.status === 'in_progress')
  const pool = jobs.filter(q => q.status !== 'in_progress').sort((a, b) => (a.scheduledFor || 0) - (b.scheduledFor || 0))
  const out = [...first]
  if (!out.length && pool.length) { pool.sort((a, b) => (b.reports.length * 3 + b.upvotes) - (a.reports.length * 3 + a.upvotes)); out.push(pool.shift()) }
  let cur = out[out.length - 1]
  while (pool.length) { pool.sort((a, b) => Math.hypot(a.x - cur.x, a.y - cur.y) - Math.hypot(b.x - cur.x, b.y - cur.y)); cur = pool.shift(); out.push(cur) }
  return out
}
export const km = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) * 4.2 / 1000
const dayAt = (now, h) => { const d = new Date(now); d.setHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0); return d.getTime() }
const hash = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7)

// The day laid out on the clock: done jobs, the one on site, then the route.
export function dayPlan(c, s, order) {
  const jobs = s.requests.filter(q => q.crew === c.id && ['scheduled', 'in_progress'].includes(q.status))
  const route = routeOf(jobs, order)
  const start = dayAt(s.now, SHIFT.start), end = dayAt(s.now, SHIFT.end)
  const doneQ = s.requests.filter(q => q.crew === c.id && ['resolved', 'closed'].includes(q.status) && q.resolvedAt >= start && q.resolvedAt <= s.now)
  const blocks = doneQ.map(q => ({ q, kind: 'done', start: q.resolvedAt - WORK_H(q) * H, end: q.resolvedAt }))
  let cur = Math.max(s.now, start)
  route.forEach(q => {
    if (q.status === 'in_progress') {
      const t0 = (q.timeline.filter(t => /checked in/.test(t.text)).slice(-1)[0]?.at) || s.now - 30 * 60e3
      const e = Math.max(s.now + 15 * 60e3, t0 + WORK_H(q) * H)
      blocks.push({ q, kind: 'site', start: t0, end: e }); cur = e
    } else {
      const b = cur + DRIVE_MIN * 60e3
      const dur = q.flags.includes('blocked') ? 0.5 : WORK_H(q)
      blocks.push({ q, kind: q.flags.includes('blocked') ? 'blocked' : q.enRoute ? 'route' : 'todo', start: b, end: b + dur * H }); cur = b + dur * H
    }
  })
  const today = blocks.filter(b => b.start < end)
  const later = blocks.filter(b => b.start >= end)
  const finish = today.length ? Math.max(...today.map(b => b.end)) : s.now
  const over = Math.max(0, (finish - end) / H)
  const hours = today.filter(b => b.kind !== 'done').reduce((a, b) => a + (b.end - b.start) / H + DRIVE_MIN / 60, 0)
  // X14: if the day runs past the shift, the AI suggests the job to move and to whom
  let suggest = null
  if (over > 0.25) {
    const movable = today.filter(b => b.kind === 'todo').map(b => ({ b, p: priorityOf(b.q, s) })).sort((a, b) => a.p.score - b.p.score)[0]
    const others = s.crews.filter(x => x.dept === c.dept && x.id !== c.id).map(x => ({ x, n: s.requests.filter(q => q.crew === x.id && ['scheduled', 'in_progress'].includes(q.status)).length })).sort((a, b) => a.n - b.n)[0]
    if (movable && others) suggest = { q: movable.b.q, to: others.x, saves: Math.round(((movable.b.end - movable.b.start) / H) * 60 + DRIVE_MIN) }
  }
  return { route, blocks, today, later, start, end, finish, over, hours, suggest, doneN: doneQ.length }
}

// Where the truck is now (for the maps): on site, part way to the next stop, or at the yard.
const YARD = { publicworks: { x: 455, y: 318 }, transport: { x: 470, y: 290 }, water: { x: 430, y: 270 }, sanitation: { x: 520, y: 260 }, parks: { x: 600, y: 330 }, code: { x: 500, y: 320 } }
export function crewPos(c, s, plan = dayPlan(c, s)) {
  const site = plan.route.find(q => q.status === 'in_progress')
  if (site) return { x: site.x + 6, y: site.y - 6, state: 'site' }
  const going = plan.route.find(q => q.enRoute)
  const y0 = YARD[c.dept] || { x: 480, y: 300 }
  const k = hash(c.id) % 7
  const home = { x: y0.x + (k - 3) * 9, y: y0.y + ((k * 5) % 7 - 3) * 7 }
  if (going) return { x: home.x + (going.x - home.x) * 0.62, y: home.y + (going.y - home.y) * 0.62, state: 'route' }
  const next = plan.route[0]
  if (next) return { x: home.x + (next.x - home.x) * 0.25, y: home.y + (next.y - home.y) * 0.25, state: 'ready' }
  return { ...home, state: 'idle' }
}

// X13: what the crew is doing, in words, with how fresh that is.
export function crewStatus(c, s, plan = dayPlan(c, s)) {
  const fresh = 1 + hash(c.id + 'u') % 9
  const site = plan.route.find(q => q.status === 'in_progress')
  const going = plan.route.find(q => q.enRoute)
  const k = hash(c.id) % 11
  let st
  if (site) st = ['site', 'On site', site.address]
  else if (going) st = ['route', 'Driving', `to ${going.address}`]
  else if (!plan.route.length && k % 3 === 0) st = ['off', 'Offline', 'last seen at the yard']
  else if (!plan.route.length) st = ['idle', 'Free', 'at the yard']
  else if (k === 4 || k === 7) st = ['break', 'On break', 'back in 15 min']
  else st = ['ready', 'Ready', `next: ${plan.route[0].address}`]
  return { key: st[0], label: st[1], where: st[2], updated: `${fresh} min ago`, done: plan.doneN, total: plan.doneN + plan.today.filter(b => b.kind !== 'done').length }
}
export const fmtClock = t => new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
export const fmtHour = h => `${h > 12 ? h - 12 : h} ${h >= 12 ? 'PM' : 'AM'}`
export { CATEGORIES }
