import { useMemo, useState } from 'react'
import { ListChecks, Map as MapIcon, CheckCircle2, ChevronLeft, MapPin, Navigation, Camera, Check, ArrowRight, Building2, Smartphone, Radio, MessageSquare, TriangleAlert, ShieldCheck, Truck, Hammer, Timer, Construction, Siren, PackageOpen, Users, Car, Droplets } from 'lucide-react'
import { PhoneLayout } from '../components/Shell.jsx'
import MapView from '../components/MapView.jsx'
import { useStore, priorityOf, crewCheckIn, crewClose, crewEnRoute, crewBlock } from '../store.js'
import { EXTRA } from '../data/photos.js'
import { CATEGORIES, districtName } from '../data/city.js'
import { Photo, CatIcon, AgentMark, LEVEL } from '../components/ui.jsx'
import { Link, navigate, usePath } from '../router.jsx'
import { time, ago, day } from '../format.js'
import { FIXNOTE } from './RequestDetail.jsx'

const D = 864e5
const LV = { high: '#E5484D', medium: '#D9822B', low: '#7C828D' }
const afterOf = q => (EXTRA.fix?.[q.category] || EXTRA.crew).src
const leadName = c => c.lead.replace('T.', 'Tom').replace('R.', 'Rosa').replace('K.', 'Kofi').replace('M.', 'Mia')
const actorOf = c => `${leadName(c)} (${c.name})`

function crewOf(s) {
  // this phone belongs to whoever has REQ-2041, otherwise crew 2
  const q = s.requests.find(x => x.id === 'REQ-2041')
  return s.crews.find(c => c.id === q?.crew) || s.crews.find(c => c.id === 'C-PW2') || s.crews[0]
}
// stops in driving order: on-site first, then nearest-neighbour from the earliest booking
function routeOf(jobs) {
  const first = jobs.filter(q => q.status === 'in_progress')
  const pool = jobs.filter(q => q.status !== 'in_progress').sort((a, b) => (a.scheduledFor || 0) - (b.scheduledFor || 0))
  const out = [...first]
  if (!out.length && pool.length) out.push(pool.shift())
  let cur = out[out.length - 1]
  while (pool.length) { pool.sort((a, b) => Math.hypot(a.x - cur.x, a.y - cur.y) - Math.hypot(b.x - cur.x, b.y - cur.y)); cur = pool.shift(); out.push(cur) }
  return out
}
const km = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) * 4.2 / 1000

export default function Crew({ sub, id }) {
  const s = useStore()
  const crew = crewOf(s)
  const mine = s.requests.filter(q => q.crew === crew.id)
  const todo = useMemo(() => routeOf(mine.filter(q => ['scheduled', 'in_progress'].includes(q.status))), [s.requests, crew.id])
  const done = mine.filter(q => ['resolved', 'closed'].includes(q.status)).sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0))
  const msgs = s.audit.filter(a => mine.some(q => q.id === a.reqId) && a.kind !== 'notify' && a.actor !== actorOf(crew)).slice(0, 30)
  let screen
  if (sub === 'job') screen = <Job s={s} id={id} crew={crew} todo={todo} />
  else if (sub === 'map') screen = <CrewMap s={s} todo={todo} />
  else if (sub === 'messages') screen = <Messages s={s} msgs={msgs} />
  else if (sub === 'done') screen = <Done s={s} done={done} />
  else screen = <Today s={s} crew={crew} todo={todo} done={done} msgs={msgs} />

  const left = (
    <>
      <h2>Crew app</h2>
      <p>Close the loop from the street.</p>
      <div className="feat3">
        <div><span><Navigation size={18} /></span><b>Route for the day</b><small>Ranked by risk, ordered by distance</small></div>
        <div><span><MapPin size={18} /></span><b>On the way, on site</b><small>Residents are told automatically</small></div>
        <div><span><Camera size={18} /></span><b>Close with a photo</b><small>Or flag what blocks the fix</small></div>
      </div>
    </>
  )
  const focus = s.requests.find(x => x.id === id) || s.requests.find(x => x.id === 'REQ-2041' && x.crew === crew.id) || todo[0] || done[0]
  return <PhoneLayout role="crew" left={left} right={<LiveLink s={s} q={focus} />} screenKey={sub + (id || '')} tabbar={<CrewTabs n={todo.length} m={msgs.filter(a => s.now - a.at < D).length} />}>{screen}</PhoneLayout>
}

function CrewTabs({ n, m }) {
  const path = usePath()
  const tabs = [['/crew', 'Today', ListChecks, n], ['/crew/map', 'Route', MapIcon], ['/crew/messages', 'Dispatch', MessageSquare, m], ['/crew/done', 'Done', CheckCircle2]]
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
  if (['resolved', 'closed'].includes(q.status)) return { k: 'done', label: q.status === 'closed' ? 'Confirmed' : 'Closed', c: '#2E9B68' }
  if (q.blocked) return { k: 'blocked', label: 'Flagged', c: '#E5484D' }
  if (q.status === 'in_progress') return { k: 'site', label: 'On site', c: '#D9822B' }
  if (q.enRoute) return { k: 'route', label: 'On the way', c: '#0A84FF' }
  return { k: 'todo', label: 'Booked', c: '#7C828D' }
}

function Today({ s, crew, todo, done, msgs }) {
  const next = todo[0]
  const doneToday = done.filter(q => s.now - (q.resolvedAt || 0) < D).length
  const total = todo.length + doneToday
  const pct = total ? doneToday / total : 0
  const dist = todo.reduce((a, q, i) => a + (i ? km(todo[i - 1], q) : 0), 0)
  const lastMsg = msgs[0]
  return (
    <>
      <Head title={`Morning, ${leadName(crew).split(' ')[0]}`} sub={`${crew.name} · Truck 214`} right={<span className="shift"><i />On shift</span>} />
      <div style={{ padding: '2px 16px 24px' }}>
        <div className="crewhero">
          <div className="ring" style={{ '--p': pct }}><svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="18" /><circle cx="22" cy="22" r="18" className="fg" /></svg><b>{doneToday}/{total}</b></div>
          <div style={{ flex: 1 }}>
            <b>{todo.length ? `${todo.length} stop${todo.length === 1 ? '' : 's'} left` : 'Route done'}</b>
            <span>{todo.length ? `${dist.toFixed(1)} km · about ${Math.round(todo.length * 1.3)} h of work` : 'Nice work. Residents are confirming.'}</span>
          </div>
        </div>

        {lastMsg && (
          <Link to="/crew/messages" className="dispatch">
            <span className="di"><Building2 size={15} /></span>
            <div style={{ flex: 1, minWidth: 0 }}><b>Dispatch · {lastMsg.actor === 'agent' ? 'PCC agent' : lastMsg.actor}</b><span>{lastMsg.text}</span></div>
            <time>{ago(lastMsg.at, s.now)}</time>
          </Link>
        )}

        {next && <NextCard s={s} q={next} crew={crew} />}

        {todo.length > 1 && <>
          <div className="lsec-h"><b>Then</b><Link to="/crew/map" className="tiny" style={{ fontWeight: 650, color: '#0A84FF' }}>See route</Link></div>
          {todo.slice(1).map((q, i) => <JobRow key={q.id} q={q} s={s} i={i + 1} prev={todo[i]} />)}
        </>}
        {!todo.length && (
          <div className="lcard" style={{ textAlign: 'center', padding: '28px 18px' }}>
            <CheckCircle2 size={30} color="#2E9B68" />
            <b style={{ display: 'block', marginTop: 8 }}>No jobs left today</b>
            <p className="tiny muted" style={{ marginTop: 6, lineHeight: 1.5 }}>New jobs appear here the moment Public Works books this crew.</p>
          </div>
        )}
      </div>
    </>
  )
}

function NextCard({ s, q, crew }) {
  const p = priorityOf(q, s), st = stateOf(q)
  const act = st.k === 'site' ? ['Continue the job', () => navigate(`/crew/job/${q.id}`)]
    : st.k === 'route' ? ["I'm on site", () => { crewCheckIn(q.id, actorOf(crew)); navigate(`/crew/job/${q.id}`) }]
    : ['Start route', () => crewEnRoute(q.id, 12, actorOf(crew))]
  return (
    <div className="nextjob">
      <div className="nj-top" onClick={() => navigate(`/crew/job/${q.id}`)}>
        <Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 76, aspectRatio: '1', borderRadius: 16, flex: 'none' }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="nj-k"><span className="jn">1</span>Up next<span className="spacer" /><span className="stp" style={{ color: st.c, background: st.c + '18' }}>{st.label}</span></div>
          <b>{CATEGORIES[q.category].label}</b>
          <div className="tiny muted" style={{ marginTop: 2 }}>{q.address} · {districtName(q.district)}</div>
          <div className="row tiny" style={{ gap: 10, marginTop: 6 }}><span style={{ color: LV[p.level], fontWeight: 750 }}>{LEVEL[p.level]}</span><span className="muted">{q.reports.length} report{q.reports.length === 1 ? "" : "s"}</span></div>
        </div>
      </div>
      <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} onClick={act[1]}>{st.k === 'todo' ? <Navigation size={16} /> : st.k === 'route' ? <MapPin size={16} /> : <Hammer size={16} />}{act[0]}</button>
    </div>
  )
}

function JobRow({ q, s, i, prev }) {
  const p = priorityOf(q, s), st = stateOf(q)
  return (
    <div className="jobrow rowin" style={{ animationDelay: `${i * 40}ms` }} onClick={() => navigate(`/crew/job/${q.id}`)}>
      <span className="jn">{i + 1}</span>
      <CatIcon c={q.category} size={34} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <b style={{ fontSize: 13.5 }}>{CATEGORIES[q.category].label}</b>
        <div className="tiny muted" style={{ marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{q.address}</div>
        <div className="row tiny" style={{ gap: 8, marginTop: 4 }}>
          <span style={{ color: LV[p.level], fontWeight: 750 }}>{LEVEL[p.level]}</span>
          {st.k !== 'todo' ? <span style={{ color: st.c, fontWeight: 700 }}>{st.label}</span> : <span className="muted">{prev ? `${km(prev, q).toFixed(1)} km` : ''}{q.scheduledFor && q.scheduledFor > s.now + D * 0.7 ? ` · ${day(q.scheduledFor)}` : ''}</span>}
        </div>
      </div>
      <ArrowRight size={16} color="#9AA0AA" />
    </div>
  )
}

const STEPS = [['Drive', Navigation], ['Check in', MapPin], ['Safety', ShieldCheck], ['Fix', Hammer], ['Close', Camera]]
const SAFETY = [['Cones and signs placed', Construction], ['Vest and gloves on', ShieldCheck], ['Traffic flagger if needed', Siren]]
const MATERIALS = { pothole: ['Hot asphalt 0.5 t', 'Cold patch', 'Tack coat'], sidewalk: ['Concrete grinder', 'Cold patch', 'Marking paint'], tree: ['Chainsaw', 'Chipper', 'Cones'], streetlight: ['LED head', 'Photocell', 'Bucket truck'], default: ['Standard kit', 'Cones', 'Marking paint'] }
const BLOCKS = [['Water leak under the road', Droplets], ['Needs a bigger crew', Users], ['Needs parts or equipment', PackageOpen], ['Blocked by parked cars', Car]]

function Job({ s, id, crew, todo }) {
  const q = s.requests.find(x => x.id === id)
  const [safe, setSafe] = useState([])
  const [shot, setShot] = useState(false)
  const [mats, setMats] = useState([])
  const [note, setNote] = useState(q ? FIXNOTE[q.category] || 'Repaired and inspected on site.' : '')
  const [blockOpen, setBlockOpen] = useState(false)
  if (!q) return <><Head title="Job" back="/crew" /><div className="lcard" style={{ margin: 16 }}>This job is no longer on your route.</div></>
  const p = priorityOf(q, s), st = stateOf(q)
  const reps = s.reports.filter(r => q.reports.includes(r.id)).sort((a, b) => b.at - a.at)
  const stepIx = st.k === 'todo' ? 0 : st.k === 'route' ? 1 : st.k === 'site' ? (safe.length < SAFETY.length ? 2 : shot ? 4 : 3) : st.k === 'done' ? 5 : 0
  const top = [...p.factors].sort((a, b) => b.contrib - a.contrib).slice(0, 2)
  const stop = todo.findIndex(x => x.id === q.id)
  return (
    <>
      <Head title={CATEGORIES[q.category].label} back="/crew" sub={`${q.id}${stop >= 0 ? ` · stop ${stop + 1} of ${todo.length}` : ''}`} right={<span className="stp" style={{ color: st.c, background: st.c + '18' }}>{st.label}</span>} />
      <div style={{ padding: '0 16px 28px' }}>
        <div className="jobmap"><MapView requests={[q]} selected={q.id} now={s.now} height={160} theme="light" initial="focus" compact legend={false} tags={false} /></div>
        <div style={{ marginTop: 12 }}>
          <b style={{ fontSize: 17, letterSpacing: '-.01em' }}>{q.address}</b>
          <div className="tiny muted" style={{ marginTop: 2 }}>{districtName(q.district)}{q.nearby ? ` · near ${q.nearby}` : ''}</div>
        </div>

        {st.k !== 'done' && (
          <div className="jsteps">
            {STEPS.map(([l, I], i) => <div key={l} className={i < stepIx ? 'done' : i === stepIx ? 'cur' : ''}><span>{i < stepIx ? <Check size={13} strokeWidth={3} /> : <I size={13} />}</span>{l}</div>)}
          </div>
        )}

        <div className="lcard ai">
          <div className="row tiny" style={{ gap: 6, fontWeight: 700 }}><AgentMark size="sm" />Why it's on your route</div>
          <div className="whychips">{top.map(f => <span key={f.note}>{f.note}</span>)}<span>{q.reports.length} reports · {q.upvotes} votes</span></div>
        </div>

        {q.blocked && st.k !== 'done' && (
          <div className="lcard warnc"><TriangleAlert size={16} /><div><b className="small">Flagged: {q.blocked}</b><div className="tiny" style={{ marginTop: 2 }}>Public Works is rebooking it. Residents were told.</div></div></div>
        )}

        {st.k === 'todo' && !q.blocked && (
          <div className="actcard">
            <div className="row" style={{ gap: 10 }}><span className="stepic"><Navigation size={16} /></span><div style={{ flex: 1 }}><b className="small">Start the route</b><div className="tiny muted">Residents get "a crew is on the way".</div></div></div>
            <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} onClick={() => crewEnRoute(q.id, 12, actorOf(crew))}><Navigation size={16} />Start route · 12 min</button>
            <button className="lbtn block" style={{ marginTop: 8 }} onClick={() => crewCheckIn(q.id, actorOf(crew))}><MapPin size={15} />I'm already here</button>
          </div>
        )}
        {st.k === 'route' && (
          <div className="actcard">
            <div className="row" style={{ gap: 10 }}><span className="stepic"><Truck size={16} /></span><div style={{ flex: 1 }}><b className="small">On the way</b><div className="tiny muted">Started {time(q.enRoute)} · residents were told</div></div></div>
            <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} onClick={() => crewCheckIn(q.id, actorOf(crew))}><MapPin size={16} />I'm on site</button>
          </div>
        )}
        {st.k === 'site' && (
          <div className="actcard">
            <div className="tiny" style={{ color: '#D9822B', fontWeight: 750, marginBottom: 10 }}><Timer size={12} style={{ verticalAlign: -2 }} /> On site since {time(q.timeline.filter(t => /checked in/.test(t.text)).slice(-1)[0]?.at || s.now)}</div>
            <div className="tiny muted" style={{ fontWeight: 700, marginBottom: 6 }}>Safety first</div>
            {SAFETY.map(([l, I]) => (
              <button key={l} className={`checkrow ${safe.includes(l) ? 'on' : ''}`} onClick={() => setSafe(v => v.includes(l) ? v.filter(x => x !== l) : [...v, l])}><span className="cb">{safe.includes(l) && <Check size={13} strokeWidth={3} />}</span><I size={15} />{l}</button>
            ))}
            <div className={`fixblock ${safe.length < SAFETY.length ? 'locked' : ''}`}>
              <div className="tiny muted" style={{ fontWeight: 700, margin: '14px 0 6px' }}>Before and after</div>
              <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <Photo c={q.category} label="Before · residents" style={{ aspectRatio: '1' }} />
                {shot ? <Photo src={afterOf(q)} c={q.category} label="After · you" style={{ aspectRatio: '1' }} /> : <button className="photodrop" style={{ aspectRatio: '1', minHeight: 0 }} onClick={() => setShot(true)}><Camera size={22} /><span>Take after photo</span></button>}
              </div>
              <div className="tiny muted" style={{ fontWeight: 700, margin: '14px 0 6px' }}>Used</div>
              <div className="chipsrow">{(MATERIALS[q.category] || MATERIALS.default).map(m => <button key={m} className={`fchip ${mats.includes(m) ? 'on' : ''}`} onClick={() => setMats(v => v.includes(m) ? v.filter(x => x !== m) : [...v, m])}>{m}</button>)}</div>
              <textarea className="linput" style={{ minHeight: 58, resize: 'none', marginTop: 10 }} value={note} onChange={e => setNote(e.target.value)} aria-label="What you did" />
              <button className="lbtn green block" style={{ marginTop: 12, height: 48 }} disabled={!shot || safe.length < SAFETY.length} onClick={() => crewClose(q.id, note + (mats.length ? ` Used: ${mats.join(', ')}.` : ''), actorOf(crew))}><Check size={16} />{shot ? 'Close job and tell residents' : 'Add the after photo to close'}</button>
            </div>
            <button className="linkbtn" style={{ marginTop: 10, color: '#E5484D' }} onClick={() => setBlockOpen(true)}><TriangleAlert size={13} />Can't finish this job</button>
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

        <div className="lsec-h" style={{ marginTop: 18 }}><b>What residents said</b><span className="tiny muted">{reps.length}</span></div>
        {reps.slice(0, 3).map((r, i) => (
          <div key={r.id} className="row" style={{ gap: 10, padding: '7px 0', alignItems: 'flex-start' }}>
            <div style={{ width: 40, flex: 'none' }}><Photo c={q.category} seed={i} style={{ aspectRatio: '1', borderRadius: 9 }} /></div>
            <div className="small" style={{ lineHeight: 1.45 }}>{r.text}<div className="tiny muted" style={{ marginTop: 2 }}>{r.residentName} · {r.channel} · {ago(r.at, s.now)}</div></div>
          </div>
        ))}
      </div>

      {blockOpen && (
        <div className="sheet-scrim" onClick={() => setBlockOpen(false)}>
          <div className="sheet" onClick={e => e.stopPropagation()}>
            <i className="grab" />
            <b style={{ fontSize: 16 }}>What's stopping the fix?</b>
            <p className="tiny muted" style={{ margin: '4px 0 12px' }}>Public Works gets this right away and rebooks. Residents get an honest new date.</p>
            {BLOCKS.map(([l, I]) => <button key={l} className="checkrow" onClick={() => { crewBlock(q.id, l, actorOf(crew)); setBlockOpen(false) }}><I size={16} />{l}<ArrowRight size={14} style={{ marginLeft: 'auto', opacity: .5 }} /></button>)}
          </div>
        </div>
      )}
    </>
  )
}

function CrewMap({ s, todo }) {
  const stops = Object.fromEntries(todo.map((q, i) => [q.id, i + 1]))
  return (
    <>
      <Head title="Today's route" sub={`${todo.length} stops · ${todo.reduce((a, q, i) => a + (i ? km(todo[i - 1], q) : 0), 0).toFixed(1)} km`} />
      <div style={{ padding: '0 12px 16px' }}>
        <div className="jobmap"><MapView requests={todo} path={todo} stops={stops} forcePins now={s.now} height={470} theme="light" compact legend={false} tags={false} onSelect={id => navigate(`/crew/job/${id}`)} /></div>
        <div className="routestrip">{todo.map((q, i) => <button key={q.id} onClick={() => navigate(`/crew/job/${q.id}`)}><span className="jn">{i + 1}</span>{q.address}</button>)}</div>
      </div>
    </>
  )
}

function Messages({ s, msgs }) {
  return (
    <>
      <Head title="Dispatch" sub="Public Works and the PCC agent" />
      <div style={{ padding: '0 16px 24px' }}>
        {msgs.map((m, i) => (
          <div key={m.id} className="msgrow rowin" style={{ animationDelay: `${i * 30}ms` }} onClick={() => m.reqId && navigate(`/crew/job/${m.reqId}`)}>
            <span className={`di ${m.actor === 'agent' ? 'ai' : ''}`}>{m.actor === 'agent' ? <AgentMark size="sm" /> : <Building2 size={14} />}</span>
            <div style={{ flex: 1, minWidth: 0 }}><div className="row" style={{ gap: 6 }}><b className="tiny">{m.actor === 'agent' ? 'PCC agent' : m.actor}</b><span className="spacer" /><time className="tiny muted">{ago(m.at, s.now)}</time></div><div className="small" style={{ marginTop: 3, lineHeight: 1.45 }}>{m.text}</div></div>
          </div>
        ))}
        {!msgs.length && <div className="lcard tiny muted" style={{ textAlign: 'center', padding: 24 }}>No messages yet.</div>}
      </div>
    </>
  )
}

function Done({ s, done }) {
  return (
    <>
      <Head title="Closed jobs" sub="Residents confirm each fix" />
      <div style={{ padding: '0 16px 24px' }}>
        {done.map((q, i) => (
          <div key={q.id} className="issuerow rowin" style={{ animationDelay: `${i * 35}ms` }} onClick={() => navigate(`/crew/job/${q.id}`)}>
            <div style={{ width: 54, flex: 'none' }}><Photo src={afterOf(q)} c={q.category} style={{ aspectRatio: '1', borderRadius: 11 }} /></div>
            <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13 }}>{CATEGORIES[q.category].label}</b><div className="tiny muted">{q.address} · {ago(q.resolvedAt, s.now)}</div></div>
            <span className="stp" style={{ color: '#2E9B68', background: '#2E9B6818' }}>{q.status === 'closed' ? 'Confirmed' : 'Waiting'}</span>
          </div>
        ))}
        {!done.length && <div className="lcard tiny muted" style={{ textAlign: 'center', padding: 24 }}>Nothing closed yet today.</div>}
      </div>
    </>
  )
}

// Right side panel: the same job, as the other two apps see it right now
function LiveLink({ s, q }) {
  if (!q) return null
  const msg = (s.inbox || []).find(m => m.reqId === q.id)
  const lastLog = s.audit.find(a => a.reqId === q.id && a.kind !== 'notify')
  return (
    <div className="card">
      <div className="cardhead"><Radio size={15} /><h3>Synced live</h3><span className="right tiny muted">{q.id}</span></div>
      <Link to={`/dept/request/${q.id}`} className="notif">
        <div className="row tiny muted" style={{ gap: 6, marginBottom: 4 }}><Building2 size={13} />Staff console · Public Works</div>
        <div className="small" style={{ color: 'var(--tx2)', lineHeight: 1.5 }}>{lastLog ? lastLog.text : 'Waiting for the first action'}</div>
      </Link>
      <Link to={`/resident/issue/${q.id}`} className="notif">
        <div className="row tiny muted" style={{ gap: 6, marginBottom: 4 }}><Smartphone size={13} />Resident app · Priya's phone</div>
        <div className="small" style={{ color: 'var(--tx2)', lineHeight: 1.5 }}>{msg ? msg.text : 'No message sent yet'}</div>
      </Link>
    </div>
  )
}
