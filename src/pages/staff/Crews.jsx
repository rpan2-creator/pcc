import { useState } from 'react'
import { HardHat, Truck, Snowflake, MessageSquare, Route as RouteIcon, AlertTriangle, CloudSnow, ArrowRight, Send, Wrench, Sparkles } from 'lucide-react'
import { useStore, isOpen, previewPlan, triggerStorm, sendDispatch } from '../../store.js'
import { CATEGORIES, DEPARTMENTS, districtName } from '../../data/city.js'
import { useSession, inScope, openDrawer, useMe, scopeOf } from '../../session.js'
import { Photo, CatIcon, AgentMark, Modal, ModalHead, stateKey, SAY } from '../../components/ui.jsx'
import { Act } from '../../components/Shell.jsx'
import MapView from '../../components/MapView.jsx'
import { EXTRA } from '../../data/photos.js'
import { time } from '../../format.js'
import Head from './Head.jsx'

const D = 864e5, H = 36e5
export const crewTabs = s => [['/ops/crews', 'Today\'s dispatch', HardHat, s.requests.filter(q => q.flags.includes('blocked') && isOpen(q)).length], ['/ops/crews/fleet', 'Fleet & equipment', Truck], ['/ops/crews/snow', 'Snow', Snowflake, s.proposals.filter(p => p.status === 'pending').length]]

export default function Crews({ sub }) {
  const s = useStore()
  if (sub === 'fleet') return <Fleet s={s} />
  if (sub === 'snow') return <Snow s={s} />
  return <Dispatch s={s} />
}

// stops in driving order: on-site first, then nearest neighbour
function routeOf(jobs) {
  const first = jobs.filter(q => q.status === 'in_progress')
  const pool = jobs.filter(q => q.status !== 'in_progress').sort((a, b) => (a.scheduledFor || 0) - (b.scheduledFor || 0))
  const out = [...first]
  // with nobody on site yet, start at the most urgent stop (most reports and votes), then drive to the nearest
  if (!out.length && pool.length) { pool.sort((a, b) => (b.reports.length * 3 + b.upvotes) - (a.reports.length * 3 + a.upvotes)); out.push(pool.shift()) }
  let cur = out[out.length - 1]
  while (pool.length) { pool.sort((a, b) => Math.hypot(a.x - cur.x, a.y - cur.y) - Math.hypot(b.x - cur.x, b.y - cur.y)); cur = pool.shift(); out.push(cur) }
  return out
}
function crewState(c, s) {
  const jobs = s.requests.filter(q => q.crew === c.id && ['scheduled', 'in_progress'].includes(q.status))
  const route = routeOf(jobs)
  const done = s.requests.filter(q => q.crew === c.id && ['resolved', 'closed'].includes(q.status) && q.resolvedAt && s.now - q.resolvedAt < D).length
  const on = jobs.find(q => q.status === 'in_progress'), going = jobs.find(q => q.enRoute)
  const blocked = jobs.filter(q => q.flags.includes('blocked'))
  const status = on ? ['site', 'On site'] : going ? ['route', 'En route'] : route.length ? ['ready', `${route.length} booked`] : ['idle', 'Idle']
  return { route, done, total: done + route.length, status, next: route.find(q => !q.flags.includes('blocked')), blocked }
}

function Dispatch({ s }) {
  const sess = useSession()
  const m = useMe()
  const crews = s.crews.filter(c => scopeOf(sess) === 'all' || m.dept === 'ops' || m.dept === 'council' || c.dept === m.dept)
  const states = Object.fromEntries(crews.map(c => [c.id, crewState(c, s)]))
  const [sel, setSel] = useState(() => crews.find(c => c.id === 'C-PW2')?.id || crews[0]?.id)
  const [msg, setMsg] = useState(null)
  const st = states[sel]
  const booked = s.requests.filter(q => ['scheduled', 'in_progress'].includes(q.status) && q.crew && crews.some(c => c.id === q.crew))
  const stops = st ? Object.fromEntries(st.route.map((q, i) => [q.id, i + 1])) : {}
  const blockedN = crews.reduce((a, c) => a + states[c.id].blocked.length, 0)
  return (
    <div className="page wide">
      <Head title="Crews" sub={`${crews.length} crews · ${booked.length} jobs booked${blockedN ? ` · ${blockedN} blocked` : ''}`} tabs={crewTabs(s)} />
      <div className="grid dispgrid">
        <div className="card" style={{ overflow: 'hidden' }}>
          <div className="cardhead"><RouteIcon size={15} /><h3>{st ? `${s.crews.find(c => c.id === sel).name}: today's route` : 'Today\'s routes'}</h3><span className="sub">numbered in driving order · pick a crew to see its route</span></div>
          <div style={{ padding: 8 }}>
            <MapView requests={st && st.route.length ? st.route : booked} path={st?.route} stops={stops} forcePins={!!st?.route.length} now={s.now} height={470} legend={false} onSelect={id => openDrawer(id)} />
          </div>
        </div>
        <div className="crewcards">
          {crews.map(c => {
            const x = states[c.id]
            const pct = x.total ? x.done / x.total : 0
            return (
              <div key={c.id} className={`crewcard ${sel === c.id ? 'on' : ''}`} onClick={() => setSel(c.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setSel(c.id)}>
                <div className="cc-ring" style={{ '--p': pct }}><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" className="fg" style={{ strokeDasharray: `${pct * 94.2} 94.2` }} /></svg><b>{x.done}/{x.total}</b></div>
                <div className="cc-t">
                  <div className="row" style={{ gap: 8 }}><b>{c.name}</b><span className={`cst ${x.status[0]}`}><i />{x.status[1]}</span></div>
                  <div className="tiny muted">{c.lead} · {DEPARTMENTS[c.dept].short}</div>
                  <div className="cc-next">{x.next ? <><CatIcon c={x.next.category} size={20} /><span className="ell">Next: {x.next.address}</span></> : <span className="muted">No jobs left today</span>}</div>
                  {x.blocked.map(q => <button key={q.id} className="cc-block" onClick={e => { e.stopPropagation(); openDrawer(q.id, { action: true }) }}><AlertTriangle size={12} />Blocked: {q.address}<ArrowRight size={12} /></button>)}
                </div>
                <div onClick={e => e.stopPropagation()}><Act need="message" className="btn sm ghost" onClick={() => setMsg(c)}><MessageSquare size={13} />Message</Act></div>
              </div>
            )
          })}
        </div>
      </div>
      {msg && <MessageCrew c={msg} onClose={() => setMsg(null)} />}
    </div>
  )
}

function MessageCrew({ c, onClose }) {
  const m = useMe()
  const [t, setT] = useState('')
  const quick = ['Bring cold patch, the hot mix plant opens late', 'Call me when you are on site', 'Skip the next stop for now, I will rebook it']
  return (
    <Modal onClose={onClose}>
      <ModalHead icon={<span className="ni"><MessageSquare size={17} /></span>} title={`Message ${c.name}`} sub={`${c.lead} sees it in the crew app's Dispatch tab.`} onClose={onClose} />
      <div className="mb col" style={{ gap: 10 }}>
        <div className="chips">{quick.map(x => <button key={x} className="chip" onClick={() => setT(x)}>{x}</button>)}</div>
        <textarea className="textarea" autoFocus value={t} onChange={e => setT(e.target.value)} placeholder="Write a short message" style={{ minHeight: 90 }} />
      </div>
      <div className="mf"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!t.trim()} onClick={() => { sendDispatch(c.id, t.trim(), m.name); onClose() }}><Send size={14} />Send</button></div>
    </Modal>
  )
}

const VEHICLE = { publicworks: 'Asphalt patch truck', transport: 'Bucket truck', water: 'Vactor truck', sanitation: 'Packer truck', parks: 'Chipper truck', code: 'Inspector car' }
function Fleet({ s }) {
  const sess = useSession(); const m = useMe()
  const crews = s.crews.filter(c => scopeOf(sess) === 'all' || ['ops', 'council'].includes(m.dept) || c.dept === m.dept)
  const working = s.plows.filter(p => p.status !== 'broken').length
  return (
    <div className="page wide">
      <Head title="Crews" sub={`${crews.filter(c => c.status === 'available').length} of ${crews.length} crews free now · ${working} of ${s.plows.length} plows working`} tabs={crewTabs(s)} />
      <div className="fleetgrid">
        {crews.map((c, i) => {
          const job = s.requests.find(q => q.crew === c.id && q.status === 'in_progress') || s.requests.find(q => q.crew === c.id && q.status === 'scheduled')
          return (
            <div key={c.id} className="card lift fcard">
              <Photo src={i % 2 ? EXTRA.paving.src : EXTRA.crew.src} style={{ borderRadius: 0, aspectRatio: '16/7' }} />
              <div style={{ padding: 14 }}>
                <div className="row" style={{ gap: 8 }}><b>{c.name}</b><span className="spacer" /><span className={`pill ${c.status === 'available' ? 'ok' : 'warn'}`}><span className="dot" />{c.status === 'available' ? 'Free' : 'On a job'}</span></div>
                <div className="tiny muted" style={{ marginTop: 3 }}>{c.lead} · {DEPARTMENTS[c.dept].short}</div>
                <div className="row tiny dim" style={{ gap: 6, marginTop: 10 }}><Truck size={13} />{VEHICLE[c.dept]}</div>
                <div className="small" style={{ marginTop: 8, minHeight: 20 }}>{job ? <button className="link" onClick={() => openDrawer(job.id)}>{CATEGORIES[job.category].label} · {job.address}</button> : <span className="muted">Ready for the next job</span>}</div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <div className="cardhead"><Snowflake size={15} /><h3>Snowplows</h3><span className="sub">{working} of {s.plows.length} working</span></div>
        <div className="fleet">{s.plows.map(p => <div key={p.id} className={p.status === 'broken' ? 'down' : ''}><Truck size={16} /><b>{p.id}</b><span>{p.driver}</span><i>{p.status === 'broken' ? 'Hydraulic fault' : 'Ready'}</i></div>)}</div>
      </div>
    </div>
  )
}

function Snow({ s }) {
  const m = useMe()
  const pending = s.proposals.find(p => p.status === 'pending' && p.kind === 'replan')
  const working = s.plows.filter(p => p.status !== 'broken').length
  if (!s.storm) {
    const prev = previewPlan(s)
    const routes = [...prev.routes].sort((a, b) => a.order - b.order)
    return (
      <div className="page wide">
        <Head title="Crews" sub={`Snow: ready. ${s.plows.length} plows and a plow order for ${routes.length} streets.`} tabs={crewTabs(s)}
          actions={<Act need="snow" className="btn primary" onClick={() => triggerStorm()}><CloudSnow size={15} />Declare snow emergency</Act>} />
        <div className="wx card">
          <span className="wxi"><CloudSnow size={26} /></span>
          <div style={{ flex: 1 }}>
            <div className="row" style={{ gap: 8 }}><AgentMark size="sm" /><b>Snow expected tomorrow night · 3–5 in</b><span className="pill warn">Demo forecast</span></div>
            <p className="small dim" style={{ marginTop: 6 }}>When an admin declares an emergency, the AI merges reports by street, starts this plan and posts a time for every street on the resident map.</p>
          </div>
        </div>
        <div className="grid two-col" style={{ '--a': '1.4fr', marginTop: 14 }}>
          <div className="card" style={{ overflow: 'hidden' }}>
            <div className="cardhead"><h3>Planned plow order</h3><span className="sub">green first, red last</span></div>
            <div style={{ padding: 8 }}><MapView requests={[]} snow={{ ...prev, routes: prev.routes.map(r => ({ ...r, end: r.end - 6 * H })) }} now={s.now} height={520} tags={false} /></div>
          </div>
          <div className="grid">
            <div className="card">
              <div className="cardhead"><Truck size={15} /><h3>Fleet</h3><span className="right pill ok">{working} of {s.plows.length} ready</span></div>
              <div className="fleet">{s.plows.map(p => <div key={p.id} className={p.status === 'broken' ? 'down' : ''}><Truck size={16} /><b>{p.id}</b><span>{p.driver}</span><i>{p.status === 'broken' ? 'In the shop' : 'Ready'}</i></div>)}</div>
            </div>
            <PlowOrder routes={routes} s={s} limit={8} />
          </div>
        </div>
      </div>
    )
  }
  const plan = s.storm.plan
  const snowReqs = s.requests.filter(q => q.category === 'snow' && q.status !== 'merged')
  const routes = [...plan.routes].sort((a, b) => a.order - b.order)
  return (
    <div className="page wide">
      <Head title="Crews" sub={`Snow emergency since ${time(s.storm.declaredAt)}. ${snowReqs.reduce((a, q) => a + q.reports.length, 0)} reports merged into ${snowReqs.length} streets. ${plan.plows} plows working the plan.`} tabs={crewTabs(s)} />
      {pending && (
        <div className="callout warn banner">
          <AlertTriangle size={17} style={{ flex: 'none' }} />
          <span style={{ flex: 1 }}><b>{8 - working} plows are down.</b> The AI proposed a new route plan for {working} plows. Drivers keep the current order until an admin approves.</span>
          <button className="btn sm primary" onClick={() => openDrawer(pending.id, { action: true })}>Review plan<ArrowRight size={13} /></button>
        </div>
      )}
      <div className="grid two-col" style={{ '--a': '1.3fr' }}>
        <div className="card" style={{ overflow: 'hidden' }}>
          <div className="cardhead"><h3>Streets by plow time</h3><span className="sub">green = within 2 hours</span></div>
          <div style={{ padding: 8 }}><MapView requests={snowReqs} snow={plan} now={s.now} height={560} tags={false} onSelect={id => openDrawer(id)} /></div>
        </div>
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card">
            <div className="cardhead"><Truck size={15} /><h3>Plows</h3><span className={`right pill ${working < 8 ? 'bad' : 'ok'}`}>{working} of {s.plows.length} working</span></div>
            <div className="fleet">{s.plows.map(p => { const r = plan.routes.filter(x => x.plow === p.id && x.end > s.now).sort((a, b) => a.start - b.start)[0]; return <div key={p.id} className={p.status === 'broken' ? 'down' : ''}><Truck size={16} /><b>{p.id}</b><span>{p.status === 'broken' ? p.driver : r ? r.name : 'Done'}</span><i>{p.status === 'broken' ? 'Hydraulic fault' : r ? `until ${time(r.end)}` : 'Route finished'}</i></div> })}</div>
          </div>
          <PlowOrder routes={routes} s={s} live />
        </div>
      </div>
    </div>
  )
}

function PlowOrder({ routes, s, limit, live }) {
  return (
    <div className="card">
      <div className="cardhead"><AgentMark size="sm" /><h3>Order the AI chose</h3><span className="sub">emergency routes, then main roads, then side streets with the most reports</span></div>
      <table className="table">
        <thead><tr><th>#</th><th>Street</th><th>Type</th><th>Plow</th>{live && <th>Done by</th>}</tr></thead>
        <tbody>{routes.slice(0, limit || 99).map((r, i) => (
          <tr key={r.street} className="rowin" style={{ animationDelay: `${i * 22}ms`, opacity: live && r.end <= s.now ? .5 : 1 }}>
            <td className="mono small" style={{ fontWeight: 700 }}>{r.order}</td>
            <td className="small"><b style={{ fontWeight: 600 }}>{r.name}</b>{r.critical && <div className="tiny" style={{ color: 'var(--red)' }}>Hospital corridor</div>}{r.reports > 0 && <div className="tiny muted">{r.reports} reports</div>}</td>
            <td><span className={`pill ${r.kind === 'emergency' ? 'bad' : r.kind === 'arterial' ? 'warn' : ''}`}>{r.kind === 'emergency' ? 'Emergency' : r.kind === 'arterial' ? 'Main road' : 'Residential'}</span></td>
            <td className="mono tiny dim">{r.plow}</td>
            {live && <td className="small">{r.end <= s.now ? 'Done' : time(r.end)}{r.end > s.now && <div className="tiny muted">in {Math.max(0, (r.end - s.now) / H).toFixed(1)} h</div>}</td>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}
