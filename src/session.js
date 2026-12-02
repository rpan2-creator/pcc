// Who is signed in to the staff console, what they may do, and console-wide UI state
// (department scope, the request drawer, the search palette). One platform for every
// staff member: identity only changes the default data scope and which buttons work.
import { useSyncExternalStore } from 'react'
import { CATEGORIES, DEPARTMENTS } from './data/city.js'
import { isOpen, priorityOf } from './store.js'

export const ROLE_NAME = { viewer: 'Viewer', handler: 'Handler', admin: 'Admin' }
export const ROLE_HELP = {
  viewer: 'Can see every page. Cannot change anything.',
  handler: 'Decides, accepts, assigns, reschedules, messages residents, undoes AI actions.',
  admin: 'Everything a handler does, plus AI rules, plan approvals, snow emergencies, data sources and people.',
}
export const PEOPLE = {
  dana: { id: 'dana', name: 'Dana Reyes', first: 'Dana', dept: 'ops', role: 'handler', scope: 'all', title: 'Operations coordinator' },
  marcus: { id: 'marcus', name: 'Marcus Lee', first: 'Marcus', dept: 'publicworks', role: 'admin', scope: 'mine', title: 'Public Works supervisor' },
  james: { id: 'james', name: 'James Ortiz', first: 'James', dept: 'council', role: 'viewer', scope: 'all', title: 'City council member' },
}
export const DEPT_NAME = k => k === 'ops' ? 'Operations' : k === 'council' ? 'City Council' : DEPARTMENTS[k]?.name || k

// what each action needs
const NEED = {
  decide: 'handler', accept: 'handler', assign: 'handler', reschedule: 'handler', message: 'handler', override: 'handler', undo: 'handler', split: 'handler',
  rules: 'admin', approve: 'admin', snow: 'admin', data: 'admin', people: 'admin',
}
const RANK = { viewer: 0, handler: 1, admin: 2 }

const KEY = 'pcc-session-v1'
let st = (() => {
  const d = { who: 'dana', scope: null, drawer: null, palette: false, paletteText: '' }
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) || '{}'), drawer: null, palette: false } } catch { return d }
})()
const subs = new Set()
const emit = () => subs.forEach(f => f())
function set(patch) {
  st = { ...st, ...patch }
  try { localStorage.setItem(KEY, JSON.stringify({ who: st.who, scope: st.scope })) } catch {}
  emit()
}
export function useSession(sel = x => x) { return useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => sel(st)) }
export const getSession = () => st

export const me = () => PEOPLE[st.who] || PEOPLE.dana
export const useMe = () => useSession(x => PEOPLE[x.who] || PEOPLE.dana)
export function signInAs(who) { set({ who, scope: null }) }
export const scopeOf = (x = st) => x.scope || (PEOPLE[x.who] || PEOPLE.dana).scope
export const useScope = () => useSession(scopeOf)
export function setScope(scope) { set({ scope }) }

export function can(action, person = me()) { return RANK[person.role] >= RANK[NEED[action] || 'handler'] }
export function why(action, person = me()) {
  if (can(action, person)) return ''
  return person.role === 'viewer' ? 'View-only access. Ask a handler or admin.' : 'Needs an admin. Ask your supervisor to approve.'
}
export const useCan = action => { const m = useMe(); return can(action, m) }

// Department scope: "My department" narrows every list to the person's department.
// Operations owns cross-department coordination, so its own work is decisions,
// late work and plans, wherever they sit.
export function inScope(q, x = st) {
  if (scopeOf(x) === 'all') return true
  const p = PEOPLE[x.who] || PEOPLE.dana
  if (p.dept === 'ops') return q.status === 'review' || q.flags?.includes('escalated') || q.flags?.includes('blocked')
  if (p.dept === 'council') return true
  return q.dept === p.dept
}

// ---- drawer: one request (or one plan) opened over any page ----
export function openDrawer(id, opts = {}) { set({ drawer: { id, action: !!opts.action, list: opts.list || st.drawer?.list || null, panel: opts.panel || null, n: (st.drawer?.n || 0) + 1 } }) }
export function closeDrawer() { set({ drawer: null }) }
export function setPalette(v, text = '') { set({ palette: v, paletteText: v ? text : '' }) }

// ---- the inbox: everything the AI hands to a person ----
const D = 864e5, H = 36e5
export const INBOX_KINDS = [
  ['all', 'All'], ['decide', 'Needs a decision'], ['accept', 'To accept'], ['book', 'To assign'], ['blocked', 'Blocked'], ['overdue', 'Overdue'], ['approve', 'To approve'],
]
export const hoursLeft = (q, s) => (q.createdAt + CATEGORIES[q.category].target * D - s.now) / H
export const isOverdue = (q, s) => isOpen(q) && q.category !== 'snow' && ['new', 'accepted'].includes(q.status) && (q.flags.includes('escalated') || (q.flags.includes('nudged') && hoursLeft(q, s) <= 4))
export function inboxItems(s, x = st) {
  const out = []
  const scoped = s.requests.filter(q => isOpen(q) && inScope(q, x))
  scoped.forEach(q => {
    const p = priorityOf(q, s)
    const base = { id: q.id, q, p }
    if (q.status === 'review') out.push({ ...base, kind: 'decide', rank: 220 + p.score })
    else if (q.flags.includes('blocked') && q.status === 'scheduled') out.push({ ...base, kind: 'blocked', rank: 420 })
    else if (isOverdue(q, s)) out.push({ ...base, kind: 'overdue', rank: 400 - Math.max(-24, hoursLeft(q, s)) })
    else if (q.category !== 'snow' && q.status === 'new' && p.level === 'high') out.push({ ...base, kind: 'accept', rank: 200 + p.score })
    else if (q.category !== 'snow' && q.status === 'accepted' && (p.level === 'high' || q.flags.includes('reopened'))) out.push({ ...base, kind: 'book', rank: 200 + p.score })
  })
  const showPlans = scopeOf(x) === 'all' || ['ops', 'publicworks'].includes((PEOPLE[x.who] || PEOPLE.dana).dept)
  if (showPlans) s.proposals.filter(pr => pr.status === 'pending').forEach(pr => out.push({ id: pr.id, kind: 'approve', proposal: pr, rank: 450 }))
  return out.sort((a, b) => b.rank - a.rank)
}
export const useInbox = s => { const x = useSession(); return inboxItems(s, x) }
