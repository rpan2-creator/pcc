import { useSyncExternalStore } from 'react'
import { makeSeed } from './data/seed.js'
import { CATEGORIES, DEPARTMENTS, STREETS, DOMAINS, DISTRICTS, addressOnStreet, districtAt, districtName } from './data/city.js'

const KEY = 'pcc-state-v14'
const H = 3600e3, D = 24 * H

let state = load()
const subs = new Set()

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) { const s = JSON.parse(raw); if (s.version === 9) return { ...s, running: null, toasts: [], tasks: [] } }
  } catch {}
  return makeSeed()
}
function save() { try { localStorage.setItem(KEY, JSON.stringify({ ...state, running: null, toasts: [], tasks: [] })) } catch {} }

export function getState() { return state }
// Another tab (say the crew app beside the resident app) changed the data: pick it up live.
if (typeof window !== 'undefined') addEventListener('storage', e => { if (e.key !== KEY || !e.newValue) return; try { const s = JSON.parse(e.newValue); if (s.version === 9) { state = { ...s, running: state.running, toasts: state.toasts, tasks: state.tasks }; emit() } } catch {} })
function emit() { subs.forEach(f => f()) }
export function useStore(sel = s => s) {
  return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => sel(state))
}

// Every action works on a deep copy, then swaps it in.
function update(fn, { persist = true } = {}) {
  const draft = structuredClone(state)
  fn(draft)
  state = draft
  if (persist) save()
  emit()
}

// ---------------- helpers ----------------
export const OPEN = ['review', 'new', 'accepted', 'scheduled', 'in_progress']
export const isOpen = q => OPEN.includes(q.status)
export const req = (s, id) => s.requests.find(q => q.id === id)
const nextId = (s, p) => `${p}-${++s.seq}`
const clock = s => s.now

// Illustrative equity index (0-100): higher = historically waited longer for service.
export const EQUITY = { homewood: 86, hill: 80, northside: 66, eastliberty: 58, southside: 44, brookline: 42, greenfield: 40, mtwash: 38, downtown: 36, oakland: 34, bloomfield: 32, lawrenceville: 30, highland: 28, pointbreeze: 24, strip: 22, shadyside: 18, squirrelhill: 16 }
const EQ_NOTE = Object.fromEntries(Object.entries(EQUITY).map(([k, v]) => [k, v >= 50 ? `${districtName(k)} waited ${((v - 40) / 30).toFixed(1)} days longer than the city median this year` : v >= 35 ? `${districtName(k)} is near the city median` : `${districtName(k)} is faster than the city median`]))

export const FACTOR_LABEL = { safety: 'Safety risk', community: 'Community signal', age: 'Time open', resources: 'Crew availability', equity: 'Equity adjustment' }

export function priorityOf(q, s = state) {
  const cat = CATEGORIES[q.category]
  const ageDays = (s.now - q.createdAt) / D
  const crews = s.crews.filter(c => c.dept === q.dept)
  const free = crews.filter(c => c.status === 'available').length
  const f = {
    safety: Math.min(100, cat.risk + (q.nearby ? 14 : 0)),
    community: Math.max(0, Math.min(100, (q.upvotes - (q.downvotes || 0) * 2) * 3 + q.reports.length * 4)),
    age: Math.min(100, Math.round((ageDays / cat.target) * 100)),
    resources: Math.round(((free + 1) / (crews.length + 1)) * 100),
    equity: EQUITY[q.district] ?? 50,
  }
  const notes = {
    safety: `${cat.label}${q.nearby ? ` near ${q.nearby}` : ''}`,
    community: `${q.upvotes} upvotes${q.downvotes ? `, ${q.downvotes} not urgent` : ''}, ${q.reports.length} report${q.reports.length === 1 ? '' : 's'}`,
    age: `${ageDays.toFixed(1)} days open of a ${cat.target}-day target`,
    resources: `${free} of ${crews.length} ${DEPARTMENTS[q.dept].short} crews free`,
    equity: EQ_NOTE[q.district],
  }
  const w = s.rules.weights
  const wsum = Object.values(w).reduce((a, b) => a + b, 0) || 1
  const factors = Object.keys(f).map(k => ({ key: k, label: FACTOR_LABEL[k], value: f[k], weight: w[k], contrib: (w[k] * f[k]) / wsum, note: notes[k] }))
  let score = Math.round(factors.reduce((a, x) => a + x.contrib, 0))
  let level = score >= 66 ? 'high' : score >= 46 ? 'medium' : 'low'
  if (q.override) level = q.override.level
  return { score, level, factors, overridden: !!q.override }
}

export function deptQueue(s, dept) {
  return s.requests.filter(q => q.dept === dept && ['new', 'accepted', 'scheduled', 'in_progress'].includes(q.status))
    .map(q => ({ q, p: priorityOf(q, s) }))
    .sort((a, b) => rank(b) - rank(a))
}
const rank = ({ q, p }) => (p.level === 'high' ? 1000 : p.level === 'medium' ? 500 : 0) + p.score

export function etaOf(q, s = state) {
  if (q.status === 'resolved') return { text: 'Fixed', short: 'Fixed', hours: 0, reason: 'The crew marked this fixed.' }
  if (q.status === 'review') return { text: 'Not scheduled yet', short: '—', hours: null, reason: 'The city is confirming which team handles this. A date follows once a team accepts it.' }
  if (q.category === 'snow' && s.storm) {
    const r = s.storm.plan.routes.find(r => r.street === q.street)
    if (r) {
      const hrs = Math.max(0, (r.end - s.now) / H)
      return { text: hrs < 1 ? 'Within the hour' : `In about ${Math.round(hrs)} hours`, short: `${Math.round(hrs)}h`, hours: hrs, reason: `${s.storm.plan.plows} plows are working. ${STREETS.find(x => x.id === q.street).name} is a ${r.kind} route, number ${r.order} of ${s.storm.plan.routes.length} in the plan.` }
    }
  }
  if (q.scheduledFor) {
    const days = (q.scheduledFor - s.now) / D
    return { text: days < 0.6 ? 'Today' : days < 1.6 ? 'Tomorrow' : `In about ${Math.round(days)} days`, short: days < 0.6 ? 'Today' : days < 1.6 ? 'Tmrw' : `${Math.round(days)}d`, hours: days * 24, reason: `A ${DEPARTMENTS[q.dept].short} crew is scheduled.` }
  }
  const list = deptQueue(s, q.dept)
  const pos = Math.max(0, list.findIndex(x => x.q.id === q.id))
  const crews = Math.max(1, s.crews.filter(c => c.dept === q.dept && c.status !== 'out').length)
  const cat = CATEGORIES[q.category]
  const days = Math.max(0.5, Math.ceil(((pos + 1) * cat.fix / crews) * 2) / 2)
  return { text: days <= 1 ? 'About 1 day' : `About ${days} days`, short: `${days}d`, hours: days * 24, reason: `Number ${pos + 1} in the ${DEPARTMENTS[q.dept].short} queue, ${crews} crews, a typical ${cat.label.toLowerCase()} repair takes ${cat.fix} day${cat.fix === 1 ? '' : 's'}.` }
}

function log(s, e) {
  const entry = { id: nextId(s, 'A'), at: s.now, actor: 'agent', ...e }
  s.audit.unshift(entry)
  if (entry.actor === 'agent') s.feed.unshift({ ...entry, id: 'F' + entry.id.slice(1) })
  s.feed = s.feed.slice(0, 80)
  return entry
}
function toast(s, text, kind = 'agent', link, undoId) { s.toasts.push({ id: nextId(s, 'T'), text, kind, link, undoId }) }
export function pushToast(text, kind = 'ok', { link, undoId } = {}) { update(s => toast(s, text, kind, link, undoId), { persist: false }) }
// the most recent change a given person made that can be undone
export function lastUndoable(actor, s = state) { return s.audit.find(a => a.actor === actor && a.before && !a.undone)?.id }
function tl(q, at, text, who = 'agent') { q.timeline.push({ at, text, who }) }
function notifyResidents(s, q, text, from = 'PCC assistant') {
  const followers = new Set(s.reports.filter(r => q.reports.includes(r.id)).map(r => r.residentId))
  if (s.following.includes(q.id)) followers.add(s.priya)
  if (followers.has(s.priya)) {
    s.inbox = s.inbox || []
    s.inbox.unshift({ id: nextId(s, 'M'), at: s.now, reqId: q.id, text, from })
  }
  s.stats.notified += followers.size
  return followers.size
}
const snap = (s, ids) => ids.map(id => structuredClone(req(s, id))).filter(Boolean)

// ---------------- toasts ----------------
export function dismissToast(id) { update(s => { s.toasts = s.toasts.filter(t => t.id !== id) }, { persist: false }) }

// ---------------- resident ----------------
export function upvote(id) {
  update(s => {
    const q = req(s, id)
    if (s.downvoted.includes(id)) { s.downvoted = s.downvoted.filter(x => x !== id); q.downvotes-- }
    if (s.upvoted.includes(id)) { s.upvoted = s.upvoted.filter(x => x !== id); q.upvotes-- }
    else { s.upvoted.push(id); q.upvotes++; if (!s.following.includes(id)) s.following.push(id) }
  })
}
export function downvote(id) {
  update(s => {
    const q = req(s, id)
    if (s.upvoted.includes(id)) { s.upvoted = s.upvoted.filter(x => x !== id); q.upvotes-- }
    if (s.downvoted.includes(id)) { s.downvoted = s.downvoted.filter(x => x !== id); q.downvotes-- }
    else { s.downvoted.push(id); q.downvotes = (q.downvotes || 0) + 1 }
  })
}
export function follow(id) {
  update(s => { s.following = s.following.includes(id) ? s.following.filter(x => x !== id) : [...s.following, id] })
}

const STEP_MS = 650
// An open request of the same type close to this spot, if any (what a new report would join).
export function findDuplicate(category, street, t, s = state) {
  const A0 = addressOnStreet(street, t)
  return s.requests.filter(q => isOpen(q) && q.category === category && Math.hypot(q.x - A0.x, q.y - A0.y) < 40)
    .sort((a, b) => Math.hypot(a.x - A0.x, a.y - A0.y) - Math.hypot(b.x - A0.x, b.y - A0.y))[0] || null
}
export function submitReport({ category, street, t, text, channel = 'App', photo = true, own = false }) {
  const runId = `RUN-${Date.now()}`
  const A0 = addressOnStreet(street, t), x = A0.x, y = A0.y
  const near = own ? null : state.requests.filter(q => isOpen(q) && q.category === category && Math.hypot(q.x - x, q.y - y) < 40)
    .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]
  const cat = CATEGORIES[category]
  const dist = near ? Math.round(Math.hypot(near.x - x, near.y - y) * 4.2) : null
  const steps = [
    { label: 'Read the report', detail: `"${text.slice(0, 80)}${text.length > 80 ? '…' : ''}"`, tool: '311 intake' },
    { label: 'Classify it', detail: `${cat.label} · confidence ${category === 'pothole' ? 96 : 91}%`, tool: null },
    { label: 'Find the location', detail: `${A0.address}, ${districtName(A0.district)}`, tool: 'GIS' },
    { label: 'Look for duplicates', detail: near ? `Match: ${near.id}, ${dist} m away, ${near.reports.length} earlier reports` : 'No open request within 90 m', tool: '311 intake' },
    { label: near ? 'Merge and add an upvote' : 'Open a new request', detail: near ? `Added to ${near.id}` : `Routed to ${DEPARTMENTS[cat.dept].name}`, tool: 'Work order system' },
    { label: 'Reply to the resident', detail: 'Status, time estimate and why', tool: 'SMS / email' },
  ]
  update(s => { s.running = { id: runId, steps: steps.map(st => ({ ...st, done: false })), text, category, street, startedAt: s.now, result: null } }, { persist: false })
  return new Promise(resolve => {
    let i = 0
    const tick = () => {
      if (!state.running || state.running.id !== runId) return resolve(null)
      update(s => { s.running.steps[i].done = true }, { persist: false })
      i++
      if (i < steps.length) return setTimeout(tick, STEP_MS)
      let result
      update(s => {
        const rid = `RPT-${++s.seq}`
        s.now += 2 * 60e3
        if (near) {
          const q = req(s, near.id)
          const before = snap(s, [q.id])
          s.reports.push({ id: rid, reqId: q.id, residentId: s.priya, residentName: 'Priya Shah', text, channel, at: s.now, photo })
          q.reports.push(rid)
          q.upvotes++
          if (!s.upvoted.includes(q.id)) s.upvoted.push(q.id)
          if (!s.following.includes(q.id)) s.following.push(q.id)
          tl(q, s.now, `Report ${rid} from Priya Shah merged (${dist} m away, photo match 0.93)`)
          const e = log(s, { kind: 'merge', text: `Merged a new report into ${q.id} (${cat.label}, ${q.address})`, why: `Same category, ${dist} m from the existing request, photo similarity 0.93. Upvote added for the resident.`, reqId: q.id, tool: '311 intake', before, createdReports: [rid] })
          s.stats.merged++
          const p = priorityOf(q, s)
          const eta = etaOf(q, s)
          result = { kind: 'merged', reqId: q.id, count: q.reports.length, eta, level: p.level, auditId: e.id }
          s.inbox = s.inbox || []
          s.inbox.unshift({ id: nextId(s, 'M'), at: s.now, reqId: q.id, text: `Thanks, Priya. ${q.reports.length - 1} neighbors already reported this pothole, so I added your report and your upvote to ${q.id}. It is High priority because it is on a school bus route. Estimated repair: ${eta.text.toLowerCase()}.` })
          toast(s, `Agent merged Priya's report into ${q.id}`, 'agent', `/ops/requests/${q.id}`)
        } else {
          const id = `REQ-${++s.seq}`
          const q = { id, category, dept: cat.dept, street, address: A0.address, x: Math.round(x), y: Math.round(y), district: A0.district, status: 'new', reports: [rid], upvotes: 1, createdAt: s.now, confidence: 0.91, flags: [], timeline: [], override: null }
          s.requests.push(q)
          s.reports.push({ id: rid, reqId: id, residentId: s.priya, residentName: 'Priya Shah', text, channel, at: s.now, photo })
          s.upvoted.push(id); s.following.push(id)
          tl(q, s.now, `Opened from report ${rid}; routed to ${DEPARTMENTS[cat.dept].name}`)
          const e = log(s, { kind: 'route', text: `Opened ${id} (${cat.label}) and routed it to ${DEPARTMENTS[cat.dept].short}`, why: `No open ${cat.label.toLowerCase()} request within 90 m. ${DEPARTMENTS[cat.dept].name} owns this category.`, reqId: id, tool: 'Work order system', created: [id], createdReports: [rid] })
          s.stats.routed++
          const eta = etaOf(q, s)
          result = { kind: 'new', reqId: id, eta, level: priorityOf(q, s).level, auditId: e.id }
          s.inbox = s.inbox || []
          s.inbox.unshift({ id: nextId(s, 'M'), at: s.now, reqId: id, text: `Thanks, Priya. I opened ${id} and sent it to ${DEPARTMENTS[cat.dept].name}. Estimated time: ${eta.text.toLowerCase()}. I will message you when it is scheduled.` })
          toast(s, `Agent opened ${id} from Priya's report`, 'agent', `/ops/requests/${id}`)
        }
        s.running.result = result
        s.running.finished = true
      })
      setTimeout(() => { if (state.running?.id === runId) clearRun() }, 14000)
      resolve(result)
    }
    setTimeout(tick, STEP_MS)
  })
}
export function clearRun() { update(s => { s.running = null }, { persist: false }) }

// ---------------- coordination manager ----------------
export function decideReview(id, choice, actor = 'Dana Reyes') {
  update(s => {
    const q = req(s, id)
    const before = snap(s, [id])
    if (q.reviewKind === 'route') {
      q.dept = choice
      q.status = 'new'
      tl(q, s.now, `${actor} routed this to ${DEPARTMENTS[choice].name}`, actor)
      notifyResidents(s, q, `Update on ${id}: ${DEPARTMENTS[choice].name} will handle your report. You will hear again when a crew is booked.`)
      log(s, { actor, kind: 'review', text: `${actor} routed ${id} to ${DEPARTMENTS[choice].short}`, why: choice === q.guess ? 'Confirmed the agent\'s suggestion.' : 'Chose the alternative to the agent\'s suggestion. The agent will learn from this correction.', reqId: id, before })
      log(s, { kind: 'route', text: `Sent ${id} to ${DEPARTMENTS[choice].short} with the reviewer's note`, why: 'Routing confirmed by a person.', reqId: id, tool: 'Work order system' })
    } else if (q.reviewKind === 'category') {
      q.category = choice
      q.dept = CATEGORIES[choice].dept
      q.status = 'new'
      tl(q, s.now, `${actor} confirmed category: ${CATEGORIES[choice].label}`, actor)
      log(s, { actor, kind: 'review', text: `${actor} set ${id} to ${CATEGORIES[choice].label}`, why: choice === q.guess ? 'Confirmed the agent\'s suggestion.' : 'Corrected the agent.', reqId: id, before })
      log(s, { kind: 'route', text: `Routed ${id} to ${DEPARTMENTS[q.dept].short}${choice === 'signal' ? ' as urgent' : ''}`, why: choice === 'signal' ? 'Traffic signal faults are a safety risk; Transportation is asked to respond within 1 day.' : 'Category confirmed by a person.', reqId: id, tool: 'Work order system' })
    } else if (q.reviewKind === 'merge') {
      if (choice === 'merge') {
        const target = req(s, q.guess)
        const beforeT = snap(s, [q.guess])
        target.reports.push(...q.reports)
        s.reports.forEach(r => { if (q.reports.includes(r.id)) r.reqId = target.id })
        target.upvotes += q.upvotes
        q.status = 'merged'; q.mergedInto = target.id
        tl(target, s.now, `${actor} merged ${id} into this request`, actor)
        log(s, { actor, kind: 'merge', text: `${actor} merged ${id} into ${target.id}`, why: 'Confirmed duplicate.', reqId: target.id, before: [...before, ...beforeT] })
      } else {
        q.status = 'new'
        tl(q, s.now, `${actor} kept this as a separate request`, actor)
        log(s, { actor, kind: 'review', text: `${actor} kept ${id} separate from ${q.guess}`, why: 'Different walls in the photos.', reqId: id, before })
      }
    }
    delete q.reviewKind
  })
}

export function setWeight(key, val) {
  update(s => { s.rules.weights[key] = val })
}
export function commitWeights(prevTop, actor = 'Dana Reyes') {
  update(s => {
    const top = s.requests.filter(q => ['new', 'accepted'].includes(q.status)).map(q => ({ q, p: priorityOf(q, s) })).sort((a, b) => b.p.score - a.p.score).slice(0, 5).map(x => x.q.id)
    const moved = top.filter(id => !prevTop.includes(id))
    log(s, { actor, kind: 'rules', text: `${actor} changed the priority weights`, why: Object.entries(s.rules.weights).map(([k, v]) => `${FACTOR_LABEL[k]} ${v}`).join(', ') })
    s.rules.version = (s.rules.version || 14) + 1; s.rules.effective = s.now; s.rules.approvedBy = actor
    s.rules.history = [{ v: s.rules.version, at: s.now, by: actor, what: 'Changed the priority weights: ' + Object.entries(s.rules.weights).map(([k, v]) => `${FACTOR_LABEL[k].toLowerCase()} ${v}`).join(', ') }, ...(s.rules.history || [])]
    log(s, { kind: 'priority', text: `Re-ranked ${s.requests.filter(isOpen).length} open requests with the new weights`, why: moved.length ? `${moved.join(', ')} moved into the top 5.` : 'The top 5 did not change.', tool: null })
  })
}
export function setRule(key, val) {
  update(s => { s.rules[key] = val })
}
// Data-quality rules for the intake agent. Every change is logged and can be undone.
export const DATA_DEFAULTS = { trust: { app: 'act', phone: 'act', web: 'act', email: 'act', social: 'signal', legacy: 'check', mail: 'check', sensors: 'act' }, staleDays: 180, matchRadius: 60, redact: true }
export function setDataRule(key, val, actor = 'Dana Reyes') {
  update(s => {
    const before = JSON.parse(JSON.stringify(s.rules.data || DATA_DEFAULTS))
    s.rules.data = s.rules.data || JSON.parse(JSON.stringify(DATA_DEFAULTS))
    if (key.startsWith('trust.')) s.rules.data.trust[key.slice(6)] = val; else s.rules.data[key] = val
    log(s, { actor, kind: 'priority', text: `${actor} changed a data rule: ${key.replace('trust.', 'trust for ')} → ${val}`, why: 'Data-quality rules decide which sources the agent may act on alone.', tool: 'Data rules', before: { rulesData: before } })
  })
}

export function overridePriority(id, level, actor) {
  update(s => {
    const q = req(s, id)
    const before = snap(s, [id])
    q.override = level ? { level, by: actor, at: s.now } : null
    tl(q, s.now, level ? `${actor} set priority to ${level}` : `${actor} cleared the priority override`, actor)
    log(s, { actor, kind: 'override', text: level ? `${actor} overrode ${id} priority to ${level}` : `${actor} cleared the override on ${id}`, why: 'Manual override. The agent keeps the score for reference.', reqId: id, before })
  })
}

// ---------------- department ----------------
export function accept(id, actor = 'Marcus Lee') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    q.status = 'accepted'
    tl(q, s.now, `${actor} accepted`, actor)
    log(s, { actor, kind: 'accept', text: `${actor} accepted ${id}`, why: 'Accepted from the agent\'s queue.', reqId: id, before })
  })
}
export function schedule(id, crewId, whenDays, actor = 'Marcus Lee') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    const crew = s.crews.find(c => c.id === crewId)
    q.status = 'scheduled'; q.crew = crewId; q.scheduledFor = s.now + whenDays * D
    crew.status = 'assigned'; crew.on = id
    const day = whenDays < 0.6 ? 'today' : whenDays < 1.6 ? 'tomorrow' : `in ${whenDays} days`
    tl(q, s.now, `${actor} scheduled ${crew.name} for ${day}`, actor)
    log(s, { actor, kind: 'schedule', text: `${actor} scheduled ${crew.name} on ${id} for ${day}`, why: 'Scheduled by the department.', reqId: id, before })
    const n = notifyResidents(s, q, `Update on ${id} (${q.address}): a ${DEPARTMENTS[q.dept].short} crew is scheduled for ${day}. ${q.reports.length} reports and ${q.upvotes} upvotes helped move it up.`)
    log(s, { kind: 'notify', text: `Told ${n + q.reports.length - 1} residents that ${id} is scheduled for ${day}`, why: 'Residents who reported or follow a request get an update when it is scheduled.', reqId: id, tool: 'SMS / email' })
  })
}
export function start(id, actor = 'Marcus Lee') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    q.status = 'in_progress'
    tl(q, s.now, 'Crew on site', actor)
    log(s, { actor, kind: 'start', text: `${actor} marked ${id} in progress`, why: 'Crew on site.', reqId: id, before })
  })
}
export function resolve(id, actor = 'Marcus Lee', note = '') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    q.status = 'resolved'; q.resolvedAt = s.now; q.afterPhoto = true; q.fixNote = note || (q.category === 'pothole' ? 'Cut out the damaged area, filled and compacted hot asphalt.' : 'Repaired and inspected on site.')
    const crew = s.crews.find(c => c.on === id); if (crew) { crew.status = 'available'; delete crew.on }
    tl(q, s.now, `Fixed, with an after photo: ${q.fixNote}`, actor)
    log(s, { actor, kind: 'resolve', text: `${actor} marked ${id} fixed with an after photo`, why: q.fixNote, reqId: id, before })
    const n = notifyResidents(s, q, `${id} at ${q.address} has been fixed. Here is the crew's photo. Does it look right to you? Tap "Yes, it's fixed" or "Still a problem".`)
    log(s, { kind: 'notify', text: `Sent the after photo to ${n + q.reports.length - 1} residents and asked them to confirm`, why: 'A request is only closed when a resident confirms, or after 3 days with no reply.', reqId: id, tool: 'SMS / email' })
  })
}
export function crewFix(id, actor = 'Public Works crew 2') {
  update(s => {
    const q = req(s, id)
    if (q.scheduledFor && q.scheduledFor > s.now) moveClock(s, q.scheduledFor - s.now)
    moveClock(s, 40 * 60e3)
    q.status = 'in_progress'
    tl(q, s.now, `${actor} checked in on site`, actor)
    log(s, { actor, kind: 'start', text: `${actor} checked in at ${q.address}`, why: 'GPS check-in from the crew app.', reqId: id, tool: 'Work order system' })
    moveClock(s, 55 * 60e3)
  })
  resolve(id, actor)
}
// Crew app: heading to the job. Residents get a heads-up with the crew's ETA.
export function crewEnRoute(id, mins = 15, actor = 'Tom Brennan (Public Works crew 2)') {
  update(s => {
    const q = req(s, id)
    if (q.scheduledFor && q.scheduledFor > s.now) moveClock(s, q.scheduledFor - s.now)
    q.enRoute = s.now
    tl(q, s.now, `${actor} is on the way (about ${mins} min)`, actor)
    log(s, { actor, kind: 'start', text: `${actor} started driving to ${q.address}`, why: 'Crew tapped "Start route" in the crew app.', reqId: id, tool: 'Crew app' })
    const n = notifyResidents(s, q, `A crew is on the way to ${q.address} (about ${mins} minutes).`)
    log(s, { kind: 'notify', text: `Told ${n + q.reports.length - 1} residents a crew is on the way`, why: 'Residents hear about every change.', reqId: id, tool: 'SMS / email' })
  })
}
// Crew app: can't finish. The department gets the problem; residents get an honest new estimate.
export function crewBlock(id, reason, actor = 'Tom Brennan (Public Works crew 2)') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    moveClock(s, 25 * 60e3)
    q.status = 'scheduled'; q.flags = [...new Set([...q.flags, 'blocked'])]; q.blocked = reason
    q.scheduledFor = s.now + 24 * 36e5
    tl(q, s.now, `${actor} could not finish: ${reason}`, actor)
    log(s, { actor, kind: 'escalate', text: `${actor} flagged ${id}: ${reason}`, why: 'The crew found something on site that needs a decision. The department was asked to rebook.', reqId: id, tool: 'Crew app', before })
    const n = notifyResidents(s, q, `Update on ${id}: the crew found a bigger problem on site (${reason.toLowerCase()}). The city is rebooking it; new estimate tomorrow.`)
    log(s, { kind: 'notify', text: `Told ${n + q.reports.length - 1} residents about the delay on ${id}`, why: 'An honest new date beats silence.', reqId: id, tool: 'SMS / email' })
    toast(s, `Crew flagged ${id}: ${reason}`, 'warn', `/ops/requests/${id}`)
  })
}
// Crew app: check in on site. If the job is booked for later, the demo clock jumps to it.
export function crewCheckIn(id, actor = 'Tom Brennan (Public Works crew 2)') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    if (q.scheduledFor && q.scheduledFor > s.now) moveClock(s, q.scheduledFor - s.now)
    moveClock(s, 20 * 60e3)
    q.status = 'in_progress'
    tl(q, s.now, `${actor} checked in on site`, actor)
    log(s, { actor, kind: 'start', text: `${actor} checked in at ${q.address}`, why: 'GPS check-in from the crew app. Residents see it in the app; no extra text is sent.', reqId: id, tool: 'Crew app', before })
  })
}
export function crewClose(id, note, actor = 'Tom Brennan (Public Works crew 2)') {
  update(s => { moveClock(s, 50 * 60e3) })
  resolve(id, actor, note)
}
export function confirmFix(id, ok) {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    if (ok) {
      q.status = 'closed'; q.closedAt = s.now
      tl(q, s.now, 'Priya Shah confirmed it is fixed', 'Priya Shah')
      log(s, { actor: 'Priya Shah', kind: 'confirm', text: `Priya Shah confirmed ${id} is fixed`, why: 'Resident confirmation from the app.', reqId: id, before })
      log(s, { kind: 'resolve', text: `Closed ${id}: fixed and confirmed by a resident`, why: `Reported ${((q.closedAt - q.createdAt) / D).toFixed(1)} days ago; target was ${CATEGORIES[q.category].target} days.`, reqId: id, tool: 'Work order system' })
      s.inbox.unshift({ id: nextId(s, 'M'), at: s.now, reqId: id, text: `Thanks for confirming, Priya. ${id} is closed.` })
    } else {
      q.status = 'accepted'; q.flags.push('reopened'); delete q.scheduledFor
      tl(q, s.now, 'Priya Shah says it is still a problem', 'Priya Shah')
      log(s, { actor: 'Priya Shah', kind: 'reopen', text: `Priya Shah reported ${id} is still a problem`, why: 'Resident feedback from the app.', reqId: id, before })
      log(s, { kind: 'reopen', text: `Reopened ${id} and sent it back to ${DEPARTMENTS[q.dept].short} with the resident's note`, why: 'A resident disagreed with the fix, so the agent does not close it.', reqId: id, tool: 'Work order system' })
      s.inbox.unshift({ id: nextId(s, 'M'), at: s.now, reqId: id, text: `Sorry about that. I reopened ${id} and sent it back to the crew. You will get a new time soon.` })
    }
  })
}

// One shared description of where a request is in its life.
export const STAGES = [
  { key: 'reported', label: 'Reported', who: 'Resident' },
  { key: 'triaged', label: 'Sorted by AI', who: 'PCC agent' },
  { key: 'accepted', label: 'Accepted', who: 'Department' },
  { key: 'scheduled', label: 'Scheduled', who: 'Department' },
  { key: 'onsite', label: 'Crew working', who: 'Crew' },
  { key: 'fixed', label: 'Fixed', who: 'Crew' },
  { key: 'confirmed', label: 'Confirmed', who: 'Resident' },
]
export const STAGE_IX = { review: 1, new: 2, accepted: 3, scheduled: 4, in_progress: 5, resolved: 6, closed: 7, merged: 1 }
export function reroute(id, dept, note, actor = 'Marcus Lee') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    q.dept = dept; q.status = 'new'
    tl(q, s.now, `${actor} rerouted to ${DEPARTMENTS[dept].name}: ${note}`, actor)
    log(s, { actor, kind: 'reroute', text: `${actor} rerouted ${id} to ${DEPARTMENTS[dept].short}`, why: note || 'No note.', reqId: id, before })
    notifyResidents(s, q, `Update on ${id}: your report was transferred to ${DEPARTMENTS[dept].name}${note ? ` (${note})` : ''}. Your place in line is kept.`, actor)
    log(s, { kind: 'learn', text: `Noted the correction on ${id} for future routing`, why: `Similar reports will lean toward ${DEPARTMENTS[dept].short}.`, reqId: id })
  })
}
export function unmerge(id, reportId, actor = 'Marcus Lee') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    const rpt = s.reports.find(r => r.id === reportId)
    const nid = `REQ-${++s.seq}`
    q.reports = q.reports.filter(r => r !== reportId); q.upvotes = Math.max(0, q.upvotes - 1)
    const nq = { ...structuredClone(q), id: nid, reports: [reportId], upvotes: 1, timeline: [], status: 'new', createdAt: rpt.at, scheduledFor: undefined, crew: undefined }
    rpt.reqId = nid
    s.requests.push(nq)
    tl(q, s.now, `${actor} split report ${reportId} into ${nid}`, actor)
    log(s, { actor, kind: 'unmerge', text: `${actor} split ${reportId} out of ${id} into ${nid}`, why: 'Not the same problem.', reqId: id, before, created: [nid] })
  })
}
export function editMessageAndSend(id, text, actor) {
  update(s => {
    const q = req(s, id)
    tl(q, s.now, `${actor} edited and sent the resident update`, actor)
    const n = notifyResidents(s, q, text, actor)
    log(s, { actor, kind: 'notify', text: `${actor} sent an edited update to ${n + q.reports.length - 1} residents on ${id}`, why: 'Edited the agent\'s draft before sending.', reqId: id })
  })
}

// ---------------- staff console actions ----------------
// Accept (if needed) and book a crew in one step, so one undo puts it all back.
export function assign(id, crewId, whenDays, actor) {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    const wasNew = q.status === 'new'
    const crew = s.crews.find(c => c.id === crewId)
    q.status = 'scheduled'; q.crew = crewId; q.scheduledFor = s.now + whenDays * D
    q.flags = q.flags.filter(f => f !== 'escalated')
    crew.status = 'assigned'; crew.on = id
    const day = whenDays < 0.6 ? 'today' : whenDays < 1.6 ? 'tomorrow' : new Date(q.scheduledFor).toLocaleDateString('en-US', { weekday: 'long' })
    tl(q, s.now, `${actor} ${wasNew ? 'accepted it and ' : ''}assigned ${crew.name} for ${day}`, actor)
    log(s, { actor, kind: 'schedule', text: `${actor} ${wasNew ? 'accepted and ' : ''}assigned ${crew.name} to ${id} for ${day}`, why: `Assigned from the staff console${wasNew ? ' straight from the AI\'s queue' : ''}.`, reqId: id, before })
    const n = notifyResidents(s, q, `Update on ${id} (${q.address}): a ${DEPARTMENTS[q.dept].short} crew is scheduled for ${day}. ${q.reports.length} reports and ${q.upvotes} votes helped move it up.`)
    log(s, { kind: 'notify', text: `Told ${n + q.reports.length - 1} residents that ${id} is scheduled for ${day}`, why: 'Residents are told when a crew is booked.', reqId: id, tool: 'SMS / email' })
  })
}
// Book the earliest free crew today, because the promise to residents is about to run out.
export function expedite(id, actor) {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    const crews = s.crews.filter(c => c.dept === q.dept)
    const crew = crews.find(c => c.status === 'available') || crews[0]
    q.status = 'scheduled'; q.crew = crew.id; q.scheduledFor = s.now + 3 * H
    q.flags = q.flags.filter(f => f !== 'escalated')
    crew.status = 'assigned'; crew.on = id
    tl(q, s.now, `${actor} expedited it: ${crew.name} today`, actor)
    log(s, { actor, kind: 'expedite', text: `${actor} expedited ${id}: ${crew.name} today`, why: 'The commitment to residents was about to run out.', reqId: id, before })
    const n = notifyResidents(s, q, `Update on ${id} (${q.address}): a ${DEPARTMENTS[q.dept].short} crew is scheduled for today.`)
    log(s, { kind: 'notify', text: `Told ${n + q.reports.length - 1} residents that ${id} is scheduled for today`, why: 'Residents are told when a crew is booked.', reqId: id, tool: 'SMS / email' })
  })
}
// Move the date promised to residents, with an honest message.
export function changeCommitment(id, days, text, actor) {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    q.createdAt += days * D
    q.flags = q.flags.filter(f => f !== 'escalated' && f !== 'nudged')
    q.promiseMoved = (q.promiseMoved || 0) + days
    tl(q, s.now, `${actor} moved the commitment by ${days} day${days === 1 ? '' : 's'}`, actor)
    log(s, { actor, kind: 'commit', text: `${actor} moved the commitment on ${id} by ${days} day${days === 1 ? '' : 's'}`, why: text, reqId: id, before })
    const n = notifyResidents(s, q, text, actor)
    log(s, { kind: 'notify', text: `Sent the new date for ${id} to ${n + q.reports.length - 1} residents`, why: 'A changed date is always explained to residents.', reqId: id, tool: 'SMS / email' })
  })
}
// After a crew flags a job: rebook it, optionally with another department.
export function rebook(id, { days, with: other, note }, actor) {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    q.flags = q.flags.filter(f => f !== 'blocked'); const reason = q.blocked; delete q.blocked; delete q.enRoute
    q.scheduledFor = s.now + days * D
    if (other) q.coord = other
    const day = days < 1.6 ? 'tomorrow' : new Date(q.scheduledFor).toLocaleDateString('en-US', { weekday: 'long' })
    tl(q, s.now, `${actor} rebooked it for ${day}${other ? ` with ${DEPARTMENTS[other].name}` : ''}`, actor)
    log(s, { actor, kind: 'rebook', text: `${actor} rebooked ${id} for ${day}${other ? ` with ${DEPARTMENTS[other].short}` : ''}`, why: note || reason, reqId: id, before })
    const n = notifyResidents(s, q, `Update on ${id}: the crew found ${String(reason || 'a problem').toLowerCase()}. ${other ? `${DEPARTMENTS[other].name} has to work on it too, so ` : ''}the repair is now set for ${day}.`)
    log(s, { kind: 'notify', text: `Told ${n + q.reports.length - 1} residents the new date and the reason`, why: 'Residents are told when a job is rescheduled, with the reason.', reqId: id, tool: 'SMS / email' })
  })
}
// A dispatcher message to one crew. It shows up in the crew app's Dispatch tab.
export function sendDispatch(crewId, text, actor) {
  update(s => {
    const crew = s.crews.find(c => c.id === crewId)
    const job = s.requests.find(q => q.crew === crewId && ['scheduled', 'in_progress'].includes(q.status))
    log(s, { actor, kind: 'send', text: `${actor}: ${text}`, why: `Message to ${crew.name}.`, reqId: job?.id, crew: crewId, tool: 'Crew app' })
    toast(s, `Sent to ${crew.name}`, 'ok')
  })
}
// ---- demo scenarios ----
export function simulateBlocked() {
  const s = state
  const q = s.requests.find(x => x.crew === 'C-PW2' && x.status === 'scheduled' && !x.flags.includes('blocked'))
    || s.requests.find(x => x.dept === 'publicworks' && x.status === 'scheduled' && !x.flags.includes('blocked'))
  if (!q) return null
  crewBlock(q.id, 'Needs another department: gas line under the patch', `${s.crews.find(c => c.id === q.crew)?.lead || 'Crew lead'} (${s.crews.find(c => c.id === q.crew)?.name || 'crew'})`)
  return q.id
}
export function simulateDeadline() {
  let id = null
  update(s => {
    const q = req(s, 'REQ-1877')?.status === 'accepted' ? req(s, 'REQ-1877') : s.requests.find(x => ['new', 'accepted'].includes(x.status) && x.category !== 'snow')
    id = q.id
    q.createdAt = s.now + 4 * H - CATEGORIES[q.category].target * D
    if (!q.flags.includes('nudged')) q.flags.push('nudged'); q.nudgedAt = s.now - 6 * H
    tl(q, s.now, `4 hours left on the commitment; ${DEPARTMENTS[q.dept].short} was reminded this morning`)
    log(s, { kind: 'nudge', text: `${id} has 4 hours left on its commitment and no crew. Told the ${DEPARTMENTS[q.dept].short} supervisor`, why: `${DEPARTMENTS[q.dept].name} was reminded 6 hours ago. The rule: remind once, then put it in front of a person.`, reqId: id, tool: 'Work order system' })
    s.stats.nudges++
    toast(s, `${id} is about to miss its commitment`, 'warn', '/ops?tab=overdue')
  })
  return id
}
export function simulateUnsure() {
  const open = state.requests.find(q => q.status === 'review')
  if (open) return open.id
  let id = null
  update(s => {
    id = `REQ-${++s.seq}`
    const A = addressOnStreet('forbes', 0.62)
    const rid = `RPT-${++s.seq}`
    s.reports.push({ id: rid, reqId: id, residentId: s.residents[4].id, residentName: s.residents[4].name, text: 'Water pooling around the tree roots on the sidewalk, roots lifting the pavement', channel: 'App', at: s.now })
    s.requests.push({ id, category: 'sidewalk', dept: 'publicworks', street: 'forbes', address: A.address, x: Math.round(A.x), y: Math.round(A.y), district: A.district, status: 'review', reviewKind: 'route', guess: 'parks', alt: 'publicworks', confidence: 0.62, reviewNote: 'Tree roots (Parks) lifting the sidewalk (Public Works). Both teams could own it.', reports: [rid], upvotes: 1, downvotes: 0, createdAt: s.now, flags: [], timeline: [], override: null })
    log(s, { kind: 'review', text: `Asked a person to decide ${id}: Parks or Public Works?`, why: 'Confidence 62% is below the threshold.', reqId: id })
  })
  return id
}

// ---------------- snow ----------------
const ROUTE_HOURS = { emergency: 1.5, arterial: 2, residential: 2.5 }
const KIND_RANK = { emergency: 0, arterial: 1, residential: 2 }
export function previewPlan(s) { return planRoutes(s, s.plows.filter(p => p.status !== 'broken').length, s.now + 6 * 36e5) }
function planRoutes(s, plows, startAt) {
  const counts = {}
  s.requests.filter(q => q.category === 'snow' && isOpen(q)).forEach(q => { counts[q.street] = (counts[q.street] || 0) + q.reports.length })
  const routes = STREETS.map(st => {
    const A = addressOnStreet(st.id, 0.5)
    return { street: st.id, name: st.name, kind: st.kind, district: A.district, reports: counts[st.id] || 0, critical: ['baum', 'liberty'].includes(st.id) }
  })
  routes.sort((a, b) => KIND_RANK[a.kind] - KIND_RANK[b.kind] || (b.critical - a.critical) || (b.reports - a.reports) || ((EQUITY[b.district] ?? 0) - (EQUITY[a.district] ?? 0)))
  const free = Array.from({ length: plows }, (_, i) => ({ id: i, t: startAt }))
  const ids = s.plows.filter(p => p.status !== 'broken').map(p => p.id)
  routes.forEach((r, i) => {
    free.sort((a, b) => a.t - b.t)
    const p = free[0]
    r.order = i + 1; r.plow = ids[p.id] || `P-0${p.id + 1}`; r.start = p.t; r.end = p.t + ROUTE_HOURS[r.kind] * H
    p.t = r.end
  })
  return { plows, routes, createdAt: s.now }
}

export function triggerStorm() {
  update(s => {
    if (s.storm) return
    s.storm = { declaredAt: s.now, plan: null, history: [] }
    const streets = ['murray', 'shady', 'walnut', 'ellsworth', 'greenfield', 'morningside', 'stanton', 'bryant', 'grandview']
    let total = 0
    streets.forEach((st, i) => {
      const A = addressOnStreet(st, 0.3 + (i % 3) * 0.2), x = A.x, y = A.y
      const id = `REQ-${++s.seq}`
      const n = 2 + ((i * 5) % 7)
      const ids = []
      for (let k = 0; k < n; k++) {
        const rid = `RPT-${++s.seq}`; ids.push(rid)
        const res = s.residents[(i * 3 + k) % 30]
        s.reports.push({ id: rid, reqId: id, residentId: res.id, residentName: res.name, text: ['Street still not plowed, cars stuck', 'Snow piled up, buses can\'t get through', 'Side street completely blocked by snow'][k % 3], channel: k % 4 === 3 ? 'Phone (311)' : 'App', at: s.now - k * 3 * 60e3 })
      }
      total += n
      s.requests.push({ id, category: 'snow', dept: 'publicworks', street: st, address: STREETS.find(z => z.id === st).name, x: Math.round(x), y: Math.round(y), district: A.district, status: 'accepted', reports: ids, upvotes: n + 3, createdAt: s.now - 40 * 60e3, confidence: 0.98, flags: ['storm'], timeline: [], override: null })
    })
    if (!s.following.includes(s.requests.find(q => q.street === 'murray' && q.category === 'snow').id)) s.following.push(s.requests.find(q => q.street === 'murray' && q.category === 'snow').id)
    s.storm.plan = planRoutes(s, s.plows.filter(p => p.status !== 'broken').length, s.now)
    log(s, { kind: 'storm', text: `Snow emergency: merged ${total} reports into ${streets.length} street requests`, why: 'Many residents reported the same streets within 40 minutes.', tool: '311 intake' })
    log(s, { kind: 'plan', text: `Built a plow plan: ${s.storm.plan.routes.length} routes for ${s.storm.plan.plows} plows`, why: 'Emergency routes and the hospital corridor first, then arterials, then residential streets with the most reports. Within the same class, districts that waited longest this year go first.', tool: 'Fleet tracker' })
    log(s, { kind: 'notify', text: `Posted plow times for every street on the public map`, why: 'Residents can search their street instead of calling 311.', tool: 'Public map' })
    s.stats.merged += total
    toast(s, 'Snow emergency: agent built a plow plan for 8 plows', 'agent', '/ops/crews/snow')
  })
}

export function breakPlows(n = 2) {
  update(s => {
    if (!s.storm) return
    const ready = s.plows.filter(p => p.status !== 'broken')
    ready.slice(-n).forEach(p => { p.status = 'broken' })
    const plan = planRoutes(s, s.plows.filter(p => p.status !== 'broken').length, s.now)
    const diff = plan.routes.map(r => {
      const old = s.storm.plan.routes.find(o => o.street === r.street)
      return { street: r.street, name: r.name, kind: r.kind, district: r.district, before: old.end, after: r.end, delta: (r.end - old.end) / H }
    }).sort((a, b) => b.delta - a.delta)
    const pushed = diff.filter(d => d.delta > 0.25)
    const byDistrict = {}
    diff.forEach(d => { byDistrict[d.district] = Math.max(byDistrict[d.district] || 0, (d.after - s.now) / H) })
    s.proposals.unshift({
      id: nextId(s, 'PR'), kind: 'replan', status: 'pending', at: s.now,
      title: `Re-plan snow routes for ${plan.plows} working plows`,
      summary: `${n} plows (${ready.slice(-n).map(p => p.id).join(', ')}) reported broken. Emergency routes and the hospital corridor keep their times. ${pushed.length} streets move later, by ${Math.max(...pushed.map(d => d.delta)).toFixed(1)} hours at most.`,
      plan, diff, byDistrict,
      checks: [
        { ok: true, text: 'Hospital corridor and emergency routes unchanged' },
        { ok: true, text: `Every district gets its first residential street within ${Math.ceil(Math.max(...Object.values(byDistrict)) )} hours` },
        { ok: true, text: `Residents on ${pushed.length} streets will get a new time when you approve` },
      ],
    })
    ready.slice(-n).forEach(p => log(s, { actor: 'Fleet tracker', kind: 'fleet', text: `${p.id} reported a hydraulic fault`, why: 'Status from the fleet tracker.' }))
    log(s, { kind: 'proposal', text: `Proposed a new plow plan for ${plan.plows} plows; waiting for approval`, why: `Losing ${n} plows pushes ${pushed.length} streets later. Changing every resident's time is a big change, so it needs a person to approve.`, tool: 'Fleet tracker' })
    toast(s, `${n} plows down. The agent proposed a new route plan.`, 'warn', '/ops?tab=approve')
  })
}

export function decideProposal(id, ok, actor = 'Dana Reyes') {
  update(s => {
    const p = s.proposals.find(x => x.id === id)
    p.status = ok ? 'approved' : 'rejected'; p.decidedBy = actor; p.decidedAt = s.now
    if (ok && p.kind === 'replan') {
      s.storm.history.push(s.storm.plan)
      s.storm.plan = p.plan
      log(s, { actor, kind: 'approve', text: `${actor} approved the new plow plan`, why: p.summary })
      const pushed = p.diff.filter(d => d.delta > 0.25)
      let n = 0
      s.requests.filter(q => q.category === 'snow' && isOpen(q) && pushed.some(d => d.street === q.street)).forEach(q => {
        const d = pushed.find(d => d.street === q.street)
        n += notifyResidents(s, q, `Plow update for ${STREETS.find(z => z.id === q.street).name}: two plows broke down, so your street is now expected in about ${Math.round((d.after - s.now) / H)} hours (was ${Math.round((d.before - s.now) / H)}). Emergency routes come first.`) + q.reports.length
      })
      log(s, { kind: 'notify', text: `Sent new plow times to ${n} residents on ${pushed.length} streets`, why: 'Their estimated time changed by more than 15 minutes.', tool: 'SMS / email' })
      log(s, { kind: 'sync', text: 'Sent the new route order to all plow drivers', why: 'Drivers see the updated list in the fleet app.', tool: 'Fleet tracker' })
      toast(s, `Plan approved. ${n} residents got new plow times.`, 'ok')
    } else if (!ok) {
      log(s, { actor, kind: 'reject', text: `${actor} rejected the plow re-plan`, why: 'The current plan stays. The agent will not message residents.' })
    }
  })
}

export function repairPlows() {
  update(s => { s.plows.forEach(p => { p.status = 'ready' }) })
}

// ---------------- time ----------------
const STORY = new Set(['REQ-1877', 'REQ-2041', 'REQ-2050', 'REQ-2056', 'REQ-2058', 'REQ-2060', 'REQ-2062', 'REQ-2064', 'REQ-2066'])
// Demo clock: the story requests age as time moves. The rest of the city is a steady backlog
// (old problems get fixed, new ones arrive at the same rate), so it moves with the clock.
function moveClock(s, ms) {
  s.now += ms
  s.requests.forEach(q => {
    if (STORY.has(q.id) || q.category === 'snow' || !isOpen(q) || s.following.includes(q.id)) return
    q.createdAt += ms
    if (q.scheduledFor) q.scheduledFor += ms
    s.reports.forEach(r => { if (r.reqId === q.id) r.at += ms })
  })
  if (s.storm) s.requests.filter(q => q.category === 'snow' && isOpen(q)).forEach(q => {
    const r = s.storm.plan.routes.find(x => x.street === q.street)
    if (r && r.end <= s.now) { q.status = 'closed'; q.closedAt = r.end; tl(q, r.end, `Plowed by ${r.plow}`, 'Fleet tracker') }
  })
}
export function advance(hours = 12) {
  update(s => {
    moveClock(s, hours * H)
    let answered = 0
    s.requests.filter(q => ['new', 'accepted'].includes(q.status) && q.category !== 'snow').forEach(q => {
      const due = q.createdAt + CATEGORIES[q.category].target * D
      if (s.now > due && !q.flags.includes('nudged')) {
        q.flags.push('nudged'); q.nudgedAt = s.now
        tl(q, s.now, `Overdue: reminded ${DEPARTMENTS[q.dept].name}`)
        log(s, { kind: 'nudge', text: `Reminded ${DEPARTMENTS[q.dept].short} that ${q.id} is overdue`, why: `${CATEGORIES[q.category].label} target is ${CATEGORIES[q.category].target} days; it has been open ${((s.now - q.createdAt) / D).toFixed(1)}. First miss: a reminder to the department.`, reqId: q.id, tool: 'Work order system' })
        s.stats.nudges++
        if (q.id === 'REQ-1877') toast(s, `Agent reminded Parks: ${q.id} is overdue`, 'warn', `/ops/requests/${q.id}`)
        else if (!STORY.has(q.id)) {
          q.status = 'scheduled'; q.scheduledFor = s.now + (0.4 + (q.id.charCodeAt(7) % 3) * 0.3) * D
          tl(q, s.now + 20 * 60e3, `${DEPARTMENTS[q.dept].short} scheduled it after the reminder`, DEPARTMENTS[q.dept].short)
          answered++
        }
      } else if (q.flags.includes('nudged') && !q.flags.includes('escalated') && s.now - q.nudgedAt >= 12 * H) {
        q.flags.push('escalated')
        tl(q, s.now, 'Escalated to the city coordination manager')
        log(s, { kind: 'escalate', text: `Escalated ${q.id} to Dana Reyes: still not scheduled after a reminder`, why: 'Second miss. The rule is: remind the department once, then escalate.', reqId: q.id })
        if (q.id === 'REQ-1877') toast(s, `Agent escalated ${q.id} to operations`, 'warn', '/ops?tab=overdue')
      }
    })
    if (answered) log(s, { kind: 'sync', text: `${answered} departments scheduled late requests after a reminder`, why: 'Most reminders are answered without escalation.', tool: 'Work order system' })
  })
}

// ---------------- undo ----------------
const ALT_DEPT = { code: 'publicworks', water: 'publicworks', transport: 'publicworks', publicworks: 'transport', sanitation: 'publicworks', parks: 'publicworks' }
// What undoing an entry will change, shown before anyone confirms.
export function undoImpact(e, s = state) {
  const out = []
  if (e.split) { out.push(`Splits ${e.split.reports.length} report${e.split.reports.length === 1 ? '' : 's'} out of ${e.split.reqId} into separate requests`); out.push('Sends them to Needs a decision, so a person checks each one') }
  else if (e.unroute) out.push(`Takes ${e.unroute} back from ${DEPARTMENTS[req(s, e.unroute)?.dept]?.name || 'the department'} and asks a person to route it`)
  else if (e.before?.rulesData) out.push('Restores the previous data rules')
  else if (Array.isArray(e.before)) {
    out.push(`Restores ${e.before.map(b => b.id).join(', ')} to how ${e.before.length === 1 ? 'it was' : 'they were'} at ${new Date(e.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`)
    if (['schedule', 'expedite'].includes(e.kind)) out.push('Removes the crew booking from the crew app')
    if ((e.created || []).length) out.push(`Removes ${e.created.join(', ')}`)
  }
  const reqId = e.split?.reqId || e.unroute || e.reqId
  const q = reqId && req(s, reqId)
  if (q && ['schedule', 'expedite', 'commit', 'rebook', 'merge', 'unmerge'].includes(e.kind)) out.push(`Texts ${q.reports.length} resident${q.reports.length === 1 ? '' : 's'} a correction`)
  out.push('Both the original action and the undo stay in the activity log with names')
  return out
}
export function undo(auditId, actor = 'Dana Reyes') {
  update(s => {
    const e = s.audit.find(a => a.id === auditId)
    if (!e || e.undone || !(e.before || e.split || e.unroute)) return
    if (e.split) {
      // an AI merge: the merged-in reports go back to being their own requests
      const q = req(s, e.split.reqId)
      e.split.reports.forEach(rid => {
        if (!q || !q.reports.includes(rid)) return
        const rpt = s.reports.find(r => r.id === rid)
        const nid = `REQ-${++s.seq}`
        q.reports = q.reports.filter(r => r !== rid); q.upvotes = Math.max(0, q.upvotes - 1)
        s.requests.push({ ...structuredClone(q), id: nid, reports: [rid], upvotes: 1, timeline: [{ at: s.now, text: `${actor} split this out of ${q.id}: the AI merge was undone`, who: actor }], status: 'review', reviewKind: 'merge', guess: q.id, alt: 'new', confidence: 0.6, reviewNote: `${actor} undid the AI's merge into ${q.id}. Decide whether it is the same problem.`, createdAt: rpt.at, scheduledFor: undefined, crew: undefined, flags: [] })
        rpt.reqId = nid
      })
      if (q) tl(q, s.now, `${actor} undid the AI merge of ${e.split.reports.length} report${e.split.reports.length === 1 ? '' : 's'}`, actor)
      e.before = []
    }
    if (e.unroute) {
      // an AI routing: the request goes back to a person to decide
      const q = req(s, e.unroute)
      if (q && isOpen(q)) { q.status = 'review'; q.reviewKind = 'route'; q.guess = q.dept; q.alt = ALT_DEPT[q.dept]; q.confidence = 0.6; q.reviewNote = `${actor} undid the AI's routing. ${DEPARTMENTS[q.dept].name} or ${DEPARTMENTS[q.alt].name}?`; tl(q, s.now, `${actor} undid the AI routing; back to a person to decide`, actor) }
      e.before = []
    }
    if (e.before.rulesData) { s.rules.data = e.before.rulesData; e.before = [] }
    e.before.forEach(b => { const i = s.requests.findIndex(q => q.id === b.id); if (i >= 0) s.requests[i] = b })
    ;(e.created || []).forEach(id => { s.requests = s.requests.filter(q => q.id !== id) })
    ;(e.createdReports || []).forEach(id => { s.reports = s.reports.filter(r => r.id !== id) })
    e.before.forEach(b => b.reports.forEach(rid => { const r = s.reports.find(x => x.id === rid); if (r) r.reqId = b.id }))
    e.undone = true
    const fe = s.feed.find(f => f.id === 'F' + e.id.slice(1)); if (fe) fe.undone = true
    log(s, { actor, kind: 'undo', text: `${actor} undid: ${e.text}`, why: 'Restored the state before that action.', reqId: e.reqId })
    toast(s, 'Undone. The previous state is restored.', 'ok')
  })
}

export function reset() {
  try { localStorage.removeItem(KEY); localStorage.removeItem('pcc-crew') } catch {}
  try { window.dispatchEvent(new Event('pcc-reset')) } catch {}
  state = makeSeed()
  emit()
}
export function setGuided(g) { update(s => { s.guided = g }, { persist: false }) }


// ---------------- city health ----------------
// A 0-100 score per domain from live data: how much is overdue, how old open work is, how much is waiting.
export function healthOf(s = state) {
  const domains = Object.entries(DOMAINS).map(([key, d]) => {
    const all = s.requests.filter(q => CATEGORIES[q.category].domain === key && q.status !== 'merged')
    const open = all.filter(isOpen)
    const overdue = open.filter(q => s.now - q.createdAt > CATEGORIES[q.category].target * D)
    const lateWeight = overdue.reduce((a, q) => a + (['scheduled', 'in_progress'].includes(q.status) ? 0.35 : 1), 0)
    const ageRatio = open.length ? open.reduce((a, q) => a + Math.min(2, (s.now - q.createdAt) / (CATEGORIES[q.category].target * D)), 0) / open.length : 0
    const closed = all.filter(q => q.status === 'closed' && q.closedAt)
    // X5: with nothing closed yet there is no on-time rate, not 0% and not 100%
    const onTime = closed.length ? closed.filter(q => q.closedAt - q.createdAt <= CATEGORIES[q.category].target * D).length / closed.length : null
    const score = Math.round(Math.max(20, Math.min(99, 100 - (lateWeight / Math.max(1, open.length)) * 40 - ageRatio * 22 - Math.min(14, open.length * 0.35) + ((onTime ?? 0.7) - 0.7) * 20)))
    return { key, ...d, score, open: open.length, overdue: overdue.length, closed: closed.length, onTime: onTime === null ? null : Math.round(onTime * 100) }
  })
  const total = domains.reduce((a, d) => a + d.open + 4, 0)
  const index = Math.round(domains.reduce((a, d) => a + d.score * (d.open + 4), 0) / total)
  const districts = DISTRICTS.map(dd => {
    const open = s.requests.filter(q => q.district === dd.id && isOpen(q))
    const wait = open.length ? open.reduce((a, q) => a + (s.now - q.createdAt) / D, 0) / open.length : 0
    const by = {}; open.forEach(q => { by[q.category] = (by[q.category] || 0) + 1 })
    const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0]
    return { id: dd.id, name: dd.name, ll: dd.ll, open: open.length, wait, top: top ? CATEGORIES[top[0]].label : null, high: open.filter(q => priorityOf(q, s).level === 'high').length }
  })
  return { index, domains, districts }
}
export const STATUS_LABEL = { review: 'Needs a decision', new: 'Waiting for department', accepted: 'Accepted', scheduled: 'Scheduled', in_progress: 'Crew working', resolved: 'Fixed, awaiting confirmation', closed: 'Closed', merged: 'Merged' }

// =====================================================================
// The AI at work (outline A1–A6): small tasks it runs on its own, shown live
// in the staff console, and commands a person gives it in plain words.
// =====================================================================
const D_ = 864e5
export const AUTO = [
  ['merge', 'Merge duplicate reports', 'Joins a new report to an open request of the same type within 60 m', 85],
  ['route', 'Send new reports to a department', 'Opens a request and routes it when the type is clear', 80],
  ['notify', 'Tell residents about changes', 'Texts reporters and followers at each step', null],
  ['nudge', 'Chase late work', 'Reminds a department once, then puts it in the inbox', null],
  ['dispatch', 'Book crews for low-priority work', 'Adds low-priority jobs to the crew with the most room', 90],
]
// manual minutes each kind of task used to take (for the "time saved" estimate)
export const MANUAL_MIN = { merge: 3, route: 4, notify: 0.6, nudge: 5, dispatch: 6 }
export function savedHours(st) { return ((st.merged || 0) * MANUAL_MIN.merge + (st.routed || 0) * MANUAL_MIN.route + (st.notified || 0) * MANUAL_MIN.notify + (st.nudges || 0) * MANUAL_MIN.nudge + (st.dispatched || 0) * MANUAL_MIN.dispatch) / 60 }
export function setAuto(key, on, actor) {
  update(s => {
    s.rules.auto = { ...(s.rules.auto || {}), [key]: on }
    const name = AUTO.find(a => a[0] === key)[1]
    log(s, { actor, kind: 'rules', text: `${actor} turned ${on ? 'on' : 'off'} “${name}”`, why: on ? 'The AI does this on its own again.' : 'From now on these go to the inbox for a person.', tool: 'Rules' })
  })
}

const RAND = n => Math.floor(Math.random() * n)
const pickOne = a => a[RAND(a.length)]
const QUIET = ['graffiti', 'trash', 'streetlight', 'sidewalk', 'dumping', 'park', 'vehicle']
// One small task the AI does on its own. Returns the task so the UI can show it running.
export function agentTick() {
  const s = state
  if (s.guided !== null && s.guided !== undefined) return
  if (s.aiPaused) return
  const auto = s.rules.auto || {}
  const kinds = ['merge', 'notify', 'route', 'nudge', 'merge', 'notify', ...(auto.dispatch ? ['dispatch'] : [])]
  const kind = kinds[(s.tickN || 0) % kinds.length]
  const pool = s.requests.filter(q => isOpen(q) && !STORY.has(q.id) && q.category !== 'snow' && !s.following.includes(q.id) && q.status !== 'review')
  let task
  if (kind === 'merge') {
    const q = pickOne(pool.filter(q => q.reports.length < 8)); if (!q) return
    task = { kind, reqId: q.id, verb: auto.merge ? 'Merging a duplicate report into' : 'Checking a likely duplicate of', obj: `${q.id} · ${CATEGORIES[q.category].label.toLowerCase()}, ${q.address}`, steps: ['Read the report', 'Compare photo and place', auto.merge ? 'Merge and add a vote' : 'Hand it to a person'] }
  } else if (kind === 'notify') {
    const q = pickOne(pool.filter(q => ['scheduled', 'accepted'].includes(q.status) && q.reports.length >= 2)); if (!q) return
    task = { kind, reqId: q.id, verb: `Writing an update to ${q.reports.length} residents on`, obj: `${q.id} · ${q.address}`, steps: ['Check the latest status', 'Draft in each resident’s language', 'Send by text and push'] }
  } else if (kind === 'nudge') {
    const q = pickOne(pool.filter(q => ['new', 'accepted'].includes(q.status) && (s.now - q.createdAt) > CATEGORIES[q.category].target * D_ * 0.6)); if (!q) return
    task = { kind, reqId: q.id, verb: `Reminding ${DEPARTMENTS[q.dept].short} about`, obj: `${q.id} · due ${new Date(q.createdAt + CATEGORIES[q.category].target * D_).toLocaleDateString('en-US', { weekday: 'short' })}`, steps: ['Check the promise date', 'Find the supervisor', 'Send the reminder'] }
  } else if (kind === 'route') {
    const cat = pickOne(QUIET), st = pickOne(STREETS)
    task = { kind, cat, street: st.id, verb: auto.route ? 'Routing a new report:' : 'Sorting a new report:', obj: `${CATEGORIES[cat].label.toLowerCase()} on ${st.name}`, steps: ['Read the report', 'Classify and locate', auto.route ? `Send to ${DEPARTMENTS[CATEGORIES[cat].dept].short}` : 'Ask a person to route it'] }
  } else if (kind === 'dispatch') {
    const q = pickOne(pool.filter(q => q.status === 'accepted' && priorityOf(q, s).level === 'low')); if (!q) return
    task = { kind, reqId: q.id, verb: 'Adding to a crew route:', obj: `${q.id} · ${CATEGORIES[q.category].label.toLowerCase()}`, steps: ['Find the crew with room', 'Check the route', 'Book it for this week'] }
  }
  const id = `TK-${Date.now()}`
  update(st => { st.tickN = (st.tickN || 0) + 1; st.tasks = [...(st.tasks || []).slice(-3), { ...task, id, p: 0, done: false }] }, { persist: false })
  const prog = (p) => update(st => { const t = (st.tasks || []).find(x => x.id === id); if (t) t.p = p }, { persist: false })
  setTimeout(() => prog(1), 1300)
  setTimeout(() => prog(2), 2600)
  setTimeout(() => finishTask(id, task), 3900)
}
function finishTask(id, task) {
  update(s => {
    const auto = s.rules.auto || {}
    const t = (s.tasks || []).find(x => x.id === id); if (!t || t.stopped || s.aiPaused) return
    const q = task.reqId && req(s, task.reqId)
    const R = s.residents[RAND(30)]
    if (task.kind === 'merge' && q && isOpen(q)) {
      const rid = `RPT-${++s.seq}`
      s.reports.push({ id: rid, reqId: auto.merge ? q.id : null, residentId: R.id, residentName: R.name, text: pickOne(TEXTS_SHORT[q.category] || ['Same problem as reported before']), channel: pickOne(['App', 'Phone (311)', 'Web']), at: s.now })
      if (auto.merge) {
        q.reports.push(rid); q.upvotes++
        tl(q, s.now, `Report ${rid} from ${R.name} merged (photo match 0.9)`)
        t.result = log(s, { kind: 'merge', text: `Merged a new report into ${q.id} (${CATEGORIES[q.category].label.toLowerCase()}, ${q.address})`, why: 'Same type, under 40 m away, matching photo. Added as a vote.', reqId: q.id, tool: '311 intake', split: { reqId: q.id, reports: [rid] } }).id
        s.stats.merged++
      } else {
        const nid = `REQ-${++s.seq}`
        s.reports[s.reports.length - 1].reqId = nid
        s.requests.push({ ...structuredClone(q), id: nid, reports: [rid], upvotes: 1, timeline: [], status: 'review', reviewKind: 'merge', guess: q.id, alt: 'new', confidence: 0.88, reviewNote: `Auto-merge is off, so a person checks it. It looks like ${q.id}.`, createdAt: s.now, scheduledFor: undefined, crew: undefined, flags: [] })
        t.result = log(s, { kind: 'review', text: `Asked a person to check ${nid} against ${q.id} (auto-merge is off)`, why: 'Merging is switched off in Rules.', reqId: nid }).id
      }
    } else if (task.kind === 'notify' && q) {
      const n = q.reports.length
      t.result = log(s, { kind: 'notify', text: `Sent an update to ${n} residents on ${q.id}: ${q.status === 'scheduled' ? 'crew booked' : 'accepted, crew to follow'}`, why: 'Residents hear about every change without calling 311.', reqId: q.id, tool: 'SMS / email' }).id
      s.stats.notified += n
    } else if (task.kind === 'nudge' && q) {
      if (!q.flags.includes('nudged')) { q.flags.push('nudged'); q.nudgedAt = s.now }
      t.result = log(s, { kind: 'nudge', text: `Reminded ${DEPARTMENTS[q.dept].short} about ${q.id} before its date`, why: `${CATEGORIES[q.category].target}-day promise, ${((s.now - q.createdAt) / D_).toFixed(1)} days open. First a reminder, then a person.`, reqId: q.id, tool: 'Work order system' }).id
      s.stats.nudges++
    } else if (task.kind === 'route') {
      const A = addressOnStreet(task.street, Math.random())
      const nid = `REQ-${++s.seq}`, rid = `RPT-${++s.seq}`, cat = CATEGORIES[task.cat]
      s.reports.push({ id: rid, reqId: nid, residentId: R.id, residentName: R.name, text: pickOne(TEXTS_SHORT[task.cat] || ['Please fix this']), channel: 'App', at: s.now })
      s.requests.push({ id: nid, category: task.cat, dept: cat.dept, street: task.street, address: A.address, x: Math.round(A.x), y: Math.round(A.y), district: A.district, status: auto.route ? 'new' : 'review', reviewKind: auto.route ? undefined : 'route', guess: cat.dept, alt: ALT_DEPT[cat.dept], confidence: 0.9, reviewNote: auto.route ? undefined : 'Auto-routing is off, so a person picks the department.', reports: [rid], upvotes: 1, downvotes: 0, createdAt: s.now, flags: [], timeline: [], override: null })
      t.result = log(s, auto.route
        ? { kind: 'route', text: `Opened ${nid} (${cat.label.toLowerCase()}) and sent it to ${DEPARTMENTS[cat.dept].short}`, why: `Clear type (90% sure). ${DEPARTMENTS[cat.dept].name} owns ${cat.label.toLowerCase()}.`, reqId: nid, tool: 'Work order system', unroute: nid }
        : { kind: 'review', text: `Asked a person to route ${nid} (auto-routing is off)`, why: 'Routing is switched off in Rules.', reqId: nid }).id
      if (auto.route) s.stats.routed++
    } else if (task.kind === 'dispatch' && q && q.status === 'accepted') {
      const crews = s.crews.filter(c => c.dept === q.dept)
      const load = c => s.requests.filter(r => r.crew === c.id && ['scheduled', 'in_progress'].includes(r.status)).length
      const c = [...crews].sort((a, b) => load(a) - load(b))[0]
      if (c) {
        const before = snap(s, [q.id])
        q.status = 'scheduled'; q.crew = c.id; q.scheduledFor = s.now + 3 * D_
        tl(q, s.now, `Booked ${c.name} for later this week (auto-dispatch)`)
        t.result = log(s, { kind: 'schedule', text: `Booked ${c.name} on ${q.id} for later this week`, why: `Low priority, and ${c.name} has the fewest jobs (${load(c) - 1}).`, reqId: q.id, tool: 'Work order system', before }).id
        s.stats.dispatched = (s.stats.dispatched || 0) + 1
      }
    }
    t.done = true; t.p = 3
  })
  setTimeout(() => update(s => { s.tasks = (s.tasks || []).filter(x => x.id !== id) }, { persist: false }), 2600)
}
const TEXTS_SHORT = { pothole: ['Pothole getting bigger', 'Deep hole in the lane'], sidewalk: ['Lifted slab, tripping hazard'], streetlight: ['Light out on this block', 'Streetlight flickering'], trash: ['Pickup missed again'], dumping: ['Mattress dumped in the alley'], graffiti: ['New tags on the wall'], park: ['Bench broken'], vehicle: ['Car has not moved in weeks'], tree: ['Branch down'], flood: ['Drain blocked'], sign: ['Sign bent'] }

// ---------- commands: a person tells the AI what to do (A5) ----------
const nextMonday = now => { const d = new Date(now); const add = ((8 - d.getDay()) % 7) || 7; d.setDate(d.getDate() + add); d.setHours(9, 0, 0, 0); return d.getTime() }
export const COMMANDS = [
  { k: 'murray', text: 'Send an update to everyone who reported on Murray Ave', re: /murray|update|tell|message|text/i },
  { k: 'defer', text: 'Move today’s low-priority potholes to next week', re: /low|defer|next week|postpone|move/i },
  { k: 'accept', text: 'Accept every new request the AI is over 90% sure about', re: /accept|sure|90|confiden/i },
  { k: 'summary', text: 'Summarize Squirrel Hill today', re: /summar|squirrel|situation|brief|overview/i },
  { k: 'balance', text: 'Balance the load across Public Works crews', re: /balance|even|load|crews?/i },
]
export function matchCommand(t) { const x = (t || '').trim(); if (x.length < 4) return null; return COMMANDS.find(c => c.text.toLowerCase() === x.toLowerCase()) || COMMANDS.find(c => c.re.test(x)) || null }
const pwLoad = (s, c) => s.requests.filter(r => r.crew === c.id && ['scheduled', 'in_progress'].includes(r.status)).length
// What the AI would do, before anyone says yes: steps, what it touches, who hears.
export function planCommand(k, s = state) {
  if (k === 'murray') {
    const qs = s.requests.filter(q => q.street === 'murray' && isOpen(q))
    const people = qs.reduce((a, q) => a + q.reports.length, 0)
    return { title: 'Update everyone on Murray Ave', touches: `${qs.length} open request${qs.length === 1 ? '' : 's'}`, notifies: people, undo: false,
      steps: [`Find open requests on Murray Ave (${qs.length})`, `Collect the ${people} residents who reported or follow them`, 'Write one update per request with its status and date', 'Send by text and push, in each resident’s language'] }
  }
  if (k === 'defer') {
    const qs = s.requests.filter(q => q.category === 'pothole' && ['new', 'accepted', 'scheduled'].includes(q.status) && !q.flags.includes('blocked') && priorityOf(q, s).level === 'low' && !STORY.has(q.id))
    const people = qs.reduce((a, q) => a + q.reports.length, 0)
    return { title: 'Move low-priority potholes to next week', touches: `${qs.length} pothole${qs.length === 1 ? '' : 's'}`, notifies: people, undo: true,
      steps: [`Find low-priority potholes due this week (${qs.length})`, 'Check none is near a school, hospital or bus stop', `Rebook them for ${new Date(nextMonday(s.now)).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}`, `Tell the ${people} residents the new date and why`] }
  }
  if (k === 'accept') {
    const qs = s.requests.filter(q => q.status === 'new' && q.confidence >= 0.9)
    return { title: 'Accept the requests the AI is sure about', touches: `${qs.length} request${qs.length === 1 ? '' : 's'}`, notifies: 0, undo: true,
      steps: [`Find new requests at 90% confidence or more (${qs.length})`, 'Check each one’s department and type again', 'Accept them for their departments', 'Leave crew booking to each department'] }
  }
  if (k === 'summary') {
    const qs = s.requests.filter(q => q.district === 'squirrelhill' && isOpen(q))
    return { title: 'Summary: Squirrel Hill today', touches: `${qs.length} open requests`, notifies: 0, undo: false, readOnly: true,
      steps: [`Read the ${qs.length} open requests in Squirrel Hill`, 'Group them by type and status', 'Check crews booked there today', 'Write a short summary'] }
  }
  if (k === 'balance') {
    const crews = s.crews.filter(c => c.dept === 'publicworks')
    const loads = crews.map(c => `${c.name.replace('Public Works ', '')} ${pwLoad(s, c)}`).join(', ')
    return { title: 'Balance Public Works crews', touches: `${crews.length} crews (${loads})`, notifies: 0, undo: true,
      steps: ['Count booked jobs per crew', 'Pick jobs that sit closer to a lighter crew', 'Move them, keeping in-progress work in place', 'Send each crew its new route'] }
  }
  return null
}
export function runCommand(k, actor) {
  let out = null
  update(s => {
    const tag = `${actor} asked the AI`
    if (k === 'murray') {
      const qs = s.requests.filter(q => q.street === 'murray' && isOpen(q))
      let n = 0
      qs.forEach(q => { const e = etaOf(q, s); n += notifyResidents(s, q, `Update on ${q.id} (${q.address}): ${q.status === 'scheduled' ? `a crew is booked, ${e.text.toLowerCase()}` : q.status === 'in_progress' ? 'a crew is on site now' : `the city is on it. Estimated: ${e.text.toLowerCase()}`}.`) + q.reports.length - 1 })
      s.stats.notified += n
      const e = log(s, { kind: 'notify', text: `Sent updates to ${n} residents on ${qs.length} Murray Ave requests`, why: `${tag}: “Send an update to everyone who reported on Murray Ave”.`, tool: 'SMS / email', asked: actor })
      out = { text: `Sent ${n} updates on ${qs.length} requests.`, auditId: e.id }
    } else if (k === 'defer') {
      const qs = s.requests.filter(q => q.category === 'pothole' && ['new', 'accepted', 'scheduled'].includes(q.status) && !q.flags.includes('blocked') && priorityOf(q, s).level === 'low' && !STORY.has(q.id))
      const before = snap(s, qs.map(q => q.id)), when = nextMonday(s.now)
      let n = 0
      qs.forEach(q => { q.scheduledFor = when; if (q.status !== 'scheduled') q.status = q.status; tl(q, s.now, `Moved to next week by the AI (asked by ${actor})`); n += notifyResidents(s, q, `Update on ${q.id}: this pothole is low risk, so the repair moved to ${new Date(when).toLocaleDateString('en-US', { weekday: 'long' })} to make room for urgent ones.`); n += q.reports.length })
      const e = log(s, { kind: 'commit', text: `Moved ${qs.length} low-priority potholes to next week and told ${n} residents`, why: `${tag}. None is near a school, hospital or bus stop.`, before, asked: actor })
      out = { text: `Moved ${qs.length} potholes, told ${n} residents.`, auditId: e.id }
    } else if (k === 'accept') {
      const qs = s.requests.filter(q => q.status === 'new' && q.confidence >= 0.9)
      const before = snap(s, qs.map(q => q.id))
      qs.forEach(q => { q.status = 'accepted'; tl(q, s.now, `Accepted by the AI for ${DEPARTMENTS[q.dept].short} (asked by ${actor})`) })
      const e = log(s, { kind: 'accept', text: `Accepted ${qs.length} requests the AI was over 90% sure about`, why: `${tag}. Departments still book their own crews.`, before, asked: actor })
      out = { text: `Accepted ${qs.length} requests.`, auditId: e.id }
    } else if (k === 'summary') {
      const qs = s.requests.filter(q => q.district === 'squirrelhill' && isOpen(q))
      const by = {}; qs.forEach(q => { by[q.category] = (by[q.category] || 0) + 1 })
      const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${n} ${CATEGORIES[c].label.toLowerCase()}`)
      const high = qs.filter(q => priorityOf(q, s).level === 'high')
      const today = qs.filter(q => q.scheduledFor && q.scheduledFor - s.now < D_ * 0.7)
      const oldest = [...qs].sort((a, b) => a.createdAt - b.createdAt)[0]
      out = { text: 'Summary ready.', summary: [
        `${qs.length} open requests: ${top.join(', ')}.`,
        `${high.length} high priority${high.length ? `, led by ${high[0].id} (${CATEGORIES[high[0].category].label.toLowerCase()}, ${high[0].address})` : ''}.`,
        `${today.length} job${today.length === 1 ? '' : 's'} booked for today.`,
        oldest ? `Oldest: ${oldest.id}, open ${((s.now - oldest.createdAt) / D_).toFixed(1)} days.` : '',
      ].filter(Boolean) }
      log(s, { kind: 'learn', text: 'Wrote a summary of Squirrel Hill for ' + actor, why: tag + '. Read only, nothing changed.', asked: actor })
    } else if (k === 'balance') {
      const crews = s.crews.filter(c => c.dept === 'publicworks')
      const moved = []; const ids = new Set()
      for (let i = 0; i < 6; i++) {
        const sorted = [...crews].sort((a, b) => pwLoad(s, b) - pwLoad(s, a)); const hi = sorted[0], lo = sorted[sorted.length - 1]
        if (pwLoad(s, hi) - pwLoad(s, lo) <= 1) break
        const lastOn = s.requests.filter(r => r.crew === lo.id && ['scheduled', 'in_progress'].includes(r.status))
        const anchor = lastOn[0] || { x: 500, y: 300 }
        const job = s.requests.filter(r => r.crew === hi.id && r.status === 'scheduled' && !r.enRoute && !STORY.has(r.id)).sort((a, b) => Math.hypot(a.x - anchor.x, a.y - anchor.y) - Math.hypot(b.x - anchor.x, b.y - anchor.y))[0]
        if (!job) break
        ids.add(job.id); moved.push([job.id, hi.name, lo.name])
      }
      const before = snap(s, [...ids])
      moved.forEach(([id, , to]) => { const q = req(s, id); q.crew = crews.find(c => c.name === to).id; tl(q, s.now, `Moved to ${to} to balance the day (asked by ${actor})`) })
      const e = log(s, { kind: 'schedule', text: `Moved ${moved.length} job${moved.length === 1 ? '' : 's'} between Public Works crews to even out the day`, why: `${tag}. ${moved.map(m => `${m[0]}: ${m[1].replace('Public Works ', '')} → ${m[2].replace('Public Works ', '')}`).join('; ') || 'Loads were already even.'}`, before, asked: actor, tool: 'Crew app' })
      out = { text: moved.length ? `Moved ${moved.length} jobs. About ${moved.length * 20} minutes less driving.` : 'Loads were already even.', auditId: e.id }
    }
  })
  return out
}

// ---------- one source for owner and times (X1, X3) ----------
// The department is only "the owner" once it is confirmed; before that it is a candidate.
export function ownerOf(q) {
  if (q.status === 'review' && q.reviewKind === 'route') return { confirmed: false, short: 'To confirm', text: `To confirm: ${DEPARTMENTS[q.guess].short} or ${DEPARTMENTS[q.alt].short}`, res: 'The city is confirming which team handles this' }
  if (q.status === 'review') return { confirmed: false, short: 'To confirm', text: `${DEPARTMENTS[q.dept].short} (type to confirm)`, res: 'The city is confirming what kind of problem this is' }
  return { confirmed: true, short: DEPARTMENTS[q.dept].short, text: DEPARTMENTS[q.dept].name, res: DEPARTMENTS[q.dept].name }
}
const fmtDay = t => new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
const WORK_H = { pothole: 1.0, sidewalk: 3, sign: 1, signal: 2, streetlight: 1, vehicle: 1, leak: 4, flood: 2, sewer: 3, trash: 0.5, dumping: 1.5, graffiti: 2, tree: 2.5, park: 2, building: 2, heat: 1, noise: 0.5, rodent: 1.5, snow: 1 }
// Three different times, never mixed: the city's promise, the live estimate, the crew's work.
export function timesOf(q, s = state) {
  const cat = CATEGORIES[q.category]
  const due = q.createdAt + cat.target * D_
  const done = ['resolved', 'closed'].includes(q.status)
  const booked = !!q.scheduledFor && ['scheduled', 'in_progress'].includes(q.status)
  const e = etaOf(q, s)
  return {
    due, dueText: fmtDay(due), late: !done && s.now > due, hoursLeft: (due - s.now) / 36e5,
    booked, eta: e, etaText: done ? 'Fixed' : q.status === 'in_progress' ? 'Crew on site now' : booked ? `${e.text}${q.scheduledFor ? ` · ${fmtDay(q.scheduledFor)}` : ''}` : 'Not scheduled yet',
    queueText: !booked && !done && q.status !== 'review' ? e.text.toLowerCase() : null,
    work: WORK_H[q.category] || 1.5,
  }
}
// X9: someone without permission asks for a change instead of facing a dead button.
export function requestChange(what, actor, to = 'a handler') {
  update(s => {
    log(s, { actor, kind: 'send', text: `${actor} asked ${to} to ${what}`, why: 'Sent from a read-only view. The request waits in their inbox.' })
    toast(s, `Sent to ${to}. You will see it in the activity log.`, 'ok')
  })
}
// X19: staff ask residents for something the report is missing; residents get a "needs info" note.
export function askForInfo(id, question, actor) {
  update(s => {
    const q = req(s, id)
    q.needInfo = { question, at: s.now, by: actor }
    tl(q, s.now, `${actor} asked residents: ${question}`, actor)
    const n = notifyResidents(s, q, `Can you help with ${q.id}? ${question} Tap “Add information” in the app.`, actor)
    log(s, { actor, kind: 'notify', text: `${actor} asked ${n + q.reports.length - 1} residents for more information on ${id}`, why: question, reqId: id, tool: 'SMS / email' })
    s.inbox[0] && (s.inbox[0].kind = 'info')
  })
}
// R10: a resident adds a photo or a line; the AI re-checks the priority.
export function addInfo(id, text, photo) {
  update(s => {
    const q = req(s, id); const p0 = priorityOf(q, s).score
    const rid = `RPT-${++s.seq}`
    s.reports.push({ id: rid, reqId: q.id, residentId: s.priya, residentName: 'Priya Shah', text: text || 'Added a new photo', channel: 'App', at: s.now, photo, extra: true })
    q.reports.push(rid); q.upvotes++
    if (/bigger|worse|deeper|danger|kid|child|school|bike/i.test(text || '')) q.nearby = q.nearby || 'a reported hazard'
    delete q.needInfo
    const p1 = priorityOf(q, s).score
    tl(q, s.now, `Priya Shah added ${photo ? 'a photo' : 'information'}: “${text || 'photo'}”`, 'Priya Shah')
    log(s, { kind: 'priority', text: `Re-checked ${q.id} with Priya's new information: priority ${p1 > p0 ? `up from ${p0} to ${p1}` : `stays at ${p1}`}`, why: 'New details from a resident can change the safety risk and the community signal.', reqId: q.id })
    s.inbox.unshift({ id: nextId(s, 'M'), at: s.now, reqId: q.id, text: `Thanks, Priya. I added that to ${q.id}. ${p1 > p0 ? 'It moved up the list.' : 'Its place in the queue stays the same.'}` })
  })
}
// R10: after a fix, a resident rates it; the score feeds City health.
export function rateFix(id, score, note) {
  update(s => {
    s.ratings = [...(s.ratings || []), { id, score, note, at: s.now }]
    const q = req(s, id); tl(q, s.now, `Priya Shah rated the fix ${['', 'poor', 'okay', 'great'][score]}${note ? `: “${note}”` : ''}`, 'Priya Shah')
    log(s, { actor: 'Priya Shah', kind: 'confirm', text: `Priya Shah rated the fix on ${id}: ${['', 'poor', 'okay', 'great'][score]}`, why: note || 'Rating from the resident app. It counts toward City health.', reqId: id })
  })
}
// A7 / X14: move one booked job to another crew (from an AI suggestion), undoable.
export function moveJob(id, crewId, actor, why = 'Accepted an AI suggestion.') {
  update(s => {
    const q = req(s, id); const before = snap(s, [id])
    const from = s.crews.find(c => c.id === q.crew), to = s.crews.find(c => c.id === crewId)
    q.crew = crewId
    tl(q, s.now, `${actor} moved it from ${from?.name || 'no crew'} to ${to.name}`, actor)
    log(s, { actor, kind: 'schedule', text: `${actor} moved ${id} from ${from?.name || 'no crew'} to ${to.name}`, why, reqId: id, before, tool: 'Crew app' })
    toast(s, `${id} moved to ${to.name}. Both crews see it now.`, 'ok')
  })
}
export function dispatchNote(text, actor, dept = 'publicworks') {
  update(s => {
    s.crews.filter(c => c.dept === dept).forEach(c => log(s, { actor, kind: 'send', text: `${actor}: ${text}`, why: `Message to ${c.name}.`, crew: c.id, tool: 'Crew app' }))
    toast(s, `Sent to every ${DEPARTMENTS[dept].short} crew`, 'ok')
  })
}

// X16: a crew closes a job with a structured outcome; each one tells residents something different.
export const OUTCOMES = [
  ['fixed', 'Fixed', 'Repaired for good'],
  ['temp', 'Temporary fix', 'Made safe; a full repair follows'],
  ['noissue', 'No problem found', 'Nothing to fix at this spot'],
  ['dup', 'Same as another job', 'Already fixed under another request'],
  ['noaccess', 'Could not get access', 'Blocked by a car, gate or crowd'],
  ['other', 'Needs another department', 'Gas, water or power has to come first'],
]
export function crewFinish(id, outcome, note, actor = 'Tom Brennan (Public Works crew 2)', minutes) {
  if (outcome === 'noaccess') return crewBlock(id, 'No access: a parked car or a gate blocked the spot', actor)
  if (outcome === 'other') return crewBlock(id, 'Needs another department: gas line under the patch', actor)
  update(s => {
    moveClock(s, 50 * 60e3)
    const q = req(s, id); const before = snap(s, [id])
    q.status = 'resolved'; q.resolvedAt = s.now; q.afterPhoto = outcome !== 'noissue'; q.outcome = outcome; q.workMin = minutes
    q.fixNote = note || (outcome === 'temp' ? 'Cold patch to make it safe; a full repair is booked for spring.' : outcome === 'noissue' ? 'Crew checked the spot and found nothing to fix.' : outcome === 'dup' ? 'Already fixed under another request at the same spot.' : 'Repaired and inspected on site.')
    const crew = s.crews.find(c => c.on === id); if (crew) { crew.status = 'available'; delete crew.on }
    const label = OUTCOMES.find(o => o[0] === outcome)[1]
    tl(q, s.now, `${label}: ${q.fixNote}`, actor)
    log(s, { actor, kind: 'resolve', text: `${actor} closed ${id}: ${label.toLowerCase()}`, why: q.fixNote, reqId: id, before, tool: 'Crew app' })
    const msg = outcome === 'temp' ? `${id} at ${q.address} got a temporary fix today: it is safe now, and a full repair is booked for spring. Here is the crew's photo.`
      : outcome === 'noissue' ? `A crew checked ${id} at ${q.address} and found no problem there. If you still see it, tap “Still a problem” and add a photo.`
      : outcome === 'dup' ? `${id} at ${q.address} was the same problem as another request, which is now fixed. Does it look right to you?`
      : `${id} at ${q.address} has been fixed. Here is the crew's photo. Does it look right to you? Tap "Yes, it's fixed" or "Still a problem".`
    const n = notifyResidents(s, q, msg)
    log(s, { kind: 'notify', text: `Told ${n + q.reports.length - 1} residents: ${label.toLowerCase()}`, why: 'Each outcome gets its own message, so residents know what really happened.', reqId: id, tool: 'SMS / email' })
  })
}
// W11: the crew answers dispatch from the app.
export function crewReply(crewId, text, actor) {
  update(s => { log(s, { actor, kind: 'reply', text, why: 'Reply from the crew app.', crew: crewId, tool: 'Crew app' }) })
}
// W12 / A15: end of shift report.
export function endShift(crewId, summary, actor) {
  update(s => {
    log(s, { actor, kind: 'resolve', text: `${actor} ended the shift and sent the day report`, why: summary, crew: crewId, tool: 'Crew app' })
    toast(s, 'Shift report sent to Public Works. Good work today.', 'ok')
  })
}

// People stay in charge of the AI: pause it, stop a task mid-way, or correct a decision.
export function pauseAI(on, actor) {
  update(s => {
    s.aiPaused = on ? { by: actor, at: s.now } : null
    if (on) s.tasks = []
    log(s, { actor, kind: 'rules', text: on ? `${actor} paused the AI` : `${actor} resumed the AI`, why: on ? 'Nothing runs on its own while paused. New reports wait in the inbox for a person.' : 'The AI picks up where it left off.', tool: 'Rules' })
  })
}
export function stopTask(id, actor) {
  update(s => {
    const t = (s.tasks || []).find(x => x.id === id); if (!t) return
    t.stopped = true
    log(s, { actor, kind: 'undo', text: `${actor} stopped the AI: “${t.verb} ${t.obj}”`, why: 'Stopped before it finished. Nothing was changed.', reqId: t.reqId })
  }, { persist: true })
  setTimeout(() => update(s => { s.tasks = (s.tasks || []).filter(x => x.id !== id) }, { persist: false }), 900)
}
export const CORRECTIONS = ['Wrong department', 'Not the same problem', 'Wrong priority', 'Should not have messaged residents yet', 'Something else']
export function correctAI(auditId, reason, note, actor) {
  const e = state.audit.find(a => a.id === auditId)
  const canUndo = e && !e.undone && (e.before || e.split || e.unroute)
  if (canUndo) undo(auditId, actor)
  update(s => {
    log(s, { actor, kind: 'learn', text: `${actor} corrected the AI: ${reason.toLowerCase()}${e ? ` (on “${e.text}”)` : ''}`, why: `${note ? `“${note}” ` : ''}${canUndo ? 'The action was undone. ' : ''}The AI uses corrections like this for similar reports from now on.`, reqId: e?.reqId })
    s.toasts.push({ id: nextId(s, 'T'), text: canUndo ? 'Corrected and undone. The AI will learn from this.' : 'Correction saved. The AI will learn from this.', kind: 'ok' })
  })
}
