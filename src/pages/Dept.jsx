import { useState } from 'react'
import { KanbanSquare, Map as MapIcon, HardHat, Users, Snowflake, ThumbsUp, Info, CalendarCheck, UserCheck, Truck, AlertTriangle, ArrowRight, CloudSnow, Sparkles, Wrench, CheckCircle2, Clock, Camera, MapPin } from 'lucide-react'
import Shell from '../components/Shell.jsx'
import MapView from '../components/MapView.jsx'
import { LiveMap } from './Ops.jsx'
import { useStore, deptQueue, etaOf, accept, triggerStorm, breakPlows, repairPlows, crewFix, previewPlan } from '../store.js'
import { CATEGORIES, DEPARTMENTS, districtName } from '../data/city.js'
import { Priority, WhyModal, AgentMark, Photo, CatIcon, Status, Num } from '../components/ui.jsx'
import { EXTRA } from '../data/photos.js'
import { navigate, Link } from '../router.jsx'
import { ago, time } from '../format.js'
import RequestDetail from './RequestDetail.jsx'

export const DEPT = 'publicworks'
const D = 864e5

export default function Dept({ sub, id }) {
  const s = useStore()
  const newN = s.requests.filter(q => q.dept === DEPT && q.status === 'new').length
  const groups = [
    { label: 'Public Works', items: [
      { to: '/dept', label: 'Work queue', icon: KanbanSquare, exact: true, count: newN },
      { to: '/dept/map', label: 'Live map', icon: MapIcon },
      { to: '/dept/crews', label: 'Crews & fleet', icon: Users },
      { to: '/dept/winter', label: 'Winter operations', icon: Snowflake, count: s.proposals.some(p => p.status === 'pending') ? 1 : 0 },
    ] },
  ]
  let page
  if (sub === 'request') page = <RequestDetail id={id} role="dept" />
  else if (sub === 'map') page = <LiveMap s={s} base="/dept/request/" dept={DEPT} />
  else if (sub === 'crews') page = <Crews s={s} />
  else if (sub === 'winter') page = <Winter s={s} />
  else page = <Queue s={s} />
  return <Shell role="dept" groups={groups}>{page}</Shell>
}

const COLS = [
  ['new', 'From the AI', 'Sorted, merged, ranked. Accept or reroute.'],
  ['accepted', 'Accepted', 'Book a crew and a date.'],
  ['scheduled', 'Scheduled', 'Crew and date set. Residents told.'],
  ['in_progress', 'Crew working', 'On site. Close out with a photo.'],
]

function Queue({ s }) {
  const all = deptQueue(s, DEPT)
  const [why, setWhy] = useState(null)
  // snow streets are run from Winter operations, not card by card
  const list = all.filter(x => x.q.category !== 'snow')
  const snowN = all.length - list.length
  const crews = s.crews.filter(c => c.dept === DEPT)
  const free = crews.filter(c => c.status === 'available')
  const fixed = s.requests.filter(r => r.dept === DEPT && ['resolved', 'closed'].includes(r.status) && (r.resolvedAt || r.closedAt) && s.now - (r.resolvedAt || r.closedAt) < 7 * D)
  const overdue = all.filter(({ q }) => s.now - q.createdAt > CATEGORIES[q.category].target * D).length
  return (
    <div className="page" style={{ maxWidth: 1480 }}>
      <div className="pagehead">
        <div><h1>Public Works work queue</h1><p>Potholes, sidewalks and street repairs, already merged and ranked by the agent.</p></div>
        <div className="actions">
          <Link to="/crew" className="btn"><HardHat size={15} />Crew app</Link>
        </div>
      </div>
      {snowN > 0 && <Link to="/dept/winter" className="callout warn" style={{ marginBottom: 14, alignItems: 'center' }}><Snowflake size={17} style={{ flex: 'none' }} /><span style={{ flex: 1 }}><b>Snow emergency.</b> {snowN} streets are handled in the plow plan, not here.</span><span className="btn sm">Winter operations<ArrowRight size={13} /></span></Link>}
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <div className="card kpi spot"><div className="l"><Sparkles size={14} />New from the AI</div><div className="v"><Num value={all.filter(x => x.q.status === 'new').length} /></div><div className="d">{s.stats.merged} duplicate reports already merged</div></div>
        <div className="card kpi spot"><div className="l"><Users size={14} />Crews free now</div><div className="v"><Num value={free.length} /><span style={{ fontSize: 16, color: 'var(--tx3)' }}> / {crews.length}</span></div><div className="d">{free.map(c => c.name.replace('Public Works ', '')).join(', ') || 'All crews busy'}</div></div>
        <div className="card kpi spot"><div className="l"><Clock size={14} />Past target</div><div className="v"><Num value={overdue} /></div><div className={`d ${overdue ? 'bad' : 'good'}`}>{overdue ? 'The AI reminds you before escalating' : 'Everything on time'}</div></div>
        <div className="card kpi spot agentk"><div className="l"><CheckCircle2 size={14} />Fixed this week</div><div className="v"><Num value={fixed.length} /></div><div className="d">residents got the after photo</div></div>
      </div>
      <div className="kanban">
        {COLS.map(([st, label, help]) => {
          const items = list.filter(x => x.q.status === st)
          return (
            <div key={st} className="kcol">
              <div className="kcol-h">
                <div className="row" style={{ gap: 7 }}>{st === 'new' && <AgentMark size="sm" />}<b>{label}</b><span className="n">{items.length}</span></div>
                <small>{help}</small>
              </div>
              {items.slice(0, 8).map(({ q, p }, i) => <QCard key={q.id} q={q} p={p} s={s} i={i} onWhy={() => setWhy({ q, p })} />)}
              {items.length > 8 && <div className="tiny muted" style={{ padding: 8, textAlign: 'center' }}>+{items.length - 8} more, lower priority</div>}
              {!items.length && <div className="tiny muted" style={{ padding: '24px 8px', textAlign: 'center' }}>Nothing here</div>}
            </div>
          )
        })}
      </div>
      {why && <WhyModal q={why.q} p={why.p} onClose={() => setWhy(null)} />}
    </div>
  )
}

function QCard({ q, p, s, i, onWhy }) {
  const eta = etaOf(q, s)
  const crew = s.crews.find(c => c.id === q.crew)
  const late = s.now - q.createdAt > CATEGORIES[q.category].target * D
  return (
    <div className="kcard" style={{ animationDelay: `${i * 40}ms` }} onClick={() => navigate(`/dept/request/${q.id}`)}>
      <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
        <div style={{ width: 46, flex: 'none' }}><Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ aspectRatio: '1', borderRadius: 9 }} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row" style={{ gap: 6 }}><CatIcon c={q.category} size={18} /><b className="small" style={{ fontWeight: 650 }}>{CATEGORIES[q.category].label}</b></div>
          <div className="tiny muted" style={{ marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{q.address} · {districtName(q.district)}</div>
        </div>
      </div>
      <div className="row" style={{ gap: 6, marginTop: 9, flexWrap: 'wrap' }}>
        <Priority p={p} />
        <span className="chip" style={{ height: 22 }}><ThumbsUp size={11} />{q.upvotes}</span>
        {q.reports.length > 1 && <span className="chip" style={{ height: 22 }}>{q.reports.length} reports</span>}
        {late && <span className="pill bad" style={{ height: 22 }}>Late</span>}
        {q.flags.includes('reopened') && <span className="pill warn" style={{ height: 22 }}>Reopened</span>}
      </div>
      {q.nearby && <div className="tiny" style={{ marginTop: 8, color: 'var(--amber)' }}><MapPin size={11} style={{ verticalAlign: -1 }} /> Near {q.nearby}</div>}
      <div className="row" style={{ marginTop: 10, paddingTop: 9, borderTop: '1px solid var(--line)', gap: 6 }} onClick={e => e.stopPropagation()}>
        <span className="tiny muted" style={{ flex: 1, whiteSpace: 'nowrap' }} title={eta.text}><Clock size={11} style={{ verticalAlign: -1 }} /> {eta.short}</span>
        {q.status === 'new' && <button className="btn sm primary" onClick={() => accept(q.id)}><UserCheck size={13} />Accept</button>}
        {q.status === 'accepted' && <button className="btn sm" onClick={() => navigate(`/dept/request/${q.id}`)}><CalendarCheck size={13} />Schedule</button>}
        {['scheduled', 'in_progress'].includes(q.status) && crew && <span className="tiny dim row" style={{ gap: 4 }}><HardHat size={12} />{crew.name.replace('Public Works ', '')}</span>}
      </div>
    </div>
  )
}

function Crews({ s }) {
  const crews = s.crews.filter(c => c.dept === DEPT)
  return (
    <div className="page" style={{ maxWidth: 1300 }}>
      <div className="pagehead"><div><h1>Crews & fleet</h1><p>Live from the fleet tracker.</p></div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', marginBottom: 14 }}>
        {crews.map((c, i) => {
          const job = s.requests.find(q => q.id === c.on)
          return (
            <div key={c.id} className="card spot lift" style={{ overflow: 'hidden' }}>
              <Photo src={i % 2 ? EXTRA.paving.src : EXTRA.crew.src} style={{ borderRadius: 0, aspectRatio: '16/8' }} />
              <div style={{ padding: 14 }}>
                <div className="row"><b>{c.name}</b><span className="spacer" /><span className={`pill ${c.status === 'available' ? 'ok' : 'warn'}`}><span className="dot" />{c.status === 'available' ? 'Free' : 'On a job'}</span></div>
                <div className="tiny muted" style={{ marginTop: 3 }}>Lead: {c.lead}</div>
                <div className="small" style={{ marginTop: 10, minHeight: 36 }}>{job ? <Link to={`/dept/request/${job.id}`} className="link">{CATEGORIES[job.category].label} · {job.address}</Link> : <span className="muted">Ready for the next job in the queue</span>}</div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="card">
        <div className="cardhead"><Truck size={15} /><h3>Snowplows</h3><span className="sub">{s.plows.filter(p => p.status !== 'broken').length} of {s.plows.length} working</span>
          <span className="right">{s.plows.some(p => p.status === 'broken') ? <button className="btn sm" onClick={repairPlows}><Wrench size={13} />Mark all repaired</button> : s.storm && <button className="btn sm" onClick={() => breakPlows(2)}><AlertTriangle size={13} />Simulate 2 breakdowns</button>}</span>
        </div>
        <table className="table">
          <thead><tr><th>Plow</th><th>Driver</th><th>Status</th><th>Routes in the current plan</th></tr></thead>
          <tbody>{s.plows.map(p => {
            const routes = s.storm?.plan.routes.filter(r => r.plow === p.id) || []
            return (
              <tr key={p.id}><td className="mono small" style={{ fontWeight: 700 }}>{p.id}</td><td className="small">{p.driver}</td>
                <td><span className={`pill ${p.status === 'broken' ? 'bad' : 'ok'}`}><span className="dot" />{p.status === 'broken' ? 'Hydraulic fault' : 'Working'}</span></td>
                <td className="small dim">{routes.length ? routes.map(r => r.name).join(' → ') : <span className="muted">{s.storm ? 'Not assigned' : 'No snow emergency'}</span>}</td></tr>
            )
          })}</tbody>
        </table>
      </div>
    </div>
  )
}

function Winter({ s }) {
  if (!s.storm) {
    const prev = previewPlan(s)
    const routes = [...prev.routes].sort((a, b) => a.order - b.order)
    return (
      <div className="page wide">
        <div className="pagehead">
          <div><h1>Winter operations</h1><p>Ready. {s.plows.length} plows, {routes.length} streets with a plow order already planned.</p></div>
          <div className="actions"><button className="btn primary" onClick={triggerStorm}><CloudSnow size={15} />Declare snow emergency</button></div>
        </div>
        <div className="wx card hl">
          <span className="wxi"><CloudSnow size={26} /></span>
          <div style={{ flex: 1 }}>
            <div className="row" style={{ gap: 8 }}><AgentMark size="sm" /><b>Snow expected tomorrow night · 3–5 in</b><span className="pill warn">Demo forecast</span></div>
            <p className="small dim" style={{ marginTop: 6 }}>When you declare an emergency, the agent merges reports by street, starts the plan below and posts a time for every street on the resident map.</p>
          </div>
          <button className="btn" onClick={triggerStorm}>Run the demo storm<ArrowRight size={14} /></button>
        </div>
        <div className="grid two-col" style={{ '--a': '1.4fr', marginTop: 14 }}>
          <div className="card" style={{ overflow: 'hidden' }}>
            <div className="cardhead"><h3>Planned plow order</h3><span className="sub">green first, red last</span></div>
            <div style={{ padding: 8 }}><MapView requests={[]} snow={{ ...prev, routes: prev.routes.map(r => ({ ...r, end: r.end - 6 * 36e5 })) }} now={s.now} height={520} tags={false} /></div>
          </div>
          <div className="grid">
            <div className="card">
              <div className="cardhead"><Truck size={15} /><h3>Fleet</h3><span className="right pill ok">{s.plows.filter(p => p.status !== 'broken').length} of {s.plows.length} ready</span></div>
              <div className="fleet">{s.plows.map(p => <div key={p.id} className={p.status === 'broken' ? 'down' : ''}><Truck size={16} /><b>{p.id}</b><span>{p.driver}</span><i>{p.status === 'broken' ? 'In the shop' : 'Ready'}</i></div>)}</div>
            </div>
            <div className="card">
              <div className="cardhead"><AgentMark size="sm" /><h3>Order the agent will use</h3></div>
              {routes.slice(0, 7).map((r, i) => (
                <div key={r.street} className="urow">
                  <span className="jn" style={{ background: 'var(--tx)', color: 'var(--bg)' }}>{r.order}</span>
                  <div style={{ flex: 1, minWidth: 0 }}><b>{r.name}</b><span>{r.kind === 'emergency' ? 'Emergency route' : r.kind === 'arterial' ? 'Main road' : 'Residential'}{r.critical ? ' · hospital corridor' : ''}</span></div>
                  <span className="tiny muted">{r.plow}</span>
                </div>
              ))}
              <div className="tiny muted" style={{ padding: '10px 14px' }}>Emergency routes and the hospital corridor first, then main roads, then side streets with the most reports. Fairness breaks ties.</div>
            </div>
          </div>
        </div>
      </div>
    )
  }
  const plan = s.storm.plan
  const pending = s.proposals.find(p => p.status === 'pending' && p.kind === 'replan')
  const working = s.plows.filter(p => p.status !== 'broken').length
  const snowReqs = s.requests.filter(q => q.category === 'snow' && q.status !== 'merged')
  const routes = [...plan.routes].sort((a, b) => a.order - b.order)
  const H = 3600e3
  return (
    <div className="page" style={{ maxWidth: 1480 }}>
      <div className="pagehead">
        <div><h1>Plow plan for {plan.plows} plows</h1><p>{snowReqs.reduce((a, q) => a + q.reports.length, 0)} reports merged into {snowReqs.length} streets.</p></div>
        <div className="actions">{!pending && working === 8 && <button className="btn" onClick={() => breakPlows(2)}><AlertTriangle size={15} />Simulate 2 plow breakdowns</button>}</div>
      </div>
      {pending && (
        <Link to="/ops/decisions" className="callout warn" style={{ marginBottom: 14, alignItems: 'center' }}>
          <AlertTriangle size={17} style={{ flex: 'none' }} /><span style={{ flex: 1 }}><b>{8 - working} plows are down.</b> The AI proposed a new plan for {working} plows. Drivers keep the current order until Dana Reyes approves it.</span><span className="btn sm">See the proposal <ArrowRight size={13} /></span>
        </Link>
      )}
      <div className="grid two-col" style={{ '--a': '1.3fr' }}>
        <div className="card" style={{ overflow: 'hidden' }}>
          <div className="cardhead"><h3>Route map</h3><span className="sub">brighter = sooner</span></div>
          <div style={{ padding: 8 }}><MapView requests={snowReqs} snow={plan} now={s.now} height={560} tags={false} onSelect={id => navigate(`/dept/request/${id}`)} /></div>
        </div>
        <div className="card">
          <div className="cardhead"><AgentMark size="sm" /><h3>Order the AI chose</h3></div>
          <table className="table">
            <thead><tr><th>#</th><th>Street</th><th>Type</th><th>Plow</th><th>Done by</th></tr></thead>
            <tbody>{routes.map((r, i) => (
              <tr key={r.street} className="rowin" style={{ animationDelay: `${i * 25}ms` }}>
                <td className="mono small" style={{ fontWeight: 700 }}>{r.order}</td>
                <td className="small"><b style={{ fontWeight: 600 }}>{r.name}</b>{r.critical && <div className="tiny" style={{ color: 'var(--red)' }}>Hospital corridor</div>}{r.reports > 0 && <div className="tiny muted">{r.reports} reports</div>}</td>
                <td><span className={`pill ${r.kind === 'emergency' ? 'bad' : r.kind === 'arterial' ? 'warn' : ''}`}>{r.kind === 'emergency' ? 'Emergency' : r.kind === 'arterial' ? 'Main road' : 'Residential'}</span></td>
                <td className="mono tiny dim">{r.plow}</td>
                <td className="small">{time(r.end)}<div className="tiny muted">in {Math.max(0, (r.end - s.now) / H).toFixed(1)} h</div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
