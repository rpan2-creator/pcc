import QRCode from 'qrcode'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { HardHat, Building2, Smartphone, ChevronDown, PanelRightClose, PanelRightOpen, CloudSnow, Clock3, RotateCcw, PlayCircle, Truck, FastForward, Wrench, FlaskConical, X, ArrowRight, Sparkles, Check, ChevronLeft } from 'lucide-react'
import { useStore, dismissToast, undo, reset, triggerStorm, breakPlows, advance, repairPlows, setGuided, isOpen } from '../store.js'
import { navigate, Link, usePath } from '../router.jsx'
import { ROLES, Avatar, AgentMark, FeedIcon } from './ui.jsx'
import { time, day } from '../format.js'
import { GUIDE } from '../guide.js'
import { useTheme, toggleTheme } from '../theme.js'
import { Sun, Moon } from 'lucide-react'

// The mark: a location pin (a report about a place) inside an orbit (the coordinator
// that keeps it moving until it is fixed).
export function Logo({ size = 30 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="lgT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#30333B" /><stop offset="1" stopColor="#0E0F13" /></linearGradient>
        <linearGradient id="lgE" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8EC5FF" /><stop offset=".3" stopColor="#B79CFF" /><stop offset=".55" stopColor="#FF9DCB" /><stop offset=".8" stopColor="#FFCF8A" /><stop offset="1" stopColor="#9BF0CF" /></linearGradient>
        <linearGradient id="lgP" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#D9DCE3" /></linearGradient>
      </defs>
      <rect x=".75" y=".75" width="30.5" height="30.5" rx="9.5" fill="url(#lgT)" stroke="url(#lgE)" strokeWidth="1.5" />
      <ellipse cx="16" cy="20.6" rx="10.2" ry="3.3" fill="none" stroke="url(#lgE)" strokeWidth="1.3" opacity=".9" />
      <path d="M16 5.6C11.7 5.6 8.6 8.8 8.6 12.9 8.6 18.2 16 25.2 16 25.2S23.4 18.2 23.4 12.9C23.4 8.8 20.3 5.6 16 5.6Z" fill="url(#lgP)" />
      <circle cx="16" cy="12.9" r="3.1" fill="url(#lgE)" />
      <path d="M8.3 21.6C10.6 22.9 13.2 23.6 16 23.6S21.4 22.9 23.7 21.6" fill="none" stroke="url(#lgE)" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

export function PortalSwitch({ role }) {
  const kind = role === 'resident' ? 'res' : role === 'crew' ? 'crew' : 'staff'
  const path = usePath()
  const ref = useRef(), [knob, setKnob] = useState(null)
  useLayoutEffect(() => {
    const el = ref.current?.querySelector('a.on')
    if (el) setKnob({ left: el.offsetLeft, width: el.offsetWidth })
  }, [kind])
  return (
    <nav className="portal" ref={ref} aria-label="Switch app">
      {knob && <span className={`knob ${kind}`} style={knob} />}
      <Link to={kind === 'staff' ? path : '/ops'} className={kind === 'staff' ? 'on' : ''}><Building2 size={16} />City staff</Link>
      <Link to="/resident" className={kind === 'res' ? 'on' : ''}><Smartphone size={16} />Resident app</Link>
      <Link to="/crew" className={kind === 'crew' ? 'on' : ''}><HardHat size={16} />Crew app</Link>
    </nav>
  )
}

export function RoleSwitcher({ role }) {
  const [open, setOpen] = useState(false)
  const ref = useRef()
  useEffect(() => {
    const f = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    window.addEventListener('mousedown', f); return () => window.removeEventListener('mousedown', f)
  }, [])
  const r = ROLES[role]
  const group = (keys, title) => (
    <>
      <div className="h">{title}</div>
      {keys.map(k => { const x = ROLES[k]; return (
        <button key={k} className={`mi ${k === role ? 'on' : ''}`} onClick={() => { navigate(x.home); setOpen(false) }}>
          <Avatar role={k} size={34} />
          <span className="mi-t"><b>{x.name} · {x.title}</b><small>{x.does}</small></span>
          {k === role ? <Check size={16} /> : <span className="mi-x" />}
        </button>
      ) })}
    </>
  )
  return (
    <div className="roleswitch" ref={ref}>
      <button className="rs-btn" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Avatar role={role} />
        <span className="who"><small>Signed in as</small><b>{r.name}</b></span>
        <ChevronDown size={15} style={{ color: 'var(--tx3)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
      </button>
      {open && <div className="menu" role="menu"><div className="menu-note">Demo: see the same city through each person's eyes. Each one only sees what their job needs.</div>{group(['ops', 'dept', 'council', 'systems'], 'City staff app')}{group(['crew'], 'Crew app')}{group(['resident'], 'Resident app')}</div>}
    </div>
  )
}

export function ThemeToggle() {
  const t = useTheme()
  return <button className="themetoggle" onClick={toggleTheme} aria-label={t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={t === 'dark' ? 'Light mode' : 'Dark mode'}>{t === 'dark' ? <Sun key="s" size={16} /> : <Moon key="m" size={16} />}</button>
}

// One case, followed across all three apps: where it is in the loop and who acts next.
const LOOP = [
  { k: 'report', label: 'Resident reports', icon: Smartphone, lane: 'res' },
  { k: 'sort', label: 'Agent sorts & routes', icon: Sparkles, lane: 'ai' },
  { k: 'book', label: 'City accepts & books', icon: Building2, lane: 'city' },
  { k: 'fix', label: 'Crew fixes', icon: HardHat, lane: 'crew' },
  { k: 'confirm', label: 'Resident confirms', icon: Check, lane: 'res' },
]
export function loopStage(q) {
  const st = q.status
  if (st === 'review') return { i: 1, next: 'Operations picks the right owner', app: 'City staff', to: '/ops/decisions' }
  if (st === 'new') return { i: 2, next: `${q.dept === 'publicworks' ? 'Public Works' : 'The department'} accepts it`, app: 'City staff', to: q.dept === 'publicworks' ? `/dept/request/${q.id}` : `/ops/requests/${q.id}` }
  if (st === 'accepted') return { i: 2, next: 'The department books a crew', app: 'City staff', to: q.dept === 'publicworks' ? `/dept/request/${q.id}` : `/ops/requests/${q.id}` }
  if (st === 'scheduled') return { i: 3, next: q.blocked ? 'Department rebooks after the crew flag' : q.enRoute ? 'Crew checks in on site' : 'Crew starts the route', app: q.blocked ? 'City staff' : 'Crew app', to: q.blocked ? `/dept/request/${q.id}` : `/crew/job/${q.id}` }
  if (st === 'in_progress') return { i: 3, next: 'Crew closes it with a photo', app: 'Crew app', to: `/crew/job/${q.id}` }
  if (st === 'resolved') return { i: 4, next: 'A resident confirms the fix', app: 'Resident app', to: `/resident/issue/${q.id}` }
  return { i: 5, next: 'Loop closed', app: 'City staff', to: `/ops/requests/${q.id}` }
}
export function LoopBar() {
  const path = usePath()
  const reqs = useStore(s => s.requests)
  const [hide, setHide] = useState(() => { try { return localStorage.getItem('pcc-loop') === '0' } catch { return false } })
  const fromPath = (path.match(/REQ-\d+/) || [])[0]
  const [pinned, setPinned] = useState(() => { try { return localStorage.getItem('pcc-follow') || 'REQ-2041' } catch { return 'REQ-2041' } })
  const id = fromPath && reqs.some(q => q.id === fromPath) ? fromPath : pinned
  const q = reqs.find(x => x.id === id)
  useEffect(() => { if (fromPath && fromPath !== pinned && reqs.some(x => x.id === fromPath)) { setPinned(fromPath); try { localStorage.setItem('pcc-follow', fromPath) } catch {} } }, [fromPath])
  if (!q) return null
  const g = loopStage(q)
  const toggle = v => { setHide(v); try { localStorage.setItem('pcc-loop', v ? '0' : '1') } catch {} }
  if (hide) return <button className="loopbar-mini" onClick={() => toggle(false)}><span className="lp-dot" />Follow {q.id} across the apps</button>
  const here = path.startsWith(g.to.split('?')[0])
  const curApp = path.startsWith('/resident') ? 'Resident app' : path.startsWith('/crew') ? 'Crew app' : 'City staff'
  const label = g.app === curApp ? 'Go to this step' : `Switch to ${g.app}`
  return (
    <div className="loopbar" key={q.id + q.status}>
      <div className="lb-case"><span className="tiny muted">Following</span><b>{q.id}</b><span className="lb-what">{q.address}</span></div>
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
      {g.i < 5 && (here ? <span className="lb-here">You're here</span> : <Link to={g.to} className="btn sm primary">{label}<ArrowRight size={13} /></Link>)}
      <button className="iconbtn" onClick={() => toggle(true)} aria-label="Hide case tracker"><X size={14} /></button>
    </div>
  )
}

export function TopBar({ role }) {
  const now = useStore(s => s.now)
  const storm = useStore(s => s.storm)
  return (
    <header className="topbar">
      <Link to="/" className="brand"><Logo /><span>PCC<small>Pittsburgh, PA</small></span></Link>
      <div className="spacer" />
      <PortalSwitch role={role} />
      <div className="spacer" />
      {storm && <span className="pill blue" style={{ height: 28 }}><CloudSnow size={13} /> Snow emergency</span>}
      <span className="clock"><Clock3 size={14} />{day(now)} · {time(now)}</span>
      <ThemeToggle />
      <RoleSwitcher role={role} />
    </header>
  )
}

export function SideNav({ role, groups }) {
  const path = usePath()
  const r = ROLES[role]
  return (
    <nav className="sidenav">
      <div className="sn-who"><Avatar role={role} size={36} /><div><b>{r.name}</b><span>{r.title}</span></div></div>
      {groups.map(g => (
        <div key={g.label}>
          <div className="sn-label">{g.label}</div>
          {g.items.map(it => {
            const on = it.exact ? path === it.to : path === it.to || path.startsWith(it.to + '/')
            const I = it.icon
            return (
              <Link key={it.to} to={it.to} className={`navitem ${on ? 'on' : ''}`}>
                <I size={17} strokeWidth={2} />{it.label}
                {it.count > 0 && <span key={it.count} className={`count ${it.agent ? 'agent' : ''}`}>{it.count}</span>}
              </Link>
            )
          })}
        </div>
      ))}
      <div className="foot">Concept prototype · not affiliated with the City of Pittsburgh · map © OpenStreetMap · <Link to="/credits" style={{ textDecoration: 'underline' }}>Photo credits</Link></div>
    </nav>
  )
}

export function AgentPanel({ role, open = true, setOpen = () => {} }) {
  const feed = useStore(s => s.feed)
  const stats = useStore(s => s.stats)
  const running = useStore(s => s.running)
  const audit = useStore(s => s.audit)
  const openN = useStore(s => s.requests.filter(isOpen).length)
  const decisions = useStore(s => s.requests.filter(q => q.status === 'review' || (q.flags.includes('escalated') && isOpen(q))).length + s.proposals.filter(p => p.status === 'pending').length)
  const [tab, setTab] = useState('all')
  const [why, setWhy] = useState(null)
  const seen = useRef(new Set(feed.map(f => f.id)))
  useEffect(() => { const t = setTimeout(() => feed.forEach(f => seen.current.add(f.id)), 2300); return () => clearTimeout(t) }, [feed])
  if (!open) return (
    <aside className="agentpanel closed">
      <button className="iconbtn" onClick={() => setOpen(true)} aria-label="Open AI activity"><PanelRightOpen size={17} /></button>
      <button className="aprail" onClick={() => setOpen(true)} title="AI activity"><AgentMark busy={!!running} />{decisions > 0 && <i>{decisions}</i>}</button>
      <span className="aprail-l">AI activity</span>
    </aside>
  )
  const list = feed.filter(f => tab === 'all' || (tab === 'comms' ? f.kind === 'notify' : ['merge', 'route', 'priority', 'plan', 'storm', 'nudge', 'escalate', 'proposal', 'review', 'reopen', 'resolve'].includes(f.kind)))
  const base = role === 'dept' ? '/dept/request/' : role === 'council' ? '/council/requests/' : '/ops/requests/'
  return (
    <aside className="agentpanel">
      <div className="ap-head">
        <div className="row" style={{ gap: 10 }}>
          <AgentMark busy={!!running} />
          <div style={{ flex: 1 }}><b style={{ fontSize: 14 }}>PCC agent</b><div className="live"><i />{running ? 'Working on a new report' : `Watching ${openN} open requests`}</div></div>
          <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Collapse"><PanelRightClose size={17} /></button>
        </div>
        <div className="ap-stats">
          <div><b>{stats.merged}</b><span>duplicates merged</span></div>
          <div><b>{stats.routed}</b><span>requests routed</span></div>
          <div><b>{stats.notified}</b><span>residents updated</span></div>
        </div>
        {role === 'ops' && decisions > 0 && (
          <Link to="/ops/decisions" className="callout" style={{ marginTop: 10, padding: '9px 12px', alignItems: 'center' }}>
            <span style={{ flex: 1 }}><b>{decisions} decision{decisions === 1 ? '' : 's'}</b> waiting for you</span><ArrowRight size={15} />
          </Link>
        )}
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
      <div className="ap-tabs">
        {[['all', 'Everything'], ['decisions', 'Decisions'], ['comms', 'Messages sent']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="ap-feed">
        {list.map(f => {
          const a = audit.find(x => x.id === 'A' + f.id.slice(1))
          const canUndo = a?.before && !a.undone && role === 'ops'
          return (
            <div key={f.id} className={`fe ${f.undone ? 'undone' : ''} ${!seen.current.has(f.id) ? 'fresh' : ''}`}>
              <span className={`ic ${['nudge', 'escalate', 'proposal', 'reopen'].includes(f.kind) ? 'warn' : ''}`}><FeedIcon kind={f.kind} /></span>
              <div>
                <div className="t">{f.text}</div>
                {why === f.id && <div className="why">{f.why}</div>}
                <div className="meta">
                  <span>{time(f.at)}</span>
                  {f.tool && <span className="toolchip">{f.tool}</span>}
                  <button onClick={() => setWhy(why === f.id ? null : f.id)}>{why === f.id ? 'Hide reason' : 'Why?'}</button>
                  {f.reqId && <button onClick={() => navigate(base + f.reqId)}>Open</button>}
                  {canUndo && <button onClick={() => undo(a.id)}>Undo</button>}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}

function ToastItem({ t }) {
  useEffect(() => { const x = setTimeout(() => dismissToast(t.id), 5000); return () => clearTimeout(x) }, [t.id])
  return (
    <div className={`toast ${t.kind}`}>
      <AgentMark size="sm" />
      <span>{t.text}</span>
      {t.link && <button onClick={() => { dismissToast(t.id); navigate(t.link) }}>View</button>}
      <i className="bar" />
    </div>
  )
}
export function Toasts() {
  const toasts = useStore(s => s.toasts)
  return <div className="toasts" aria-live="polite">{toasts.slice(-3).map(t => <ToastItem key={t.id} t={t} />)}</div>
}

export function DemoControls() {
  const [open, setOpen] = useState(false)
  const storm = useStore(s => s.storm)
  const broken = useStore(s => s.plows.some(p => p.status === 'broken'))
  const ref = useRef()
  useEffect(() => {
    const f = e => { if (!ref.current?.contains(e.target)) setOpen(false) }
    window.addEventListener('mousedown', f); return () => window.removeEventListener('mousedown', f)
  }, [])
  const items = [
    { icon: PlayCircle, label: 'Play the guided demo', sub: `${GUIDE.length} steps across both portals`, fn: () => { reset(); setGuided(0); navigate(GUIDE[0].path) } },
    { icon: CloudSnow, label: 'Start a snowstorm', sub: storm ? 'Storm already active' : 'Residents report unplowed streets', fn: () => { triggerStorm(); navigate('/dept/winter') }, off: !!storm },
    { icon: Truck, label: 'Break 2 plows', sub: storm ? 'The AI proposes a new route plan' : 'Start a snowstorm first', fn: () => { breakPlows(2); navigate('/ops/decisions') }, off: !storm || broken },
    { icon: Wrench, label: 'Repair all plows', sub: 'Fleet back to 8', fn: repairPlows, off: !broken },
    { icon: FastForward, label: 'Move the clock 12 hours', sub: 'Late work gets a reminder, then an escalation', fn: () => advance(12) },
    { icon: RotateCcw, label: 'Reset the city', sub: 'Back to Monday 9:12 AM', fn: () => { reset(); navigate('/') } },
  ]
  return (
    <div className="demofab" ref={ref}>
      {open && (
        <div className="demopanel">
          <div className="h">Presenter controls (not part of the product)</div>
          {items.map(it => (
            <button key={it.label} className="it" disabled={it.off} style={it.off ? { opacity: .4 } : null} onClick={() => { it.fn(); setOpen(false) }}>
              <it.icon size={17} /><div>{it.label}<span>{it.sub}</span></div>
            </button>
          ))}
        </div>
      )}
      <button onClick={() => setOpen(o => !o)}><FlaskConical size={15} />Demo</button>
    </div>
  )
}

export function Guided() {
  const g = useStore(s => s.guided)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState({})
  if (g === null || g === undefined) return null
  const st = GUIDE[g]
  const go = i => { setGuided(i); navigate(GUIDE[i].path) }
  const run = async () => { setBusy(true); try { await st.action() } finally { setBusy(false); setDone(d => ({ ...d, [g]: true })) } }
  const res = st.who.startsWith('Resident')
  return (
    <div className="guided" role="dialog" aria-label="Guided demo" key={g}>
      <span className="n">{g + 1}</span>
      <div>
        <span className={`gwho ${res ? 'res' : ''}`}>{res ? <Smartphone size={11} /> : <Building2 size={11} />}{st.who}</span>
        <b>{st.title}</b>
        <p>{st.text}</p>
        <div className="dots">{GUIDE.map((_, i) => <i key={i} className={i <= g ? 'on' : ''} />)}</div>
      </div>
      <div className="row">
        {st.action && <button className="btn sm primary" disabled={busy || (done[g] && !st.repeat)} onClick={run}>{busy ? 'Working…' : done[g] && !st.repeat ? <><Check size={13} />Done</> : st.actionLabel}</button>}
        {g > 0 && <button className="btn sm" onClick={() => go(g - 1)} aria-label="Previous step"><ChevronLeft size={14} /></button>}
        {g < GUIDE.length - 1 ? <button className="btn sm go" onClick={() => go(g + 1)}>Next <ArrowRight size={14} /></button> : <button className="btn sm" onClick={() => setGuided(null)}>Finish</button>}
        <button className="iconbtn" onClick={() => setGuided(null)} aria-label="Close guide"><X size={16} /></button>
      </div>
    </div>
  )
}

export default function Shell({ role, groups, children, agent = true }) {
  const [open, setOpen] = useState(() => { try { const v = localStorage.getItem('pcc-ap'); return v ? v !== '0' : innerWidth >= 1560 } catch { return true } })
  const set = v => { setOpen(v); try { localStorage.setItem('pcc-ap', v ? '1' : '0') } catch {} }
  return (
    <div className={`app ${agent ? (open ? '' : 'agent-closed') : 'noagent'}`}>
      <TopBar role={role} />
      <LoopBar />
      <SideNav role={role} groups={groups} />
      <main className="main">{children}</main>
      {agent && <AgentPanel role={role} open={open} setOpen={set} />}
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

export function PhoneQR({ path, label }) {
  const [svg, setSvg] = useState('')
  const url = `${location.origin}${path}?phone`
  useEffect(() => { QRCode.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#111318', light: '#0000' } }).then(setSvg) }, [url])
  return (
    <div className="qrcard">
      <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} />
      <div><b>{label}</b><small>Scan with your camera to open it full screen on your phone.</small></div>
    </div>
  )
}

export function PhoneLayout({ role, left, right, tabbar, children, screenKey }) {
  const sc = usePhoneScale()
  const mobile = usePhoneMode()
  return (
    <div className={`app noagent phoneonly ${mobile ? 'phonemode' : ''}`} style={{ gridTemplateColumns: '1fr', overflow: 'auto' }}>
      <TopBar role={role} />
      <LoopBar />
      <div className="resbg">
        <div className="resgrid">
          <aside className="resside">{left}<PhoneQR path={role === 'crew' ? '/crew' : '/resident'} label={role === 'crew' ? 'Open the crew app on your phone' : 'Open the resident app on your phone'} /></aside>
          <div className="phone-fit" style={{ '--s': sc }}><div className="phone">
            <div className="notch" />
            <div className="screen">
              <div className="sbar"><span>9:41</span><span><svg width="17" height="11" viewBox="0 0 17 11"><rect x="0" y="7" width="3" height="4" rx="1" fill="currentColor" /><rect x="4.5" y="5" width="3" height="6" rx="1" fill="currentColor" /><rect x="9" y="2.5" width="3" height="8.5" rx="1" fill="currentColor" /><rect x="13.5" y="0" width="3" height="11" rx="1" fill="currentColor" /></svg><svg width="24" height="11" viewBox="0 0 24 11"><rect x=".5" y=".5" width="20" height="10" rx="3" fill="none" stroke="currentColor" opacity=".4" /><rect x="2" y="2" width="15" height="7" rx="1.6" fill="currentColor" /><rect x="21.5" y="3.5" width="1.6" height="4" rx=".8" fill="currentColor" opacity=".4" /></svg></span></div>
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
