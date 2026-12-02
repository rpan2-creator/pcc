import QRCode from 'qrcode'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HardHat, Building2, Smartphone, ChevronDown, PanelRightClose, PanelRightOpen, CloudSnow, RotateCcw, PlayCircle, Truck, X, ArrowRight, Sparkles, Check, ChevronLeft, Search, Bell, Inbox, List, HeartPulse, Settings as SettingsIcon, FlaskConical, LogOut, CircleHelp, Undo2, ShieldAlert, Clock3, CornerDownLeft, Map as MapIcon, Database, History, SlidersHorizontal, Users, Snowflake, Plug, Info, Lock } from 'lucide-react'
import { useStore, dismissToast, undo, undoImpact, reset, triggerStorm, breakPlows, setGuided, isOpen, simulateBlocked, simulateDeadline, simulateUnsure, getState } from '../store.js'
import { navigate, Link, usePath } from '../router.jsx'
import { AgentMark, FeedIcon, CatIcon, Modal, ModalHead } from './ui.jsx'
import { time, day } from '../format.js'
import { GUIDE } from '../guide.js'
import { useTheme, toggleTheme } from '../theme.js'
import { Sun, Moon } from 'lucide-react'
import { CATEGORIES, DEPARTMENTS, districtName } from '../data/city.js'
import { useSession, useMe, useScope, setScope, signInAs, PEOPLE, ROLE_NAME, ROLE_HELP, DEPT_NAME, can, why, openDrawer, setPalette, useInbox, inboxItems, getSession } from '../session.js'
import Drawer, { itemText } from './Drawer.jsx'

// The mark: three arcs, one per app (resident blue, AI prism, crew amber), closing a
// loop around a place. One city problem, three apps, one loop.
export function Logo({ size = 30 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="pccBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2B2E37" /><stop offset="1" stopColor="#0B0C10" /></linearGradient>
        <linearGradient id="pccHi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".28" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id="pccAi" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#B79CFF" /><stop offset="1" stopColor="#FF9DCB" /></linearGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="18" fill="url(#pccBg)" />
      <rect x="1.5" y="1.5" width="61" height="61" rx="17.5" fill="none" stroke="url(#pccHi)" strokeWidth="1.5" />
      <g fill="none" strokeWidth="4.6" strokeLinecap="round" className="logo-arcs">
        <path d="M36.60 13.56 A19 19 0 0 1 50.26 37.24" stroke="#8EC5FF" />
        <path d="M45.67 45.20 A19 19 0 0 1 18.33 45.20" stroke="url(#pccAi)" />
        <path d="M13.74 37.24 A19 19 0 0 1 27.40 13.56" stroke="#FFCF8A" />
      </g>
      <path d="M32 21.6c-4.9 0-8.4 3.5-8.4 8.2 0 5.9 8.4 13.3 8.4 13.3s8.4-7.4 8.4-13.3c0-4.7-3.5-8.2-8.4-8.2z" fill="#fff" />
      <circle cx="32" cy="29.8" r="2.9" fill="#15171C" />
    </svg>
  )
}


// Any request id in the current path, so switching apps keeps you on the same case.
const reqInPath = p => (p.match(/REQ-\d+/) || [])[0]

export function PortalSwitch({ role }) {
  const kind = role === 'resident' ? 'res' : role === 'crew' ? 'crew' : 'staff'
  const path = usePath()
  const reqs = useStore(s => s.requests)
  const id = reqInPath(path)
  const q = id && reqs.find(x => x.id === id)
  const ref = useRef(), [knob, setKnob] = useState(null)
  useLayoutEffect(() => {
    const f = () => { const el = ref.current?.querySelector('a.on'); if (el) setKnob({ left: el.offsetLeft, width: el.offsetWidth }) }
    f(); addEventListener('resize', f); return () => removeEventListener('resize', f)
  }, [kind])
  const to = {
    staff: kind === 'staff' ? path : q ? `/ops/requests/${q.id}` : '/ops',
    res: q ? `/resident/issue/${q.id}` : '/resident',
    crew: q && q.crew && ['scheduled', 'in_progress', 'resolved', 'closed'].includes(q.status) ? `/crew/job/${q.id}` : '/crew',
  }
  return (
    <nav className="portal" ref={ref} aria-label="Switch app">
      {knob && <span className={`knob ${kind}`} style={knob} />}
      <Link to={to.staff} className={kind === 'staff' ? 'on' : ''} title="Staff console"><Building2 size={16} /><span>Staff</span></Link>
      <Link to={to.res} className={kind === 'res' ? 'on' : ''} title="Resident app"><Smartphone size={16} /><span>Resident</span></Link>
      <Link to={to.crew} className={kind === 'crew' ? 'on' : ''} title="Crew app"><HardHat size={16} /><span>Crew</span></Link>
    </nav>
  )
}

export function ThemeToggle() {
  const t = useTheme()
  return <button className="themetoggle" onClick={toggleTheme} aria-label={t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={t === 'dark' ? 'Light mode' : 'Dark mode'}>{t === 'dark' ? <Sun key="s" size={16} /> : <Moon key="m" size={16} />}</button>
}

// Close a popover when clicking elsewhere or pressing Escape.
function usePop() {
  const [open, setOpen] = useState(false)
  const ref = useRef()
  useEffect(() => {
    if (!open) return
    const f = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    const k = e => e.key === 'Escape' && setOpen(false)
    addEventListener('mousedown', f); addEventListener('keydown', k)
    return () => { removeEventListener('mousedown', f); removeEventListener('keydown', k) }
  }, [open])
  return [open, setOpen, ref]
}

// A button that is still shown without permission, greyed out, with the reason on hover.
export function Act({ need, className = 'btn', children, onClick, title, ...rest }) {
  const m = useMe()
  const ok = !need || can(need, m)
  return (
    <span className={`act ${ok ? '' : 'locked'}`} data-tip={ok ? undefined : why(need, m)}>
      <button className={className} disabled={!ok || rest.disabled} onClick={onClick} title={ok ? title : undefined} {...rest}>{!ok && <Lock size={12} />}{children}</button>
    </span>
  )
}

// ---------------- staff top bar ----------------
function ScopeSwitch() {
  const m = useMe(), scope = useScope()
  if (m.dept === 'council') return null
  return (
    <div className="seg scope" role="tablist" aria-label="Data scope">
      <button className={scope === 'mine' ? 'on' : ''} onClick={() => setScope('mine')} title={`Only ${DEPT_NAME(m.dept)}`}>My department</button>
      <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>Citywide</button>
    </div>
  )
}

function BellMenu() {
  const s = useStore()
  const items = useInbox(s)
  const [open, setOpen, ref] = usePop()
  return (
    <div className="pop" ref={ref}>
      <button className={`iconbtn bell ${items.length ? 'has' : ''}`} onClick={() => setOpen(o => !o)} aria-label={`Notifications, ${items.length} need a person`} aria-expanded={open}>
        <Bell size={17} />{items.length > 0 && <i key={items.length}>{items.length}</i>}
      </button>
      {open && (
        <div className="menu popmenu bellmenu" role="menu">
          <div className="pm-h"><b>Needs a person</b><span className="tiny muted">{items.length ? 'Everything else the AI handles quietly' : ''}</span></div>
          {items.slice(0, 6).map(it => {
            const t = itemText(it, s)
            return (
              <button key={it.id} className="bm-it" onClick={() => { setOpen(false); openDrawer(it.id, { action: true, list: items.map(x => x.id) }) }}>
                {it.q ? <CatIcon c={it.q.category} size={32} /> : <span className="caticon" style={{ width: 32, height: 32 }}><Snowflake size={16} /></span>}
                <span className="bm-t"><b>{t.title}</b><small>{t.why}</small></span>
                <span className={`kdot k-${it.kind}`} />
              </button>
            )
          })}
          {!items.length && <div className="empty small"><Check size={20} color="var(--green)" /><div style={{ marginTop: 6 }}>Nothing needs you right now.</div></div>}
          <Link to="/ops" className="pm-foot" onClick={() => setOpen(false)}>Open inbox<ArrowRight size={13} /></Link>
        </div>
      )}
    </div>
  )
}

function ProfileMenu() {
  const m = useMe()
  const [open, setOpen, ref] = usePop()
  return (
    <div className="pop" ref={ref}>
      <button className="rs-btn" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}>
        <span className="avatar me">{m.first[0]}{m.name.split(' ')[1][0]}</span>
        <span className="who"><b>{m.name}</b><small>{DEPT_NAME(m.dept)} · {ROLE_NAME[m.role]}</small></span>
        <ChevronDown size={15} className="chev" style={{ transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>
      {open && (
        <div className="menu popmenu" role="menu">
          <div className="pf-card">
            <span className="avatar me lg">{m.first[0]}{m.name.split(' ')[1][0]}</span>
            <div><b>{m.name}</b><div className="tiny muted">{m.title}</div><div className="row" style={{ gap: 6, marginTop: 8 }}><span className="pill">{DEPT_NAME(m.dept)}</span><span className="pill agent">{ROLE_NAME[m.role]}</span></div></div>
          </div>
          <div className="pf-help"><Info size={13} />{ROLE_HELP[m.role]}</div>
          <Link to="/ops/settings/notifications" className="mi" onClick={() => setOpen(false)}><SettingsIcon size={16} /><span className="mi-t"><b>Settings</b></span></Link>
          <Link to="/" className="mi" onClick={() => setOpen(false)}><LogOut size={16} /><span className="mi-t"><b>Sign out</b></span></Link>
        </div>
      )}
    </div>
  )
}

// Presenter tools live here, away from the product UI.
export function DemoMenu() {
  const [open, setOpen, ref] = usePop()
  const storm = useStore(s => s.storm)
  const now = useStore(s => s.now)
  const broken = useStore(s => s.plows.some(p => p.status === 'broken'))
  const who = useSession(x => x.who)
  const go = (fn, to) => () => { setOpen(false); const r = fn(); const t = typeof to === 'function' ? to(r) : to; if (t) navigate(t) }
  const scen = [
    { icon: ShieldAlert, k: 'B', label: 'The AI is not sure', sub: 'A report could belong to two departments', fn: go(simulateUnsure, id => { setTimeout(() => openDrawer(id, { action: true }), 350); return '/ops?tab=decide' }) },
    { icon: HardHat, k: 'C', label: 'A crew cannot finish', sub: 'Gas line under a pothole patch', fn: go(simulateBlocked, () => '/ops?tab=blocked') },
    { icon: Clock3, k: 'D', label: 'A deadline gets close', sub: '4 hours left on a promise to residents', fn: go(simulateDeadline, () => '/ops?tab=overdue') },
    { icon: CloudSnow, k: 'E', label: storm ? 'Two plows break down' : 'Snowstorm', sub: storm ? (broken ? 'Already broken' : 'The AI proposes a new plow order') : 'Residents report unplowed streets', off: storm && broken, fn: go(() => storm ? breakPlows(2) : triggerStorm(), '/ops/crews/snow') },
  ]
  return (
    <div className="pop" ref={ref}>
      <button className={`demobtn ${open ? 'on' : ''}`} onClick={() => setOpen(o => !o)} aria-expanded={open}><FlaskConical size={15} /><span>Demo</span></button>
      {open && (
        <div className="menu popmenu demomenu" role="menu">
          <div className="dm-note">Presenter tools · not part of the product · demo clock {day(now)} {time(now)}</div>
          <button className="dm-play" onClick={go(() => { reset(); setGuided(0) }, GUIDE[0].path)}><PlayCircle size={20} /><span><b>Play the guided demo</b><small>One pothole, from report to confirmed fix, {GUIDE.length} steps</small></span><ArrowRight size={15} /></button>
          <div className="pm-h"><b>Scenarios</b></div>
          {scen.map(x => (
            <button key={x.k} className="mi" disabled={x.off} onClick={x.fn}><span className="dm-k">{x.k}</span><span className="mi-t"><b>{x.label}</b><small>{x.sub}</small></span></button>
          ))}
          <div className="pm-h"><b>Sign in as</b><span className="tiny muted">Same pages, different permissions</span></div>
          {Object.values(PEOPLE).map(p => (
            <button key={p.id} className={`mi ${who === p.id ? 'on' : ''}`} onClick={() => { signInAs(p.id); setOpen(false); if (!location.pathname.startsWith('/ops')) navigate('/ops') }}>
              <span className="avatar me">{p.first[0]}{p.name.split(' ')[1][0]}</span>
              <span className="mi-t"><b>{p.name}</b><small>{DEPT_NAME(p.dept)} · {ROLE_NAME[p.role]}</small></span>
              {who === p.id ? <Check size={16} /> : <span className="mi-x" />}
            </button>
          ))}
          <div className="pm-h"><b>Open the phone apps</b></div>
          <div className="dm-qr"><PhoneQR path="/resident" label="Resident app" compact /><PhoneQR path="/crew" label="Crew app" compact /></div>
          <button className="mi" onClick={go(() => { reset(); setGuided(null) }, '/ops')}><RotateCcw size={16} /><span className="mi-t"><b>Reset demo data</b><small>Back to Monday 9:12 AM</small></span></button>
        </div>
      )}
    </div>
  )
}

export function TopBar({ role }) {
  const storm = useStore(s => s.storm)
  const staff = role === 'staff'
  return (
    <header className="topbar">
      <Link to={staff ? '/ops' : '/'} className="brand"><Logo /><span>PCC<small>Pittsburgh, PA</small></span></Link>
      {staff && <button className="searchbtn" onClick={() => setPalette(true)}><Search size={15} /><span>Search address, ID, street</span><kbd>⌘K</kbd></button>}
      <div className="spacer" />
      <PortalSwitch role={role} />
      <div className="spacer" />
      {storm && <Link to="/ops/crews/snow" className="pill blue stormpill"><CloudSnow size={13} /><span>Snow emergency</span></Link>}
      {staff && <ScopeSwitch />}
      <DemoMenu />
      {staff && <BellMenu />}
      <ThemeToggle />
      {staff ? <ProfileMenu /> : <span className="rs-btn static"><span className="avatar">{role === 'crew' ? <HardHat size={15} /> : <Smartphone size={15} />}</span><span className="who"><b>{role === 'crew' ? 'Tom Brennan' : 'Priya Shah'}</b><small>{role === 'crew' ? 'Public Works crew 2' : 'Squirrel Hill resident'}</small></span></span>}
    </header>
  )
}

// ---------------- navigation ----------------
export const NAV = [
  { to: '/ops', label: 'Inbox', icon: Inbox, exact: true, sub: [] },
  { to: '/ops/requests', label: 'Requests', icon: List },
  { to: '/ops/crews', label: 'Crews', icon: HardHat },
  { to: '/ops/insights', label: 'Insights', icon: HeartPulse },
  { to: '/ops/agent', label: 'AI & data', icon: Sparkles },
  { to: '/ops/settings', label: 'Settings', icon: SettingsIcon },
]
function SideNav() {
  const path = usePath()
  const s = useStore()
  const items = useInbox(s)
  const blocked = s.requests.filter(q => q.flags.includes('blocked') && isOpen(q)).length
  const counts = { '/ops': items.length, '/ops/crews': blocked }
  return (
    <nav className="sidenav" aria-label="Staff console">
      {NAV.map(it => {
        const on = it.exact ? path === it.to : path === it.to || path.startsWith(it.to + '/')
        const n = counts[it.to]
        return (
          <Link key={it.to} to={it.to} className={`navitem ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined}>
            <it.icon size={18} strokeWidth={2} />{it.label}
            {n > 0 && <span key={n} className={`count ${it.to === '/ops/crews' ? 'bad' : ''}`}>{n}</span>}
          </Link>
        )
      })}
      <div className="foot">Concept prototype · not affiliated with the City of Pittsburgh · map © OpenStreetMap · <Link to="/credits" style={{ textDecoration: 'underline' }}>Photo credits</Link></div>
    </nav>
  )
}

// Sub-pages of one nav section, as a sliding tab row under the page title.
export function SubTabs({ tabs }) {
  const path = usePath()
  return (
    <div className="seg subtabs" role="tablist">
      {tabs.map(([to, label, I, n]) => {
        const on = path === to
        return <button key={to} role="tab" aria-selected={on} className={on ? 'on' : ''} onClick={() => navigate(to)}>{I && <I size={14} />}{label}{n > 0 && <span className="n">{n}</span>}</button>
      })}
    </div>
  )
}

// ---------------- search palette (⌘K) ----------------
const PAGES = [
  ['Inbox', '/ops', Inbox], ['Requests · list', '/ops/requests', List], ['Requests · map', '/ops/requests?view=map', MapIcon], ['Requests · board', '/ops/requests?view=board', List],
  ['Crews · today\'s dispatch', '/ops/crews', HardHat], ['Crews · fleet', '/ops/crews/fleet', Truck], ['Crews · snow', '/ops/crews/snow', Snowflake],
  ['Insights · overview', '/ops/insights', HeartPulse], ['Insights · equity', '/ops/insights/equity', HeartPulse], ['Insights · repeat problems', '/ops/insights/repeat', HeartPulse],
  ['AI & data · activity log', '/ops/agent', History], ['AI & data · data sources', '/ops/agent/data', Database], ['AI & data · rules', '/ops/agent/rules', SlidersHorizontal],
  ['Settings · people', '/ops/settings', Users], ['Settings · integrations', '/ops/settings/integrations', Plug], ['Settings · notifications', '/ops/settings/notifications', Bell],
]
function Palette() {
  const open = useSession(x => x.palette)
  const s = useStore()
  const [q, setQ] = useState('')
  const [ix, setIx] = useState(0)
  useEffect(() => {
    const k = e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(!getSession().palette) } }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [])
  useEffect(() => { if (open) { setQ(''); setIx(0) } }, [open])
  if (!open) return null
  const t = q.trim().toLowerCase()
  const reqs = t ? s.requests.filter(r => r.status !== 'merged' && (r.id + ' ' + r.address + ' ' + CATEGORIES[r.category].label + ' ' + districtName(r.district)).toLowerCase().includes(t)).slice(0, 7) : s.requests.filter(r => ['REQ-2041', 'REQ-2056', 'REQ-2050', 'REQ-1877'].includes(r.id))
  const pages = PAGES.filter(([l]) => !t || l.toLowerCase().includes(t)).slice(0, t ? 5 : 4)
  const rows = [...reqs.map(r => ({ k: r.id, r })), ...pages.map(([l, to, I]) => ({ k: to, l, to, I }))]
  const pick = row => { setPalette(false); if (row.r) openDrawer(row.r.id); else navigate(row.to) }
  const key = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIx(i => Math.min(rows.length - 1, i + 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setIx(i => Math.max(0, i - 1)) }
    if (e.key === 'Enter' && rows[ix]) pick(rows[ix])
    if (e.key === 'Escape') setPalette(false)
  }
  return (
    <div className="scrim top" onMouseDown={e => e.target === e.currentTarget && setPalette(false)}>
      <div className="palette" role="dialog" aria-label="Search">
        <div className="pl-in"><Search size={18} /><input autoFocus value={q} onChange={e => { setQ(e.target.value); setIx(0) }} onKeyDown={key} placeholder="Search an address, request ID, street or page" /><kbd>Esc</kbd></div>
        <div className="pl-list">
          {reqs.length > 0 && <div className="pl-h">{t ? 'Requests' : 'Recent requests'}</div>}
          {rows.map((row, i) => (
            <button key={row.k} className={`pl-it ${i === ix ? 'on' : ''}`} onMouseEnter={() => setIx(i)} onClick={() => pick(row)}>
              {row.r ? <><CatIcon c={row.r.category} size={30} /><span className="pl-t"><b>{CATEGORIES[row.r.category].label} · {row.r.address}</b><small>{row.r.id} · {districtName(row.r.district)}</small></span></> : <><span className="caticon" style={{ width: 30, height: 30 }}><row.I size={15} /></span><span className="pl-t"><b>{row.l}</b></span></>}
              {i === ix && <CornerDownLeft size={14} className="dim" />}
            </button>
          )).flatMap((el, i) => i === reqs.length && pages.length ? [<div key="ph" className="pl-h">Pages</div>, el] : [el])}
          {!rows.length && <div className="empty small">No match for “{q}”. Try a street name or a request ID like REQ-2041.</div>}
        </div>
      </div>
    </div>
  )
}

// ---------------- the case tracker ----------------
const LOOP = [
  { k: 'report', label: 'Reported', icon: Smartphone, lane: 'res' },
  { k: 'sort', label: 'AI sorted', icon: Sparkles, lane: 'ai' },
  { k: 'book', label: 'Assigned', icon: Building2, lane: 'city' },
  { k: 'fix', label: 'Crew fixes', icon: HardHat, lane: 'crew' },
  { k: 'confirm', label: 'Confirmed', icon: Check, lane: 'res' },
]
export function loopStage(q) {
  const st = q.status
  const staff = `/ops/requests/${q.id}`
  if (st === 'review') return { i: 1, next: 'A person picks the right owner', app: 'staff', to: staff }
  if (st === 'new') return { i: 2, next: `${DEPARTMENTS[q.dept].short} accepts and assigns a crew`, app: 'staff', to: staff }
  if (st === 'accepted') return { i: 2, next: 'Assign a crew and a date', app: 'staff', to: staff }
  if (st === 'scheduled' && q.flags.includes('blocked')) return { i: 3, next: 'Reschedule after the crew flag', app: 'staff', to: staff }
  if (st === 'scheduled') return { i: 3, next: q.enRoute ? 'Crew checks in on site' : 'Crew starts the route', app: 'crew', to: `/crew/job/${q.id}` }
  if (st === 'in_progress') return { i: 3, next: 'Crew closes it with a photo', app: 'crew', to: `/crew/job/${q.id}` }
  if (st === 'resolved') return { i: 4, next: 'A resident confirms the fix', app: 'res', to: `/resident/issue/${q.id}` }
  return { i: 5, next: 'Loop closed', app: 'staff', to: staff }
}
const APP_NAME = { staff: 'staff console', crew: 'crew app', res: 'resident app' }
export function LoopBar({ app }) {
  const path = usePath()
  const id = reqInPath(path)
  const q = useStore(s => s.requests.find(x => x.id === id))
  if (!q) return null
  const g = loopStage(q)
  return (
    <div className="loopbar" key={q.id + q.status}>
      <div className="lb-case"><span className="tiny muted">Case</span><b>{q.id}</b><span className="lb-what">{CATEGORIES[q.category].label} · {q.address}</span></div>
      <div className="lb-steps">
        {LOOP.map((st, i) => (
          <div key={st.k} className={`lb-st ${st.lane} ${i < g.i ? 'done' : i === g.i ? 'cur' : ''}`}>
            <span className="lb-i">{i < g.i ? <Check size={12} strokeWidth={3} /> : <st.icon size={12} />}</span><span className="lb-l">{st.label}</span>
          </div>
        ))}
      </div>
      <div className="lb-next">
        {g.i < 5 ? <><span className="tiny muted">Next</span><b>{g.next}</b></> : <b style={{ color: 'var(--green)' }}>Loop closed · resident confirmed</b>}
      </div>
      {g.i < 5 && (g.app === app
        ? (app === 'staff' ? <button className="btn sm go" onClick={() => openDrawer(q.id, { action: true })}>Do this step<ArrowRight size={13} /></button> : <span className="lb-here">You're here</span>)
        : <Link to={g.to + '#next'} className="btn sm go">Switch to the {APP_NAME[g.app]}<ArrowRight size={13} /></Link>)}
    </div>
  )
}

// After "Switch to … app", the button to press next pulses for a moment.
function useNextHighlight() {
  const path = usePath()
  useEffect(() => {
    if (location.hash !== '#next') return
    const t = setTimeout(() => {
      const el = document.querySelector('.screen .hl-next, .screen .btn.primary, .screen .lbtn.primary')
      if (el) { el.classList.add('pulse-hl'); setTimeout(() => el.classList.remove('pulse-hl'), 4200) }
      history.replaceState(null, '', location.pathname + location.search)
    }, 500)
    return () => clearTimeout(t)
  }, [path])
}

// ---------------- AI activity panel ----------------
export function UndoConfirm({ entry, onClose }) {
  const m = useMe()
  const lines = undoImpact(entry)
  return (
    <Modal onClose={onClose} width={500}>
      <ModalHead icon={<span className="ni warn"><Undo2 size={17} /></span>} title="Undo this action?" sub={entry.text} onClose={onClose} />
      <div className="mb">
        <div className="tiny muted" style={{ fontWeight: 700, marginBottom: 8 }}>What will change</div>
        <ul className="impact">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      </div>
      <div className="mf"><button className="btn" onClick={onClose}>Keep it</button><Act need="undo" className="btn primary" onClick={() => { undo(entry.id, m.name); onClose() }}><Undo2 size={14} />Undo</Act></div>
    </Modal>
  )
}

export function AgentPanel({ open = true, setOpen = () => {} }) {
  const s = useStore()
  const { feed, stats, running, audit } = s
  const m = useMe()
  const openN = s.requests.filter(isOpen).length
  const items = useInbox(s)
  const [tab, setTab] = useState('all')
  const [whyId, setWhy] = useState(null)
  const [confirm, setConfirm] = useState(null)
  const seen = useRef(new Set(feed.map(f => f.id)))
  useEffect(() => { const t = setTimeout(() => feed.forEach(f => seen.current.add(f.id)), 2300); return () => clearTimeout(t) }, [feed])
  if (!open) return (
    <aside className="agentpanel closed">
      <button className="iconbtn" onClick={() => setOpen(true)} aria-label="Open AI activity"><PanelRightOpen size={17} /></button>
      <button className="aprail" onClick={() => setOpen(true)} title="AI activity"><AgentMark busy={!!running} />{items.length > 0 && <i>{items.length}</i>}</button>
      <span className="aprail-l">AI activity</span>
    </aside>
  )
  const list = feed.filter(f => tab === 'all' || (tab === 'comms' ? f.kind === 'notify' : f.kind !== 'notify' && f.kind !== 'sync'))
  return (
    <aside className="agentpanel">
      <div className="ap-head">
        <div className="row" style={{ gap: 10 }}>
          <AgentMark busy={!!running} />
          <div style={{ flex: 1 }}><b style={{ fontSize: 14 }}>AI activity</b><div className="live"><i />{running ? 'Working on a new report' : `Watching ${openN} open requests`}</div></div>
          <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Collapse"><PanelRightClose size={17} /></button>
        </div>
        <div className="ap-stats">
          <Link to="/ops/agent?f=merge"><b>{stats.merged}</b><span>merged</span></Link>
          <Link to="/ops/agent?f=route"><b>{stats.routed}</b><span>routed</span></Link>
          <Link to="/ops/agent?f=notify"><b>{stats.notified}</b><span>residents told</span></Link>
        </div>
      </div>
      {running && (
        <div className={`run ${running.finished ? 'done' : ''}`}>
          <h4><Sparkles size={14} />{running.finished ? 'Done: new report handled' : 'Handling a new report…'}</h4>
          {running.steps.map((st, i) => {
            const cur = !st.done && (i === 0 || running.steps[i - 1].done)
            return (
              <div key={i} className={`step ${st.done ? 'done' : cur ? 'cur' : 'wait'}`}>
                <span className="b">{st.done && <Check size={11} strokeWidth={3} />}</span>
                <div><div style={{ fontWeight: 600 }}>{st.label} {st.tool && st.done && <span className="toolchip">{st.tool}</span>}</div>{st.done && <div className="d">{st.detail}</div>}</div>
              </div>
            )
          })}
        </div>
      )}
      <div className="seg sm ap-seg">
        {[['all', 'Everything'], ['decisions', 'Actions'], ['comms', 'Messages']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="ap-feed">
        {list.map(f => {
          const a = audit.find(x => x.id === 'A' + f.id.slice(1))
          const undoable = a && !a.undone && (a.before || a.split || a.unroute)
          return (
            <div key={f.id} className={`fe ${f.undone ? 'undone' : ''} ${!seen.current.has(f.id) ? 'fresh' : ''}`}>
              <span className={`ic ${['nudge', 'escalate', 'proposal', 'reopen'].includes(f.kind) ? 'warn' : ''}`}><FeedIcon kind={f.kind} /></span>
              <div>
                <div className="t">{f.text}</div>
                {whyId === f.id && <div className="why">{f.why}</div>}
                <div className="meta">
                  <span>{time(f.at)}</span>
                  {f.tool && <span className="toolchip">{f.tool}</span>}
                  <button onClick={() => setWhy(whyId === f.id ? null : f.id)}>{whyId === f.id ? 'Hide' : 'Why'}</button>
                  {f.reqId && <button onClick={() => openDrawer(f.reqId)}>Open</button>}
                  {undoable && (can('undo', m) ? <button onClick={() => setConfirm(a)}>Undo</button> : <button disabled title={why('undo', m)} style={{ opacity: .45 }}>Undo</button>)}
                  {f.undone && <span className="pill" style={{ height: 18 }}>Undone</span>}
                </div>
              </div>
            </div>
          )
        })}
      </div>
      {confirm && <UndoConfirm entry={confirm} onClose={() => setConfirm(null)} />}
    </aside>
  )
}

// ---------------- toasts ----------------
function ToastItem({ t }) {
  useEffect(() => { const x = setTimeout(() => dismissToast(t.id), 4000); return () => clearTimeout(x) }, [t.id])
  const name = PEOPLE[getSession().who]?.name
  return (
    <div className={`toast ${t.kind}`}>
      {t.kind === 'ok' ? <span className="tk"><Check size={13} strokeWidth={3} /></span> : <AgentMark size="sm" />}
      <span>{t.text}</span>
      {t.undoId && <button onClick={() => { dismissToast(t.id); undo(t.undoId, name) }}><Undo2 size={12} />Undo</button>}
      {t.link && <button onClick={() => { dismissToast(t.id); navigate(t.link) }}>View</button>}
      <i className="bar" />
    </div>
  )
}
export function Toasts() {
  const toasts = useStore(s => s.toasts)
  return <div className="toasts" aria-live="polite">{toasts.slice(-3).map(t => <ToastItem key={t.id} t={t} />)}</div>
}

// ---------------- guided demo ----------------
export function Guided() {
  const g = useStore(s => s.guided)
  const drawer = useSession(x => !!x.drawer)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState({})
  const st = g === null || g === undefined ? null : GUIDE[g]
  // pulse the control this step is about
  useEffect(() => {
    if (!st?.target) return
    let el = null
    const iv = setInterval(() => {
      const x = document.querySelector(st.target)
      if (x !== el) { el?.classList.remove('guide-target'); el = x; el?.classList.add('guide-target') }
    }, 300)
    return () => { clearInterval(iv); el?.classList.remove('guide-target') }
  }, [g])
  if (!st) return null
  const go = i => { setGuided(i); if (GUIDE[i].before) GUIDE[i].before(); navigate(GUIDE[i].path) }
  const run = async () => { setBusy(true); try { await st.action() } finally { setBusy(false); setDone(d => ({ ...d, [g]: true })) } }
  const W = { res: [Smartphone, 'Resident app'], staff: [Building2, 'Staff console'], crew: [HardHat, 'Crew app'], ai: [Sparkles, 'AI'] }[st.app]
  const WI = W[0]
  return (
    <div className={`guided ${drawer ? 'beside' : ''}`} role="dialog" aria-label="Guided demo" key={g}>
      <span className="n">{g + 1}</span>
      <div>
        <span className={`gwho ${st.app}`}><WI size={11} />{W[1]} · {st.who}</span>
        <b>{st.title}</b>
        <p>{st.text}</p>
        <div className="dots">{GUIDE.map((_, i) => <i key={i} className={i <= g ? 'on' : ''} />)}</div>
      </div>
      <div className="row">
        {st.action && <button className="btn sm" disabled={busy || done[g]} onClick={run} title="Do this step for me">{busy ? 'Working…' : done[g] ? <><Check size={13} />Done</> : st.actionLabel}</button>}
        {g > 0 && <button className="btn sm" onClick={() => go(g - 1)} aria-label="Previous step"><ChevronLeft size={14} /></button>}
        {g < GUIDE.length - 1 ? <button className="btn sm primary go" onClick={() => go(g + 1)}>Next<ArrowRight size={14} /></button> : <button className="btn sm primary" onClick={() => setGuided(null)}>Finish</button>}
        <button className="iconbtn" onClick={() => setGuided(null)} aria-label="Exit guided demo"><X size={16} /></button>
      </div>
    </div>
  )
}

// ---------------- the staff console frame ----------------
export default function Shell({ children, loop = false }) {
  const [open, setOpen] = useState(() => { if (innerWidth <= 1280) return false; try { const v = localStorage.getItem('pcc-ap'); return v ? v !== '0' : innerWidth >= 1560 } catch { return true } })
  const set = v => { setOpen(v); try { if (innerWidth > 1280) localStorage.setItem('pcc-ap', v ? '1' : '0') } catch {} }
  return (
    <div className={`app staff ${open ? '' : 'agent-closed'}`} onClick={e => { if (open && innerWidth <= 1280 && !e.target.closest('.agentpanel, .dw-scrim, .scrim, .modal')) set(false) }}>
      <TopBar role="staff" />
      {loop && <LoopBar app="staff" />}
      <SideNav />
      <main className="main">{children}</main>
      <AgentPanel open={open} setOpen={set} />
      <Drawer />
      <Palette />
    </div>
  )
}

// Resident and crew apps: one phone, sized to the window, with optional side panels.
// The phone is designed at real iPhone size (390 × 844 screen) and scaled as one piece,
// so it always looks like a real phone, never squashed.
function usePhoneScale() {
  const [sc, setSc] = useState(1)
  useEffect(() => {
    const f = () => setSc(Math.min(1, Math.max(0.45, (window.innerHeight - 60 - 50 - 36) / 866)))
    f(); addEventListener('resize', f); return () => removeEventListener('resize', f)
  }, [])
  return sc
}

// On a real phone (or with ?phone in the URL, which the QR codes use) only the app screen shows.
function usePhoneMode() {
  const q = () => /[?&]phone\b/.test(location.search) || matchMedia('(max-width: 600px)').matches
  const [on, setOn] = useState(q)
  useEffect(() => { const mq = matchMedia('(max-width: 600px)'); const f = () => setOn(q()); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f) }, [])
  return on
}

export function PhoneQR({ path, label, compact }) {
  const [svg, setSvg] = useState('')
  const url = `${location.origin}${path}?phone`
  useEffect(() => { QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#111318', light: '#0000' } }).then(setSvg) }, [url])
  return (
    <div className={`qrcard ${compact ? 'compact' : ''}`}>
      <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
      <div><b>{label}</b><small>{compact ? 'Scan to open on a phone' : 'Scan with your camera to open it full screen on your phone.'}</small></div>
    </div>
  )
}

export function PhoneLayout({ role, left, right, tabbar, children, screenKey }) {
  const sc = usePhoneScale()
  const mobile = usePhoneMode()
  useNextHighlight()
  const [note, setNote] = useState(() => /[?&]phone\b/.test(location.search) && !sessionStorage.getItem('pcc-phone-note'))
  return (
    <div className={`app noagent phoneonly ${mobile ? 'phonemode' : ''}`} style={{ gridTemplateColumns: '1fr', overflow: 'auto' }}>
      <TopBar role={role} />
      <LoopBar app={role === 'crew' ? 'crew' : 'res'} />
      <div className="resbg">
        <div className="resgrid">
          <aside className="resside">{left}<PhoneQR path={role === 'crew' ? '/crew' : '/resident'} label={role === 'crew' ? 'Open the crew app on your phone' : 'Open the resident app on your phone'} /></aside>
          <div className="phone-fit" style={{ '--s': sc }}><div className="phone">
            <div className="notch" />
            <div className="screen">
              <div className="sbar"><span>9:41</span><span><svg width="17" height="11" viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx="1" fill="currentColor" /><rect x="4.5" y="5" width="3" height="6" rx="1" fill="currentColor" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" fill="currentColor" /><rect x="13.5" y="0" width="3" height="11" rx="1" fill="currentColor" /></svg><svg width="24" height="11" viewBox="0 0 24 11"><rect x=".5" y=".5" width="20" height="10" rx="3" fill="none" stroke="currentColor" opacity=".4" /><rect x="2" y="2" width="15" height="7" rx="1.6" fill="currentColor" /><rect x="21.5" y="3.5" width="1.6" height="4" rx=".8" fill="currentColor" opacity=".4" /></svg></span></div>
              {mobile && note && <div className="phonenote"><Info size={14} /><span>Demo data lives on this phone. What you do here won't show on another device.</span><button onClick={() => { setNote(false); try { sessionStorage.setItem('pcc-phone-note', '1') } catch {} }} aria-label="Dismiss"><X size={14} /></button></div>}
              <div className="scroll" key={screenKey}>{children}</div>
              {tabbar}
            </div>
          </div></div>
          <aside className="resside">{right}</aside>
        </div>
      </div>
    </div>
  )
}
