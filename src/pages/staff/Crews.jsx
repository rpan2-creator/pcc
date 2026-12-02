import { useMemo, useState } from 'react'
import { HardHat, Truck, Snowflake, MessageSquare, Route as RouteIcon, AlertTriangle, CloudSnow, ArrowRight, Send, Wrench, Sparkles, Clock3, Scale, CloudRain, Fuel, CheckCircle2 } from 'lucide-react'
import { useStore, isOpen, previewPlan, triggerStorm, sendDispatch, moveJob, runCommand, dispatchNote } from '../../store.js'
import { dayPlan, crewPos, crewStatus, SHIFT, fmtClock, fmtHour } from '../../crews.js'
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

function Dispatch({ s }) {
  const sess = useSession()
  const m = useMe()
  const crews = s.crews.filter(c => scopeOf(sess) === 'all' || m.dept === 'ops' || m.dept === 'council' || c.dept === m.dept)
  const plans = useMemo(() => Object.fromEntries(crews.map(c => [c.id, dayPlan(c, s)])), [s.requests, s.now, crews.length])
  const [sel, setSel] = useState(() => crews.find(c => c.id === 'C-PW2')?.id || crews[0]?.id)
  const [msg, setMsg] = useState(null)
  const plan = plans[sel]
  const booked = s.requests.filter(q => ['scheduled', 'in_progress'].includes(q.status) && q.crew && crews.some(c => c.id === q.crew))
  const stops = plan ? Object.fromEntries(plan.route.map((q, i) => [q.id, i + 1])) : {}
  const blockedN = booked.filter(q => q.flags.includes('blocked')).length
  const paths = crews.map(c => { const p = crewPos(c, s, plans[c.id]); return { id: c.id, on: c.id === sel, pts: [p, ...plans[c.id].route] } })
  const trucks = crews.map(c => ({ ...crewPos(c, s, plans[c.id]), id: c.id, name: c.name, on: c.id === sel, label: c.id === sel ? c.name : null }))
  const selC = s.crews.find(c => c.id === sel)
  return (
    <div className="page wide">
      <Head title="Crews" sub={`${crews.length} crews · ${booked.length} jobs booked${blockedN ? ` · ${blockedN} blocked` : ''} · shift ${fmtHour(SHIFT.start)}–${fmtHour(SHIFT.end)}`} tabs={crewTabs(s)} />
      <div className="card disp-map">
        <div className="cardhead"><RouteIcon size={15} /><h3>All crews right now</h3><span className="sub">{selC ? `${selC.name} highlighted: ${plan.route.length} stops, numbered in driving order` : ''}</span><span className="right tiny muted">Pick a crew below or on the map</span></div>
        <div style={{ padding: 8 }}>
          <MapView requests={plan && plan.route.length ? plan.route : booked} stops={stops} forcePins={!!plan?.route.length} paths={paths} crews={trucks} now={s.now} height={460} onSelect={id => openDrawer(id)} legendExtra={<span><i className="lv-block" />Blocked</span>} />
        </div>
      </div>
      <div className="disp-low">
        <div className="crewgrid">
          {crews.map(c => <CrewCard key={c.id} c={c} s={s} plan={plans[c.id]} on={sel === c.id} onPick={() => setSel(c.id)} onMsg={() => setMsg(c)} />)}
        </div>
        <Suggestions s={s} plans={plans} crews={crews} />
      </div>
      <Timeline s={s} crews={crews} plans={plans} sel={sel} setSel={setSel} />
      {msg && <MessageCrew c={msg} onClose={() => setMsg(null)} />}
    </div>
  )
}

// X13: done out of today's total, what the crew is doing, and how fresh that is.
function CrewCard({ c, s, plan, on, onPick, onMsg }) {
  const st = crewStatus(c, s, plan)
  const pct = st.total ? st.done / st.total : 0
  const blocked = plan.route.filter(q => q.flags.includes('blocked'))
  return (
    <div className={`crewcard ${on ? 'on' : ''}`} onClick={onPick} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && onPick()}>
      <div className="cc-top">
        <div className="cc-ring" style={{ '--p': pct }}><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" className="fg" style={{ strokeDasharray: `${pct * 94.2} 94.2` }} /></svg></div>
        <div className="cc-t">
          <b>{c.name}</b>
          <div className="tiny muted">{c.lead} · {DEPARTMENTS[c.dept].short}</div>
        </div>
        <div onClick={e => e.stopPropagation()}><Act need="message" className="iconbtn" onClick={onMsg} title="Message the crew"><MessageSquare size={15} /></Act></div>
      </div>
      <div className="cc-count"><span><b>{st.done}</b> done</span><span className="sep">/</span><span><b>{st.total}</b> today</span>{plan.later.length > 0 && <span className="muted">· {plan.later.length} later this week</span>}</div>
      <div className={`cst2 ${st.key}`}><i />{st.label}<span className="ell">{st.where}</span><time>{st.updated}</time></div>
      {plan.over > 0.25 && <div className="cc-over"><Clock3 size={12} />Runs to {fmtClock(plan.finish)}, {plan.over.toFixed(1)} h past the shift</div>}
      {blocked.map(q => <button key={q.id} className="cc-block" onClick={e => { e.stopPropagation(); openDrawer(q.id, { action: true }) }}><AlertTriangle size={12} />Blocked: {q.address}<ArrowRight size={12} /></button>)}
    </div>
  )
}

// A7: the AI looks at the day and proposes changes; a person takes them or not.
function Suggestions({ s, plans, crews }) {
  const m = useMe()
  const [gone, setGone] = useState([])
  const list = []
  crews.map(c => ({ c, p: plans[c.id] })).filter(x => x.p.suggest && x.p.over < 2).sort((a, b) => b.p.over - a.p.over).slice(0, 2).forEach(({ c, p }) => { list.push({ k: 'over-' + c.id, icon: Clock3, title: `${c.name} runs past the shift`, text: `Its route ends about ${fmtClock(p.finish)}. Move ${p.suggest.q.id} (${CATEGORIES[p.suggest.q.category].label.toLowerCase()}, low priority) to ${p.suggest.to.name}; that takes about ${p.suggest.saves} minutes off its day.`, act: 'Move it', run: () => moveJob(p.suggest.q.id, p.suggest.to.id, m.name, `AI suggestion: ${c.name} would run past the end of the shift.`) }) })
  const pw = crews.filter(c => c.dept === 'publicworks').map(c => ({ c, n: plans[c.id].route.length })).sort((a, b) => b.n - a.n)
  if (pw.length > 1 && pw[0].n - pw[pw.length - 1].n >= 3) list.push({ k: 'balance', icon: Scale, title: 'Uneven day for Public Works', text: `${pw[0].c.name} has ${pw[0].n} jobs, ${pw[pw.length - 1].c.name} only ${pw[pw.length - 1].n}. Moving 2 nearby jobs evens it out and saves about 40 minutes of driving.`, act: 'Balance', run: () => runCommand('balance', m.name) })
  const blk = s.requests.find(q => q.flags.includes('blocked') && isOpen(q))
  if (blk) list.push({ k: 'blk-' + blk.id, icon: AlertTriangle, title: `${blk.id} is blocked`, text: `${blk.blocked}. Book the other team and the crew on the same day so residents get one new date.`, act: 'Open', run: () => openDrawer(blk.id, { action: true }) })
  list.push({ k: 'rain', icon: CloudRain, title: 'Rain after 3 PM', text: 'Hot asphalt does not set in the rain. Do the pothole jobs this morning and leave sidewalk and sign work for the afternoon.', act: 'Tell the crews', run: () => dispatchNote('Rain after 3 PM: do asphalt jobs this morning, sidewalks and signs after lunch.', m.name) })
  const shown = list.filter(x => !gone.includes(x.k))
  return (
    <div className="card sugg">
      <div className="cardhead"><AgentMark size="sm" busy={shown.length > 0} /><h3>AI suggestions for today</h3><span className="right tiny muted">{shown.length} open</span></div>
      <div className="sugg-list">
        {shown.map(x => (
          <div key={x.k} className="sg">
            <span className="sg-i"><x.icon size={15} /></span>
            <div className="sg-t"><b>{x.title}</b><p>{x.text}</p>
              <div className="row" style={{ gap: 8, marginTop: 10 }}>
                <Act need="assign" className="btn sm primary ai" onClick={() => { x.run(); setGone(g => [...g, x.k]) }}>{x.act}</Act>
                <button className="btn sm ghost" onClick={() => setGone(g => [...g, x.k])}>Ignore</button>
              </div>
            </div>
          </div>
        ))}
        {!shown.length && <div className="empty small">Nothing to change. The day fits.</div>}
      </div>
    </div>
  )
}

// S11: every crew's day on one clock, 7 AM to 5 PM.
function Timeline({ s, crews, plans, sel, setSel }) {
  const span = (SHIFT.end - SHIFT.start) * H
  const any = plans[crews[0]?.id]
  if (!any) return null
  const x = t => Math.max(0, Math.min(100, ((t - any.start) / span) * 100))
  const rows = crews.filter(c => plans[c.id].blocks.length)
  return (
    <div className="card tline">
      <div className="cardhead"><Clock3 size={15} /><h3>Today, hour by hour</h3><span className="sub">click a block to open the job</span>
        <span className="right tl-key"><span><i className="done" />Done</span><span><i className="site" />On site</span><span><i className="todo" />Planned</span><span><i className="blocked" />Blocked</span></span></div>
      <div className="tl-body">
        <div className="tl-axis"><span className="tl-name" />{Array.from({ length: SHIFT.end - SHIFT.start + 1 }, (_, i) => <span key={i} style={{ left: `${(i / (SHIFT.end - SHIFT.start)) * 100}%` }}>{fmtHour(SHIFT.start + i)}</span>)}</div>
        {rows.map(c => {
          const p = plans[c.id]
          return (
            <div key={c.id} className={`tl-row ${sel === c.id ? 'on' : ''}`}>
              <button className="tl-name" onClick={() => setSel(c.id)}><b>{c.name}</b><small>{p.today.length} jobs{p.over > 0.25 ? ` · +${p.over.toFixed(1)} h` : ''}</small></button>
              <div className="tl-track">
                {p.today.map(b => <button key={b.q.id} className={`tl-b ${b.kind}`} style={{ left: `${x(b.start)}%`, width: `${Math.max(0.8, x(b.end) - x(b.start))}%` }} title={`${b.q.id} · ${CATEGORIES[b.q.category].label} · ${b.q.address} · ${fmtClock(b.start)}–${fmtClock(b.end)}`} onClick={() => openDrawer(b.q.id)}><CatIcon c={b.q.category} size={16} /><span>{b.q.address}</span></button>)}
                {p.over > 0.25 && <span className="tl-over" title={`Runs to ${fmtClock(p.finish)}`}>+{p.over.toFixed(1)} h</span>}
              </div>
            </div>
          )
        })}
        <i className="tl-now" style={{ '--nx': x(s.now) / 100 }}><em>{fmtClock(s.now)}</em></i>
      </div>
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
const TRUCKNO = id => 200 + ([...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 60)
// S12: one card per crew and per plow, the same shape: what it is doing, what it did, the vehicle.
function Fleet({ s }) {
  const sess = useSession(); const m = useMe()
  const crews = s.crews.filter(c => scopeOf(sess) === 'all' || ['ops', 'council'].includes(m.dept) || c.dept === m.dept)
  const working = s.plows.filter(p => p.status !== 'broken').length
  return (
    <div className="page wide">
      <Head title="Crews" sub={`${crews.filter(c => c.status === 'available').length} of ${crews.length} crews free now · ${working} of ${s.plows.length} plows working`} tabs={crewTabs(s)} />
      <div className="fleetgrid">
        {crews.map((c, i) => {
          const plan = dayPlan(c, s), st = crewStatus(c, s, plan)
          const job = plan.route.find(q => q.status === 'in_progress') || plan.route[0]
          const n = TRUCKNO(c.id), fuel = 40 + (n * 7) % 55
          return (
            <div key={c.id} className="card lift fcard">
              <Photo src={i % 2 ? EXTRA.paving.src : EXTRA.crew.src} style={{ borderRadius: 0, aspectRatio: '16/6' }} />
              <div className="fc-b">
                <div className="row" style={{ gap: 8 }}><b>{c.name}</b><span className="spacer" /><span className={`cst2 sm ${st.key}`}><i />{st.label}</span></div>
                <div className="tiny muted" style={{ marginTop: 3 }}>{c.lead} · {DEPARTMENTS[c.dept].short} · updated {st.updated}</div>
                <div className="fc-now">{job ? <button className="link" onClick={() => openDrawer(job.id)}><CatIcon c={job.category} size={20} />{job.status === 'in_progress' ? 'On site: ' : 'Next: '}{job.address}</button> : <span className="muted">No jobs booked</span>}</div>
                <div className="fc-facts"><span><CheckCircle2 size={13} /><b>{st.done}</b>/{st.total} today</span><span><Truck size={13} />{VEHICLE[c.dept]} {n}</span><span className={fuel < 50 ? 'warn' : ''}><Fuel size={13} />{fuel}%</span></div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="pagehead stack" style={{ marginTop: 22 }}><div className="ph-row"><div className="ph-t"><h1 style={{ fontSize: 18 }}>Snowplows</h1><p>{working} of {s.plows.length} working · each plow shows its driver and its next street when a snow emergency is on</p></div></div></div>
      <div className="fleetgrid plows">
        {s.plows.map((p, i) => {
          const r = s.storm && s.storm.plan.routes.filter(x => x.plow === p.id && x.end > s.now).sort((a, b) => a.start - b.start)[0]
          const down = p.status === 'broken'
          return (
            <div key={p.id} className={`card lift fcard ${down ? 'down' : ''}`}>
              <Photo src={i % 2 ? EXTRA.plow2.src : EXTRA.plow.src} style={{ borderRadius: 0, aspectRatio: '16/6' }} />
              <div className="fc-b">
                <div className="row" style={{ gap: 8 }}><b>Plow {p.id}</b><span className="spacer" /><span className={`cst2 sm ${down ? 'off' : r ? 'route' : 'ready'}`}><i />{down ? 'In the shop' : r ? 'Plowing' : 'Ready'}</span></div>
                <div className="tiny muted" style={{ marginTop: 3 }}>{p.driver} · Public Works</div>
                <div className="fc-now">{down ? <span style={{ color: 'var(--red)' }}>Hydraulic fault reported</span> : r ? <span>{r.name} · until {time(r.end)}</span> : <span className="muted">Salt loaded, waiting for a storm</span>}</div>
                <div className="fc-facts"><span><Snowflake size={13} />{s.storm ? `${s.storm.plan.routes.filter(x => x.plow === p.id).length} streets` : '0 streets'}</span><span><Truck size={13} />Plow truck {TRUCKNO(p.id)}</span></div>
              </div>
            </div>
          )
        })}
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
