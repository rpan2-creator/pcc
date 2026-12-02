import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Sun, Map as MapIcon, CloudRain, ExternalLink, CheckCircle2, ChevronLeft, MapPin, Navigation, Camera as CameraIcon, Check, ArrowRight, Building2, Smartphone, Radio, MessageSquare, TriangleAlert, ShieldCheck, Truck, Hammer, Timer, Construction, Siren, PackageOpen, Car, Droplets, Fuel, Lightbulb, Package, Mic, Send, WifiOff, Wifi, RefreshCw, Pencil, Clock3, Route as RouteIcon, ChevronUp, FileText, Bus, Flame } from 'lucide-react'
import { PhoneLayout } from '../components/Shell.jsx'
import MapView from '../components/MapView.jsx'
import Camera, { ShotCheck, shotSrc } from '../components/Camera.jsx'
import { useStore, priorityOf, crewCheckIn, crewEnRoute, crewBlock, crewFinish, crewReply, endShift, OUTCOMES, timesOf, pushToast } from '../store.js'
import { toLL, CATEGORIES, districtName } from '../data/city.js'
import { EXTRA } from '../data/photos.js'
import { Photo, CatIcon, AgentMark, AITag, LEVEL, SAY, stateKey, resSay } from '../components/ui.jsx'
import { Link, navigate, usePath } from '../router.jsx'
import { time, ago, day } from '../format.js'
import { FIXNOTE } from './RequestDetail.jsx'
import { dayPlan, routeOf, km, fmtClock, SHIFT } from '../crews.js'

const D = 864e5
const LV = { high: '#D2483A', medium: '#B2762C', low: '#7C828D' }
const afterOf = q => (EXTRA.fix?.[q.category] || EXTRA.crew).src
const leadName = c => c.lead.replace('T.', 'Tom').replace('R.', 'Rosa').replace('K.', 'Kofi').replace('M.', 'Mia')
const actorOf = c => `${leadName(c)} (${c.name})`
const TRUCK = c => 200 + ([...c.id].reduce((a, x) => a + x.charCodeAt(0), 0) % 60)

// ---- crew-phone state: shift, signal, the order the lead chose ----
let local = (() => { try { return { shift: null, online: true, pending: [], order: null, ...JSON.parse(localStorage.getItem('pcc-crew') || '{}'), pending: [], online: true } } catch { return { shift: null, online: true, pending: [], order: null } } })()
const subs = new Set()
const setLocal = patch => { local = { ...local, ...patch }; try { localStorage.setItem('pcc-crew', JSON.stringify({ shift: local.shift, order: local.order })) } catch {} ; subs.forEach(f => f()) }
addEventListener('pcc-reset', () => setLocal({ shift: null, order: null, pending: [], online: true }))
const useLocal = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => local)
// X17: with no signal, actions wait on the phone and go up when it is back
function act(label, fn) {
  if (local.online) return fn()
  setLocal({ pending: [...local.pending, { label, fn }] })
}
function goOnline(on) {
  setLocal({ online: on })
  if (on && local.pending.length) {
    const list = local.pending; setLocal({ pending: [] })
    list.forEach((p, i) => setTimeout(() => p.fn(), 300 * i))
    setTimeout(() => pushToast(`Back online: ${list.length} update${list.length === 1 ? '' : 's'} uploaded`, 'ok'), 300 * list.length)
  }
}

function crewOf(s) {
  const q = s.requests.find(x => x.id === 'REQ-2041')
  return s.crews.find(c => c.id === q?.crew) || s.crews.find(c => c.id === 'C-PW2') || s.crews[0]
}

export default function Crew({ sub, id }) {
  const s = useStore()
  const L = useLocal()
  const crew = crewOf(s)
  const plan = useMemo(() => dayPlan(crew, s, L.order), [s.requests, s.now, crew.id, L.order])
  const todo = plan.route
  const mine = s.requests.filter(q => q.crew === crew.id)
  const done = mine.filter(q => ['resolved', 'closed'].includes(q.status)).sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0))
  const msgs = s.audit.filter(a => (a.crew === crew.id || mine.some(q => q.id === a.reqId)) && a.kind !== 'notify').slice(0, 40)
  const started = s.guided !== null && s.guided !== undefined ? true : !!(L.shift && L.shift.at <= s.now && !L.shift.ended)
  let screen
  if (sub === 'job') screen = <Job s={s} id={id} crew={crew} todo={todo} plan={plan} />
  else if (sub === 'map') screen = <CrewMap s={s} todo={todo} plan={plan} crew={crew} />
  else if (sub === 'messages') screen = <Messages s={s} msgs={msgs} crew={crew} />
  else if (sub === 'done') screen = <Done s={s} done={done} crew={crew} plan={plan} />
  else screen = started ? <Today s={s} crew={crew} todo={todo} done={done} msgs={msgs} plan={plan} /> : <ShiftStart s={s} crew={crew} plan={plan} />

  const left = (
    <>
      <h2>Crew app</h2>
      <p>Close the loop from the street.</p>
      <div className="feat3">
        <div><span><Navigation size={18} /></span><b>A route that fits the shift</b><small>Ordered by risk and distance</small></div>
        <div><span><ShieldCheck size={18} /></span><b>Safety notes from the AI</b><small>Gas lines, school buses, traffic</small></div>
        <div><span><CameraIcon size={18} /></span><b>Close with a photo</b><small>The AI writes the note</small></div>
      </div>
      <div className="netdemo">
        <span>{L.online ? <Wifi size={15} /> : <WifiOff size={15} />}<b>{L.online ? 'Signal: good' : 'Signal: none'}</b></span>
        <button className="btn sm" onClick={() => goOnline(!L.online)}>{L.online ? 'Simulate no signal' : 'Restore signal'}</button>
      </div>
    </>
  )
  const focus = s.requests.find(x => x.id === id) || s.requests.find(x => x.id === 'REQ-2041' && x.crew === crew.id) || todo[0] || done[0]
  return <PhoneLayout role="crew" left={left} right={<LiveLink s={s} q={focus} />} screenKey={sub + (id || '') + started} tabbar={started ? <CrewTabs n={todo.length} m={msgs.filter(a => s.now - a.at < D && a.actor !== actorOf(crew)).length} /> : null}>
    {!L.online || L.pending.length ? <NetBar L={L} /> : null}
    {screen}
  </PhoneLayout>
}

function NetBar({ L }) {
  return (
    <div className={`netbar ${L.online ? 'up' : ''}`}>
      {L.online ? <RefreshCw size={14} className="spin" /> : <WifiOff size={14} />}
      <span>{L.online ? 'Uploading…' : `No signal · ${L.pending.length} update${L.pending.length === 1 ? '' : 's'} waiting to upload`}</span>
      {!L.online && <button onClick={() => goOnline(true)}>Retry</button>}
    </div>
  )
}

function CrewTabs({ n, m }) {
  const path = usePath()
  const tabs = [['/crew', 'Today', Sun, n], ['/crew/map', 'Route', MapIcon], ['/crew/messages', 'Dispatch', MessageSquare, m], ['/crew/done', 'Done', CheckCircle2]]
  return (
    <nav className="tabbar">
      {tabs.map(([to, l, I, badge]) => {
        const on = to === '/crew' ? path === to || path.startsWith('/crew/job') : path.startsWith(to)
        return <Link key={to} to={to} className={on ? 'on' : ''}><span style={{ position: 'relative' }}><I size={21} strokeWidth={on ? 2.4 : 1.9} />{badge > 0 && <i className="tbn">{badge}</i>}</span>{l}</Link>
      })}
    </nav>
  )
}

function Head({ title, back, sub, right }) {
  return (
    <div className="apphead">
      {back ? <Link to={back} className="iconbtn" aria-label="Back"><ChevronLeft size={22} /></Link> : <span style={{ width: 8 }} />}
      <div style={{ flex: 1, minWidth: 0 }}><b>{title}</b>{sub && <div className="tiny muted" style={{ fontWeight: 500 }}>{sub}</div>}</div>
      {right}
    </div>
  )
}

function stateOf(q) {
  if (['resolved', 'closed'].includes(q.status)) return { k: 'done', label: 'Done', c: '#1E8A57' }
  if (q.blocked) return { k: 'blocked', label: 'Blocked', c: '#D2483A' }
  if (q.status === 'in_progress') return { k: 'site', label: 'On site', c: '#B2762C' }
  if (q.enRoute) return { k: 'route', label: 'On the way', c: '#B2762C' }
  return { k: 'todo', label: 'Ready to go', c: '#6B7A73' }
}

// W1: start of the day
function ShiftStart({ s, crew, plan }) {
  const [ok, setOk] = useState({})
  const checks = [['fuel', 'Fuel above half', Fuel, '72%'], ['lights', 'Lights and beacon work', Lightbulb, ''], ['mats', 'Materials loaded', Package, 'hot mix 0.5 t, cold patch, cones']]
  const all = checks.every(c => ok[c[0]])
  return (
    <>
      <Head title={`Morning, ${leadName(crew).split(' ')[0]}`} sub={`${crew.name} · ${day(s.now)}`} />
      <div style={{ padding: '2px 16px 30px' }}>
        <div className="shiftcard">
          <div className="sh-top"><span className="sh-truck"><Truck size={20} /></span><div><b>Truck {TRUCK(crew)}</b><small>{crew.name} · shift {fmtClock(plan.start)}–{fmtClock(plan.end)}</small></div></div>
          <div className="sh-day"><div><b>{plan.today.length}</b><small>jobs today</small></div><div><b>{plan.route.reduce((a, q, i) => a + (i ? km(plan.route[i - 1], q) : 0), 0).toFixed(1)}</b><small>km</small></div><div><b>{fmtClock(plan.finish)}</b><small>expected finish</small></div></div>
          <div className="tiny muted" style={{ fontWeight: 700, margin: '14px 0 6px' }}>Truck check</div>
          {checks.map(([k, l, I, v]) => <button key={k} className={`checkrow ${ok[k] ? 'on' : ''}`} onClick={() => setOk(x => ({ ...x, [k]: !x[k] }))}><span className="cb">{ok[k] && <Check size={13} strokeWidth={3} />}</span><I size={15} />{l}{v && <small>{v}</small>}</button>)}
          <div className="weather"><CloudRain size={18} /><div><b>38°F, rain after 3 PM</b><small>Wind 9 mph · roads dry this morning</small></div></div>
          <div className="aitip"><AgentMark size="sm" /><span>Hot asphalt does not set in the rain, so your pothole jobs are first and the sidewalk work is after lunch.</span></div>
          <button className="lbtn primary block" style={{ marginTop: 14, height: 50 }} disabled={!all} onClick={() => setLocal({ shift: { at: s.now, ended: false } })}><Sun size={16} />{all ? 'Start today’s shift' : `Check the truck first (${checks.filter(c => ok[c[0]]).length}/3)`}</button>
        </div>
      </div>
    </>
  )
}

function Today({ s, crew, todo, done, msgs, plan }) {
  const next = todo[0]
  const doneToday = plan.doneN
  const total = plan.today.filter(b => b.kind !== 'done').length + doneToday
  const pct = total ? doneToday / total : 0
  const dist = todo.reduce((a, q, i) => a + (i ? km(todo[i - 1], q) : 0), 0)
  const lastMsg = msgs.find(m => m.actor !== actorOf(crew))
  const fresh = todo.find(q => isNew(q, s))
  const [hideNew, setHideNew] = useState(false)
  const todayIds = new Set(plan.today.map(b => b.q.id))
  return (
    <>
      <Head title={`Morning, ${leadName(crew).split(' ')[0]}`} sub={`${crew.name} · Truck ${TRUCK(crew)}`} right={<span className="shift"><i />On shift</span>} />
      {fresh && !hideNew && <button className="newjob" onClick={() => { setHideNew(true); navigate(`/crew/job/${fresh.id}`) }}><span className="nj-i"><Truck size={16} /></span><span><b>New job: {fresh.address} {CATEGORIES[fresh.category].label.toLowerCase()}</b><small>Added to your route as stop {todo.indexOf(fresh) + 1} · from Public Works</small></span><ArrowRight size={16} /></button>}
      <div style={{ padding: '2px 16px 24px' }}>
        <div className="crewhero">
          <div className="ring" style={{ '--p': pct }}><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" /><circle cx="22" cy="22" r="18" className="fg" /></svg><b>{doneToday}/{total}</b></div>
          <div style={{ flex: 1 }}>
            <b>{todo.length ? `${todo.length} stop${todo.length === 1 ? '' : 's'} left` : 'Route done'}</b>
            <span>{todo.length ? `${dist.toFixed(1)} km · finish about ${fmtClock(plan.finish)}` : 'Nice work. Residents are confirming.'}</span>
          </div>
        </div>
        {plan.over > 0.25 && plan.suggest && (
          <div className="overcard"><Clock3 size={16} /><div><b>Your route runs to {fmtClock(plan.finish)}, {plan.over.toFixed(1)} h past {fmtClock(plan.end)}</b><small><AgentMark size="sm" />The AI suggests giving {plan.suggest.q.address} ({CATEGORIES[plan.suggest.q.category].label.toLowerCase()}, low priority) to {plan.suggest.to.name}.</small><button className="lbtn sm" onClick={() => act('Message to dispatch', () => crewReply(crew.id, `Can ${plan.suggest.to.name} take ${plan.suggest.q.address}? My route runs past the shift.`, actorOf(crew)))}><Send size={13} />Ask dispatch</button></div></div>
        )}
        {lastMsg && (
          <Link to="/crew/messages" className="dispatch">
            <span className="di">{lastMsg.actor === 'agent' ? <AgentMark size="sm" /> : <Building2 size={15} />}</span>
            <div style={{ flex: 1, minWidth: 0 }}><b>Dispatch · {lastMsg.actor === 'agent' ? 'PCC AI' : lastMsg.actor}</b><span>{lastMsg.text}</span></div>
            <time>{ago(lastMsg.at, s.now)}</time>
          </Link>
        )}

        {next && <NextCard s={s} q={next} crew={crew} />}

        {todo.length > 1 && <>
          <div className="lsec-h"><b>Then</b><Link to="/crew/map" className="tiny" style={{ fontWeight: 650, color: '#B2762C' }}>See route</Link></div>
          {todo.slice(1).filter(q => todayIds.has(q.id)).map((q, i) => <JobRow key={q.id} q={q} s={s} i={i + 1} prev={todo[i]} at={plan.blocks.find(b => b.q.id === q.id)} />)}
          {plan.later.length > 0 && <><div className="lsec-h"><b>Later this week</b><span className="tiny muted">{plan.later.length} · does not fit today’s shift</span></div>{plan.later.map((b, i) => <JobRow key={b.q.id} q={b.q} s={s} i={todo.indexOf(b.q)} later />)}</>}
        </>}
        {!todo.length && (
          <div className="lcard" style={{ textAlign: 'center', padding: '28px 18px' }}>
            <CheckCircle2 size={30} color="#1E8A57" />
            <b style={{ display: 'block', marginTop: 8 }}>No jobs left today</b>
            <p className="tiny muted" style={{ marginTop: 6, lineHeight: 1.5 }}>New jobs appear here the moment Public Works books this crew. Send your day report from Done.</p>
          </div>
        )}
      </div>
    </>
  )
}

// W2 + X15: the next stop, why it is first, and one button that says exactly what it does
function NextCard({ s, q, crew }) {
  const p = priorityOf(q, s), st = stateOf(q)
  const top = [...p.factors].sort((a, b) => b.contrib - a.contrib)[0]
  const act0 = st.k === 'site' ? ['Finish the job on site', Hammer, () => navigate(`/crew/job/${q.id}`)]
    : st.k === 'route' ? ['I’ve arrived · check in', MapPin, () => { act('Check-in', () => crewCheckIn(q.id, actorOf(crew))); navigate(`/crew/job/${q.id}`) }]
    : st.k === 'blocked' ? ['See what’s blocking it', TriangleAlert, () => navigate(`/crew/job/${q.id}`)]
    : [`Drive to stop 1 · about 12 min`, Navigation, () => act('Start route', () => crewEnRoute(q.id, 12, actorOf(crew)))]
  const I = act0[1]
  return (
    <div className="nextjob">
      <div className="nj-top" onClick={() => navigate(`/crew/job/${q.id}`)}>
        <Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 76, aspectRatio: '1', borderRadius: 16, flex: 'none' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="nj-k"><span className="jn">1</span>Up next<span className="spacer" /><span className="stp" style={{ color: st.c, background: st.c + '18' }}>{st.label}</span></div>
          <b>{CATEGORIES[q.category].label}{isNew(q, s) && <span className="newpill">New</span>}</b>
          <div className="tiny muted" style={{ marginTop: 2 }}>{q.address} · {districtName(q.district)}</div>
          <div className="row tiny" style={{ gap: 10, marginTop: 6 }}><span style={{ color: LV[p.level], fontWeight: 750 }}>{LEVEL[p.level]}</span><span className="muted">{q.reports.length} report{q.reports.length === 1 ? '' : 's'}</span><span className="muted"><Clock3 size={11} style={{ verticalAlign: -1 }} /> about {timesOf(q, s).work} h</span></div>
        </div>
      </div>
      <div className="whyfirst"><AgentMark size="sm" /><span><b>Why first: </b>the highest {top.label.toLowerCase()} on your route ({top.note.toLowerCase()}), and {q.reports.length} residents are waiting.</span></div>
      <button className="lbtn primary block" style={{ marginTop: 10, height: 48 }} onClick={act0[2]}><I size={16} />{act0[0]}</button>
    </div>
  )
}

const isNew = (q, s) => q.timeline.some(t => /assigned|expedited|rebooked/.test(t.text) && s.now - t.at < 8 * 36e5)
function JobRow({ q, s, i, prev, at, later }) {
  const p = priorityOf(q, s), st = stateOf(q)
  return (
    <div className={`jobrow rowin ${later ? 'later' : ''}`} style={{ animationDelay: `${i * 40}ms` }} onClick={() => navigate(`/crew/job/${q.id}`)}>
      <span className="jn">{i + 1}</span>
      <CatIcon c={q.category} size={34} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontSize: 13.5 }}>{CATEGORIES[q.category].label}{isNew(q, s) && <span className="newpill">New</span>}</b>
        <div className="tiny muted" style={{ marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{q.address}</div>
        <div className="row tiny" style={{ gap: 8, marginTop: 4 }}>
          <span style={{ color: LV[p.level], fontWeight: 750 }}>{LEVEL[p.level]}</span>
          {st.k !== 'todo' ? <span style={{ color: st.c, fontWeight: 700 }}>{st.label}</span> : <span className="muted">{at ? `about ${fmtClock(at.start)}` : later ? 'later this week' : ''}{prev ? ` · ${km(prev, q).toFixed(1)} km` : ''}</span>}
        </div>
      </div>
      <ArrowRight size={16} color="#9AA0AA" />
    </div>
  )
}

const STEPS = [['Drive', Navigation], ['Check in', MapPin], ['Safety', ShieldCheck], ['Fix', Hammer], ['Close', CameraIcon]]
const SAFETY = [['Cones and signs placed', Construction], ['Vest and gloves on', ShieldCheck], ['Traffic control in place', Siren], ['Underground lines marked', Droplets]]
const MATERIALS = { pothole: ['Hot asphalt 0.5 t', 'Cold patch', 'Tack coat'], sidewalk: ['Concrete grinder', 'Cold patch', 'Marking paint'], tree: ['Chainsaw', 'Chipper', 'Cones'], streetlight: ['LED head', 'Photocell', 'Bucket truck'], default: ['Standard kit', 'Cones', 'Marking paint'] }
const BLOCKS = [['Missing materials', PackageOpen], ['Needs another department: gas or water line under the patch', Building2], ['A vehicle is in the way', Car], ['Weather', CloudRain], ['Worse than reported', TriangleAlert]]
const SHORT = r => r.startsWith('Needs another department') ? 'Needs another department' : r
// A12: specific safety notes for this spot, from the city map and past jobs
function safetyTips(q) {
  const t = []
  if (/pothole|sidewalk|leak|flood/.test(q.category)) t.push(['Gas line 2 m under the street', 'Hand-dig near the marked line; no saw cuts deeper than 15 cm', Flame])
  if (q.nearby && /school|bus/i.test(q.nearby)) t.push(['School bus stops here 7:30–8:30 and 2:45–3:30', 'Keep the bus lane open; work outside those windows', Bus])
  if (!t.length) t.push(['Busy road at rush hour', 'Use a flagger until 9:30 AM', Siren])
  return t
}

function Job({ s, id, crew, todo, plan }) {
  const q = s.requests.find(x => x.id === id)
  const [safe, setSafe] = useState([])
  const [cam, setCam] = useState(false)
  const [shot, setShot] = useState(false)
  const [mats, setMats] = useState([])
  const [note, setNote] = useState('')
  const [editNote, setEditNote] = useState(false)
  const [outcome, setOutcome] = useState('fixed')
  const [blockOpen, setBlockOpen] = useState(false)
  const [blockShot, setBlockShot] = useState(false)
  const [rerouted, setRerouted] = useState(null)
  const [celebrate, setCelebrate] = useState(false)
  const [whyOpen, setWhyOpen] = useState(false)
  const [tick, setTick] = useState(0)
  useEffect(() => { const i = setInterval(() => setTick(x => x + 1), 1000); return () => clearInterval(i) }, [])
  if (!q) return <><Head title="Job" back="/crew" /><div className="lcard" style={{ margin: 16, padding: 16 }}>This job is no longer on your route.</div></>
  const p = priorityOf(q, s), st = stateOf(q)
  const reps = s.reports.filter(r => q.reports.includes(r.id)).sort((a, b) => b.at - a.at)
  const stepIx = st.k === 'todo' ? 0 : st.k === 'route' ? 1 : st.k === 'site' ? (safe.length < SAFETY.length ? 2 : shot ? 4 : 3) : st.k === 'done' ? 5 : 0
  const top = [...p.factors].sort((a, b) => b.contrib - a.contrib).slice(0, 2)
  const stop = todo.findIndex(x => x.id === q.id)
  const tips = safetyTips(q)
  const host = document.querySelector('.phone .screen')
  const checkin = q.timeline.filter(t => /checked in/.test(t.text)).slice(-1)[0]?.at || (q.status === 'in_progress' ? s.now - 25 * 60e3 : null)
  const onSite = checkin ? Math.max(0, (s.now - checkin) / 1000) + tick : 0
  const hz = tips.map((t, i) => ({ x: q.x + (i ? 10 : -12), y: q.y + (i ? -9 : 7), label: i ? 'Bus stop' : 'Gas line', kind: i ? 'bus' : 'gas' }))
  // A13: after the photo, the AI writes the note and picks the materials
  const aiFill = () => { setNote(FIXNOTE[q.category] || 'Repaired and inspected on site.'); setMats((MATERIALS[q.category] || MATERIALS.default).slice(0, 2)) }
  const nextStop = todo.find(x => x.id !== q.id && !x.flags.includes('blocked'))
  const close = () => {
    const mins = Math.round(onSite / 60) || 50
    act('Close job', () => crewFinish(q.id, outcome, note + (mats.length ? ` Used: ${mats.join(', ')}.` : ''), actorOf(crew), mins))
    setCelebrate(true); setTimeout(() => navigate('/crew'), 1700)
  }
  return (
    <>
      <Head title={CATEGORIES[q.category].label} back="/crew" sub={`${q.id}${stop >= 0 ? ` · stop ${stop + 1} of ${todo.length}` : ''}`} right={<span className="stp" style={{ color: st.c, background: st.c + '18' }}>{st.label}</span>} />
      <div style={{ padding: '0 16px 28px' }}>
        <div className="jobmap"><MapView requests={[q]} selected={q.id} now={s.now} height={170} theme="light" initial="focus" focusZoom={16.6} compact legend={false} tags={false} hazards={hz} /></div>
        <div style={{ marginTop: 12 }}>
          <b style={{ fontSize: 17, letterSpacing: '-.01em' }}>{q.address}</b>
          <div className="tiny muted" style={{ marginTop: 2 }}>{districtName(q.district)}{q.nearby ? ` · near ${q.nearby}` : ''} · about {timesOf(q, s).work} h of work</div>
        </div>

        {st.k !== 'done' && <div className="jsteps">{STEPS.map(([l, I], i) => <div key={l} className={i < stepIx ? 'done' : i === stepIx ? 'cur' : ''}><span>{i < stepIx ? <Check size={13} strokeWidth={3} /> : <I size={13} />}</span>{l}</div>)}</div>}

        {/* W4: what residents saw, as photos and one sentence */}
        <div className="respics">
          <div className="rp-row">{reps.slice(0, 6).map((r, i) => <Photo key={r.id} c={q.category} seed={i} style={{ width: 92, height: 92, aspectRatio: '1', borderRadius: 14, flex: 'none' }} />)}</div>
          <div className="rp-sum"><AgentMark size="sm" /><span><b>{reps.length} residents, in short: </b>{q.category === 'pothole' ? 'a deep hole in the right lane by the bus stop, getting bigger after rain; kids walk around it.' : `${CATEGORIES[q.category].label.toLowerCase()}, reported ${reps.length} times since ${day(reps[reps.length - 1]?.at || q.createdAt)}.`}</span></div>
        </div>

        <button className="lcard ai whycard" onClick={() => setWhyOpen(o => !o)} aria-expanded={whyOpen}>
          <div className="row tiny" style={{ gap: 6, fontWeight: 700 }}><AgentMark size="sm" />Why it's on your route<span className="spacer" /><ChevronUp size={14} style={{ transform: whyOpen ? 'none' : 'rotate(180deg)', transition: 'transform .2s', opacity: .6 }} /></div>
          <div className="whychips">{top.map(f => <span key={f.note}>{f.note}</span>)}<span>{q.reports.length} reports · {q.upvotes} votes</span></div>
          {whyOpen && <div className="tiny" style={{ marginTop: 8, lineHeight: 1.5, textAlign: 'left', color: '#55625B' }}>Priority {p.score}/100 ({LEVEL[p.level].toLowerCase()}). {p.factors.slice().sort((a, b) => b.contrib - a.contrib).map(f => `${f.label}: ${f.note}`).join('. ')}.</div>}
        </button>

        {q.blocked && st.k !== 'done' && <div className="lcard warnc"><TriangleAlert size={16} /><div><b className="small">Flagged: {q.blocked}</b><div className="tiny" style={{ marginTop: 2 }}>Public Works is rebooking it. Residents were told.</div></div></div>}

        {st.k === 'todo' && !q.blocked && (
          <div className="actcard">
            <div className="row" style={{ gap: 10 }}><span className="stepic"><Navigation size={16} /></span><div style={{ flex: 1 }}><b className="small">Drive there</b><div className="tiny muted">Residents get “a crew is on the way”.</div></div><button className="cantbtn" onClick={() => setBlockOpen(true)}><TriangleAlert size={12} />Can't finish</button></div>
            <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} onClick={() => act('Start route', () => crewEnRoute(q.id, 12, actorOf(crew)))}><Navigation size={16} />Drive here · about 12 min</button>
            <div className="row" style={{ gap: 8, marginTop: 8 }}>
              <a className="lbtn" style={{ flex: 1 }} href={`https://www.google.com/maps/dir/?api=1&destination=${toLL(q.x, q.y).reverse().join(',')}`} target="_blank" rel="noreferrer"><ExternalLink size={14} />Open in Maps</a>
              <button className="lbtn" style={{ flex: 1 }} onClick={() => act('Check-in', () => crewCheckIn(q.id, actorOf(crew)))}><MapPin size={15} />I’m already here</button>
            </div>
          </div>
        )}
        {st.k === 'route' && (
          <div className="actcard">
            <div className="row" style={{ gap: 10 }}><span className="stepic"><Truck size={16} /></span><div style={{ flex: 1 }}><b className="small">Check in</b><div className="tiny muted">On the way since {time(q.enRoute)} · residents were told</div></div><button className="cantbtn" onClick={() => setBlockOpen(true)}><TriangleAlert size={12} />Can't finish</button></div>
            <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} onClick={() => act('Check-in', () => crewCheckIn(q.id, actorOf(crew)))}><MapPin size={16} />I’ve arrived · check in</button>
            <div className="tiny muted" style={{ textAlign: 'center', marginTop: 6 }}>Records the time and your location. The timer starts.</div>
          </div>
        )}
        {st.k === 'site' && (
          <div className="actcard">
            <div className="row" style={{ marginBottom: 10 }}><div className="sitetimer"><Timer size={13} />On site <b>{Math.floor(onSite / 3600)}:{String(Math.floor(onSite / 60) % 60).padStart(2, '0')}:{String(Math.floor(onSite) % 60).padStart(2, '0')}</b></div><span className="spacer" /><button className="cantbtn" onClick={() => setBlockOpen(true)}><TriangleAlert size={12} />Can't finish</button></div>
            {/* A12 / W5 */}
            <div className="safetyai"><div className="row tiny" style={{ gap: 6, fontWeight: 750 }}><AgentMark size="sm" />Before you start · from the city map</div>{tips.map(([t, d, I]) => <div key={t} className="sa-it"><I size={15} /><div><b>{t}</b><small>{d}</small></div></div>)}</div>
            <div className="tiny muted" style={{ fontWeight: 700, margin: '12px 0 6px' }}>Safety check</div>
            {SAFETY.map(([l, I]) => (
              <button key={l} className={`checkrow ${safe.includes(l) ? 'on' : ''}`} onClick={() => setSafe(v => v.includes(l) ? v.filter(x => x !== l) : [...v, l])}><span className="cb">{safe.includes(l) && <Check size={13} strokeWidth={3} />}</span><I size={15} />{l}</button>
            ))}
            <div className={`fixblock ${safe.length < SAFETY.length ? 'locked' : ''}`}>
              <div className="tiny muted" style={{ fontWeight: 700, margin: '14px 0 6px' }}>Before and after</div>
              <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Photo c={q.category} label="Before · residents" style={{ aspectRatio: '1' }} />
                {shot ? <Photo src={afterOf(q)} c={q.category} label="After · you" style={{ aspectRatio: '1' }} /> : <button className="photodrop" style={{ aspectRatio: '1', minHeight: 0 }} onClick={() => setCam(true)}><CameraIcon size={22} /><span>Take the after photo</span></button>}
              </div>
              {shot && <>
                {/* X16 */}
                <div className="tiny muted" style={{ fontWeight: 700, margin: '14px 0 6px' }}>What happened</div>
                <div className="outcomes">{OUTCOMES.map(([k, l, d]) => <button key={k} className={outcome === k ? 'on' : ''} onClick={() => setOutcome(k)}><b>{l}</b><small>{d}</small></button>)}</div>
                {/* W7 / A13 */}
                <div className="ainote">
                  <div className="row" style={{ gap: 6 }}><AITag>Written by the AI from your photo</AITag><span className="spacer" /><button className="linkbtn" onClick={() => setEditNote(e => !e)}><Pencil size={12} />{editNote ? 'Done' : 'Edit'}</button></div>
                  {editNote ? <textarea className="linput" style={{ minHeight: 64, marginTop: 8 }} value={note} onChange={e => setNote(e.target.value)} aria-label="What you did" /> : <p>{note}</p>}
                  <div className="chipsrow" style={{ marginTop: 8 }}>{(MATERIALS[q.category] || MATERIALS.default).map(m => <button key={m} className={`fchip ${mats.includes(m) ? 'on' : ''}`} onClick={() => setMats(v => v.includes(m) ? v.filter(x => x !== m) : [...v, m])}>{m}</button>)}</div>
                </div>
              </>}
              <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} disabled={!shot || safe.length < SAFETY.length} onClick={close}><Check size={16} />{!shot ? 'Take the after photo to close' : outcome === 'fixed' ? 'Close and tell residents' : `Close as “${OUTCOMES.find(o => o[0] === outcome)[1].toLowerCase()}”`}</button>
            </div>
          </div>
        )}
        {st.k === 'done' && (
          <div className="confirmcard ok">
            <div className="row" style={{ gap: 8 }}><CheckCircle2 size={18} /><b>{q.status === 'closed' ? 'A resident confirmed the fix' : 'Closed. Waiting for a resident to confirm'}</b></div>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}><Photo c={q.category} label="Before" style={{ aspectRatio: '1' }} /><Photo src={afterOf(q)} c={q.category} label="After" style={{ aspectRatio: '1' }} /></div>
            <p className="tiny" style={{ marginTop: 10, lineHeight: 1.5 }}>{q.fixNote}</p>
            {todo[0] && <button className="lbtn primary block" style={{ marginTop: 12 }} onClick={() => navigate(`/crew/job/${todo[0].id}`)}>Next stop: {todo[0].address}<ArrowRight size={15} /></button>}
          </div>
        )}
      </div>

      {cam && <Camera after cat={q.category} label="Repaired" onShot={() => { setCam(false); setShot(true); aiFill() }} onClose={() => setCam(false)} />}
      {celebrate && host && createPortal(<div className="donefx crew" aria-live="polite"><span><Check size={34} strokeWidth={3} /></span><b>Closed. Residents notified.</b></div>, host)}
      {blockOpen && host && createPortal(
        <div className="sheet-scrim" onClick={() => setBlockOpen(false)}>
          <div className="sheet" onClick={e => e.stopPropagation()}>
            <i className="grab" />
            <b style={{ fontSize: 16 }}>What's stopping the fix?</b>
            <p className="tiny muted" style={{ margin: '4px 0 12px' }}>Dispatch gets this right away. Residents get an honest new date.</p>
            {BLOCKS.map(([l, I]) => <button key={l} className="checkrow" onClick={() => { const r = SHORT(l) === l ? l : 'Needs another department: gas line under the patch'; act('Flag a problem', () => crewBlock(q.id, r, actorOf(crew))); setBlockOpen(false); setRerouted({ reason: SHORT(l), next: nextStop }) }}><I size={16} />{SHORT(l)}<ArrowRight size={14} style={{ marginLeft: 'auto', opacity: .5 }} /></button>)}
            <button className={`lbtn block ${blockShot ? 'on' : ''}`} style={{ marginTop: 8 }} onClick={() => setBlockShot(v => !v)}><CameraIcon size={15} />{blockShot ? 'Photo added' : 'Add a photo (optional)'}</button>
          </div>
        </div>, host)}
      {/* W9 / A14: the AI re-plans at once */}
      {rerouted && host && createPortal(
        <div className="sheet-scrim" onClick={() => setRerouted(null)}>
          <div className="sheet" onClick={e => e.stopPropagation()}>
            <i className="grab" />
            <div className="rr-ok"><Check size={18} strokeWidth={3} /></div>
            <b style={{ fontSize: 16, display: 'block', textAlign: 'center' }}>Dispatch has it</b>
            <p className="tiny muted" style={{ textAlign: 'center', margin: '4px 0 14px' }}>“{rerouted.reason}” · residents were told</p>
            {rerouted.next ? <div className="rr-next"><AgentMark size="sm" /><div><b>Your next stop is {rerouted.next.address}</b><small>The AI moved it up · saves about 12 minutes of driving</small></div></div> : <div className="rr-next"><AgentMark size="sm" /><div><b>No other stops today</b><small>Head back to the yard or ask dispatch for work</small></div></div>}
            {rerouted.next && <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} onClick={() => { setRerouted(null); navigate(`/crew/job/${rerouted.next.id}`) }}><Navigation size={16} />Go to the next stop</button>}
          </div>
        </div>, host)}
    </>
  )
}

// W10: the map with a pull-up list of stops and their times; the AI may suggest a better order
function CrewMap({ s, todo, plan, crew }) {
  const [open, setOpen] = useState(false)
  const [taken, setTaken] = useState(false)
  const stops = Object.fromEntries(todo.map((q, i) => [q.id, i + 1]))
  const swapAt = todo.length >= 4 ? 3 : -1
  const sugg = swapAt > 0 && !taken && !local.order
  const accept = () => { const ids = todo.map(q => q.id); const [x] = ids.splice(swapAt, 1); ids.splice(1, 0, x); setLocal({ order: ids }); setTaken(true); pushToast('Route updated. Dispatch can see the new order.', 'ok') }
  return (
    <>
      <Head title="Today's route" sub={`${todo.length} stops · ${todo.reduce((a, q, i) => a + (i ? km(todo[i - 1], q) : 0), 0).toFixed(1)} km · finish about ${fmtClock(plan.finish)}`} />
      <div className="routewrap">
        <div className="jobmap routemap"><MapView requests={todo} path={todo} stops={stops} forcePins now={s.now} height="100%" theme="light" compact legend={false} tags={false} onSelect={id => navigate(`/crew/job/${id}`)} /></div>
        <div className={`rsheet ${open ? 'open' : ''}`}>
          <button className="rs-grab" onClick={() => setOpen(o => !o)} aria-expanded={open}><i /><span>{open ? 'Hide stops' : `Show ${todo.length} stops`}</span></button>
          {sugg && <div className="rs-sugg"><AgentMark size="sm" /><div><b>Move stop {swapAt + 1} up to stop 2</b><small>It sits between stops 1 and 2. Saves about 9 minutes.</small></div><button className="lbtn sm primary" onClick={accept}>Use it</button></div>}
          <div className="rs-list">
            {todo.map((q, i) => { const b = plan.blocks.find(x => x.q.id === q.id); return (
              <button key={q.id} className="rs-it" onClick={() => navigate(`/crew/job/${q.id}`)}><span className="jn">{i + 1}</span><div><b>{q.address}</b><small>{CATEGORIES[q.category].label} · {stateOf(q).label}</small></div><time>{b && b.start < plan.end ? fmtClock(b.start) : 'later'}</time></button>
            ) })}
          </div>
        </div>
      </div>
    </>
  )
}

// W11: a real conversation with dispatch; the AI's notices sit in the middle
function Messages({ s, msgs, crew }) {
  const [t, setT] = useState('')
  const [rec, setRec] = useState(false)
  const me = actorOf(crew)
  const list = [...msgs].reverse()
  const send = x => { if (!x.trim()) return; act('Message', () => crewReply(crew.id, x.trim(), me)); setT('') }
  const voice = () => { setRec(true); setTimeout(() => { setRec(false); setT('On site now, starting the patch.') }, 1600) }
  return (
    <>
      <Head title="Dispatch" sub="Public Works and the PCC AI" />
      <div className="chat">
        {list.map((m, i) => {
          const mine = m.actor === me, ai = m.actor === 'agent'
          return ai ? <div key={m.id} className="ch-sys rowin" onClick={() => m.reqId && navigate(`/crew/job/${m.reqId}`)}><AgentMark size="sm" /><span>{m.text}</span><time>{time(m.at)}</time></div>
            : <div key={m.id} className={`ch-msg ${mine ? 'me' : ''} rowin`} onClick={() => m.reqId && navigate(`/crew/job/${m.reqId}`)}>{!mine && <span className="ch-who">{m.actor}</span>}<div className="ch-b">{m.text.replace(/^[^:]+: /, '')}</div><time>{time(m.at)}</time></div>
        })}
        {!list.length && <div className="lcard tiny muted" style={{ textAlign: 'center', padding: 24 }}>No messages yet.</div>}
      </div>
      <div className="ch-bar">
        <div className="ch-quick">{['Got it', 'On site', 'Need backup', 'Running late'].map(x => <button key={x} className="fchip" onClick={() => send(x)}>{x}</button>)}</div>
        <div className="ch-in">
          <input value={t} onChange={e => setT(e.target.value)} onKeyDown={e => e.key === 'Enter' && send(t)} placeholder={rec ? 'Listening…' : 'Message dispatch'} />
          <button className={`ch-mic ${rec ? 'on' : ''}`} onClick={voice} aria-label="Speak a message"><Mic size={17} /></button>
          <button className="ch-send" disabled={!t.trim()} onClick={() => send(t)} aria-label="Send"><Send size={16} /></button>
        </div>
      </div>
    </>
  )
}

// W12 / A15: the day in numbers, before and after, and the report the AI wrote
function Done({ s, done, crew, plan }) {
  const L = useLocal()
  const today = done.filter(q => s.now - (q.resolvedAt || 0) < D)
  const list = today.length ? today : done.slice(0, 4)
  const hrs = list.reduce((a, q) => a + (q.workMin || 50) / 60, 0)
  const kms = list.reduce((a, q, i) => a + (i ? km(list[i - 1], q) : 2.1), 0)
  const blocked = s.requests.filter(q => q.crew === crew.id && q.flags.includes('blocked'))
  const mats = { pothole: 'hot asphalt about 1.5 t, cold patch 2 bags', sidewalk: 'concrete grinder, marking paint' }
  const report = `${list.length} jobs closed (${list.map(q => q.address).slice(0, 3).join(', ')}${list.length > 3 ? '…' : ''}). ${hrs.toFixed(1)} h on site, ${kms.toFixed(1)} km driven. Used ${mats.pothole}. ${blocked.length ? `${blocked.length} blocked: ${blocked.map(q => `${q.address} (${SHORT(q.blocked || '')})`).join('; ')}.` : 'Nothing blocked.'} ${plan.route.length} jobs carry over.`
  const [sent, setSent] = useState(!!L.shift?.ended)
  return (
    <>
      <Head title="Done" sub={`${today.length ? 'Today' : 'Last shift'} · residents confirm each fix`} />
      <div style={{ padding: '0 16px 30px' }}>
        <div className="daynums"><div><b>{list.length}</b><small>jobs closed</small></div><div><b>{hrs.toFixed(1)}</b><small>hours on site</small></div><div><b>{kms.toFixed(1)}</b><small>km driven</small></div></div>
        {list.map((q, i) => (
          <div key={q.id} className="ba-row rowin" style={{ animationDelay: `${i * 35}ms` }} onClick={() => navigate(`/crew/job/${q.id}`)}>
            <div className="ba-ph"><Photo c={q.category} style={{ aspectRatio: '1', borderRadius: 10 }} /><Photo src={afterOf(q)} c={q.category} style={{ aspectRatio: '1', borderRadius: 10 }} /></div>
            <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13 }}>{CATEGORIES[q.category].label}</b><div className="tiny muted ell">{q.address} · {ago(q.resolvedAt, s.now)}</div></div>
            <span className="stp" style={{ color: q.status === 'closed' ? '#1E8A57' : '#B2762C', background: q.status === 'closed' ? '#1E8A5718' : '#B2762C18' }}>{q.status === 'closed' ? 'Confirmed' : 'Waiting'}</span>
          </div>
        ))}
        {!list.length && <div className="lcard tiny muted" style={{ textAlign: 'center', padding: 24 }}>Nothing closed yet today.</div>}
        <div className="shiftreport">
          <div className="row" style={{ gap: 6 }}><AITag>Day report, written by the AI</AITag></div>
          <p>{report}</p>
          {sent ? <div className="sr-sent"><Check size={15} />Sent to Public Works at {time(s.now)}. Shift ended.</div>
            : <button className="lbtn primary block" style={{ height: 50 }} onClick={() => { act('Day report', () => endShift(crew.id, report, actorOf(crew))); setLocal({ shift: { ...(local.shift || { at: s.now }), ended: true } }); setSent(true) }}><FileText size={16} />Send report and end shift</button>}
        </div>
      </div>
    </>
  )
}

// Right side panel: the same job, as the other two apps see it right now
function LiveLink({ s, q }) {
  if (!q) return null
  const msg = (s.inbox || []).find(m => m.reqId === q.id)
  const lastLog = s.audit.find(a => a.reqId === q.id && a.kind !== 'notify')
  const sent = s.audit.find(a => a.reqId === q.id && a.kind === 'notify')
  const tl = q.timeline[q.timeline.length - 1]
  return (
    <div className="card">
      <div className="cardhead"><Radio size={15} /><h3>Synced live</h3><span className="right tiny muted">{q.id}</span></div>
      <Link to={`/ops/requests/${q.id}`} className="notif">
        <div className="row tiny muted" style={{ gap: 6, marginBottom: 4 }}><Building2 size={13} />Staff console · {SAY.staff[stateKey(q)]}</div>
        <div className="small" style={{ color: 'var(--tx2)', lineHeight: 1.5 }}>{lastLog ? lastLog.text : tl ? tl.text : 'Booked for your crew'}</div>
      </Link>
      <Link to={`/resident/issue/${q.id}`} className="notif">
        <div className="row tiny muted" style={{ gap: 6, marginBottom: 4 }}><Smartphone size={13} />Resident app · {resSay(q)}</div>
        <div className="small" style={{ color: 'var(--tx2)', lineHeight: 1.5 }}>{msg ? msg.text : sent ? sent.text : `${q.reports.length} resident${q.reports.length === 1 ? '' : 's'} follow this request`}</div>
      </Link>
    </div>
  )
}
