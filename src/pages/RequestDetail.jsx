import { useState } from 'react'
import { ChevronRight, MapPin, Users, ThumbsUp, Clock3, Split, Send, Route as RouteIcon, CalendarCheck, Wrench, CheckCircle2, UserCheck, Info, Pencil, ArrowRight, Smartphone, HardHat, Building2, MessageSquare, Hourglass, Inbox } from 'lucide-react'
import { useStore, priorityOf, etaOf, accept, schedule, resolve, reroute, unmerge, overridePriority, editMessageAndSend, decideReview } from '../store.js'
import { EXTRA } from '../data/photos.js'
import { CATEGORIES, DEPARTMENTS, districtName } from '../data/city.js'
import { Priority, Status, Conf, WhyModal, Photo, AgentMark, LEVEL, Modal, ModalHead, Workflow, CatIcon, nextStepOf } from '../components/ui.jsx'
import MapView from '../components/MapView.jsx'
import { Link, navigate } from '../router.jsx'
import { ago, dayTime } from '../format.js'

export const FIXNOTE = { pothole: 'Cut out the damaged area, filled and compacted hot asphalt.', streetlight: 'Replaced the LED head and photocell; tested at dusk.', signal: 'Replaced the controller board; timing checked.', tree: 'Removed the fallen limb and cleared the sidewalk.', leak: 'Repaired the service line and restored pressure.', trash: 'Collected the missed pickup and logged the route gap.', dumping: 'Removed the dumped items; added the alley to patrols.', graffiti: 'Removed paint and applied anti-graffiti coating.', sidewalk: 'Ground down the lifted slab edge and marked it for replacement.', flood: 'Cleared the storm drain inlet.', heat: 'Inspector confirmed heat restored; landlord cited.' }
export const RES_STATUS = { review: 'Received', new: 'Received', accepted: 'Accepted by the city', scheduled: 'Crew scheduled', in_progress: 'Crew working', resolved: 'Fixed? Please confirm', closed: 'Fixed', merged: 'Merged' }

// Who did each thing: resident, AI, city staff or field crew.
const laneOf = who => {
  const w = (who || '').toLowerCase()
  if (w === 'agent' || w === 'fleet tracker') return 'ai'
  if (w.includes('crew') || w.includes('brennan')) return 'crew'
  if (w.includes('priya') || w.includes('resident')) return 'res'
  return 'city'
}
const LANE = { res: { icon: Smartphone, name: 'Resident' }, ai: { icon: null, name: 'PCC agent' }, city: { icon: Building2, name: 'City staff' }, crew: { icon: HardHat, name: 'Field crew' } }

export function loopOf(q, s) {
  const reps = s.reports.filter(r => q.reports.includes(r.id))
  const items = [
    ...reps.map(r => ({ at: r.at, lane: 'res', text: `${r.residentName} reported it${r.channel ? ` by ${r.channel.toLowerCase()}` : ''}`, who: `“${r.text.slice(0, 90)}${r.text.length > 90 ? '…' : ''}”` })),
    { at: q.createdAt + 3 * 60e3, lane: 'ai', text: `Sorted as ${CATEGORIES[q.category].label.toLowerCase()} and sent to ${DEPARTMENTS[q.dept].name}`, who: 'PCC agent' },
    ...q.timeline.map(t => ({ at: t.at, lane: laneOf(t.who), text: t.text, who: t.who === 'agent' ? 'PCC agent' : t.who })),
    ...s.audit.filter(a => a.reqId === q.id && a.kind === 'notify').map(a => ({ at: a.at + 1000, lane: 'ai', text: a.text, who: 'PCC agent · SMS / email' })),
  ]
  return items.sort((a, b) => a.at - b.at)
}

export default function RequestDetail({ id, role }) {
  const s = useStore()
  const q = s.requests.find(x => x.id === id)
  const [why, setWhy] = useState(false)
  const [rr, setRR] = useState(false)
  const [sched, setSched] = useState(false)
  const [edit, setEdit] = useState(false)
  const [fix, setFix] = useState(false)
  if (!q) return <div className="page"><div className="card empty">Request {id} was not found. It may have been merged into another request.</div></div>
  const p = priorityOf(q, s)
  const eta = etaOf(q, s)
  const cat = CATEGORIES[q.category]
  const reps = s.reports.filter(r => q.reports.includes(r.id)).sort((a, b) => b.at - a.at)
  const actor = role === 'dept' ? 'Marcus Lee' : 'Dana Reyes'
  const base = role === 'dept' ? '/dept' : role === 'council' ? '/council' : '/ops'
  const listTo = role === 'dept' ? '/dept' : role === 'council' ? '/council' : '/ops/requests'
  const crew = s.crews.find(c => c.id === q.crew)
  const ns = nextStepOf(q)
  const loop = loopOf(q, s)
  const lastMsg = (s.inbox || []).find(m => m.reqId === q.id)
  const draft = q.status === 'scheduled'
    ? `Update on ${q.id}: a ${DEPARTMENTS[q.dept].short} crew is scheduled ${eta.text.toLowerCase()}. Thanks to everyone who reported it.`
    : `Thanks for reporting the ${cat.label.toLowerCase()} at ${q.address}. ${q.reports.length} residents reported it. Current estimate: ${eta.text.toLowerCase()}. We will message you when a crew is scheduled.`
  const nudged = q.flags.includes('nudged'), escalated = q.flags.includes('escalated')
  const canAct = role !== 'council'

  // the single most useful action for where this request is
  let primary = null
  if (q.status === 'review' && role === 'ops') primary = <button className="btn primary go" onClick={() => navigate('/ops/decisions')}><Inbox size={15} />Decide who handles it<ArrowRight size={14} /></button>
  else if (q.status === 'new' && canAct) primary = <button className="btn primary" onClick={() => accept(q.id, actor)}><UserCheck size={15} />Accept for {DEPARTMENTS[q.dept].short}</button>
  else if (q.status === 'accepted' && canAct) primary = <button className="btn primary" onClick={() => setSched(true)}><CalendarCheck size={15} />Book a crew</button>
  else if (q.status === 'scheduled' || q.status === 'in_progress') primary = <Link to="/crew" className="btn go"><HardHat size={15} />See it in the crew app<ArrowRight size={14} /></Link>
  else if (q.status === 'resolved') primary = <Link to={`/resident/issue/${q.id}`} className="btn go"><Smartphone size={15} />See what the resident sees<ArrowRight size={14} /></Link>

  return (
    <div className="page wide">
      <div className="crumbs"><Link to={base}>{role === 'dept' ? 'Work queue' : role === 'council' ? 'City health' : 'Overview'}</Link><ChevronRight size={13} />{role === 'ops' && <><Link to={listTo}>All requests</Link><ChevronRight size={13} /></>}<span>{q.id}</span></div>

      <div className="card rq-hero" style={{ marginBottom: 14 }}>
        <div className="rq-photos">
          <Photo c={q.category} seed={0} label={q.afterPhoto ? 'Before' : 'Resident photo'} style={{ aspectRatio: '1' }} />
          {q.afterPhoto && <Photo src={(EXTRA.fix?.[q.category] || EXTRA.crew).src} c={q.category} label="After · crew" style={{ aspectRatio: '1' }} />}
        </div>
        <div className="rq-main">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}><span className="id">{q.id}</span><Status s={q.status} />{escalated ? <span className="pill warn">Escalated to operations</span> : nudged ? <span className="pill warn">Late · department reminded</span> : null}{q.flags.includes('reopened') && <span className="pill bad">Reopened by a resident</span>}</div>
          <h1 className="row" style={{ gap: 12, marginTop: 10 }}><CatIcon c={q.category} size={38} />{cat.label}</h1>
          <div className="rq-addr">{q.address} · {districtName(q.district)}{q.nearby ? ` · near ${q.nearby}` : ''}</div>
          <div className="rq-meta">
            <span><Users size={14} />{q.reports.length} report{q.reports.length === 1 ? '' : 's'}</span>
            <span><ThumbsUp size={14} />{q.upvotes} votes</span>
            <span><Clock3 size={14} />opened {ago(q.createdAt, s.now)}</span>
            <span><Building2 size={14} />{DEPARTMENTS[q.dept].name}</span>
            {crew && <span><HardHat size={14} />{crew.name} · {crew.lead}</span>}
          </div>
        </div>
        <div className="rq-side">
          <div className="tiny muted" style={{ fontWeight: 650 }}>Priority</div>
          <div style={{ marginTop: 6 }}><Priority p={p} /></div>
          <button className="btn sm ghost" style={{ marginTop: 6, marginLeft: -10 }} onClick={() => setWhy(true)}><Info size={13} />Why this priority</button>
          <div className="tiny muted" style={{ fontWeight: 650, marginTop: 12 }}>Residents are told</div>
          <b style={{ fontSize: 17, letterSpacing: '-.01em' }}>{q.status === 'closed' ? 'Fixed' : eta.text}</b>
        </div>
      </div>

      <div className="card" style={{ padding: '20px 10px 0', marginBottom: 14, overflow: 'hidden' }}>
        <Workflow q={q} />
        <div className="nextstep" key={q.status} style={{ marginTop: 18 }}>
          <span className="ns-ic">{q.status === 'closed' ? <CheckCircle2 size={18} /> : <Hourglass size={17} />}</span>
          <div style={{ flex: 1 }}><b>{q.status === 'closed' ? 'Done' : `Next: ${ns.who}`}</b><span>{ns.text}</span></div>
          {primary}
        </div>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.5fr) minmax(320px, 1fr)', alignItems: 'start' }}>
        <div className="grid">
          <div className="card">
            <div className="cardhead"><h3>The loop so far</h3><span className="sub">resident, AI, city staff and crew in one timeline</span></div>
            <div className="lanes"><span className="res"><Smartphone size={12} />Resident</span><span className="ai"><AgentMark size="sm" />PCC agent</span><span className="city"><Building2 size={12} />City staff</span><span className="crew"><HardHat size={12} />Field crew</span></div>
            <div className="loop" style={{ padding: '4px 18px 12px' }}>
              {loop.map((it, i) => {
                const L = LANE[it.lane]
                return (
                  <div key={i} className={`loop-it ${it.lane}`} style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
                    <span className="loop-ic">{L.icon ? <L.icon size={15} /> : <AgentMark size="sm" />}</span>
                    <div><b>{it.text}</b><div className="who">{it.who}</div></div>
                    <time>{dayTime(it.at)}</time>
                  </div>
                )
              })}
              {q.status !== 'closed' && <div className="loop-it next"><span className="loop-ic"><Hourglass size={14} /></span><div><b>{ns.who ? `Waiting on ${ns.who.toLowerCase()}` : 'Next step'}</b><div className="who">{ns.text}</div></div><time>now</time></div>}
            </div>
          </div>

          <div className="card">
            <div className="cardhead"><AgentMark size="sm" /><h3>What the AI understood</h3><span className="right row" style={{ gap: 6 }}><Conf v={q.confidence} /><span className="muted small">sure</span></span></div>
            <div style={{ padding: 18 }}>
              <p style={{ fontSize: 14, lineHeight: 1.6 }}>
                {q.reports.length > 1 ? `${q.reports.length} residents reported the same ${cat.label.toLowerCase()} at ${q.address} between ${dayTime(reps[reps.length - 1].at)} and ${dayTime(reps[0].at)}, so they were merged into one request. ` : `One resident reported a ${cat.label.toLowerCase()} at ${q.address}. `}
                {q.nearby ? `It is next to ${q.nearby}, which raises the safety risk. ` : ''}
                {DEPARTMENTS[q.dept].name} owns this type of problem. {eta.reason}
              </p>
              <div className="chips" style={{ marginTop: 14 }}>
                <span className="chip">{DEPARTMENTS[q.dept].name}</span>
                <span className="chip">City target: {cat.target} day{cat.target === 1 ? '' : 's'}</span>
                <span className="chip">Estimate: {eta.text}</span>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="cardhead"><h3>Reports merged into this request</h3><span className="sub">{reps.length}</span></div>
            <table className="table">
              <tbody>
                {reps.map((r, i) => (
                  <tr key={r.id}>
                    <td style={{ width: 70 }}><Photo c={q.category} seed={i} style={{ width: 54, aspectRatio: '1', borderRadius: 10 }} /></td>
                    <td><b className="small">{r.residentName}</b><span className="tiny muted"> · {r.channel} · {ago(r.at, s.now)}</span><div className="small dim" style={{ marginTop: 3 }}>{r.text}</div></td>
                    <td style={{ width: 96, textAlign: 'right' }}>{reps.length > 1 && canAct && <button className="btn sm ghost" onClick={() => unmerge(q.id, r.id, actor)} title="This report is about a different problem"><Split size={13} />Split</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="grid">
          <div className="card" style={{ overflow: 'hidden' }}>
            <div style={{ padding: 8 }}><MapView requests={[q]} selected={q.id} now={s.now} height={240} initial="focus" compact legend={false} tags={false} /></div>
          </div>

          <div className="card">
            <div className="cardhead"><Smartphone size={15} /><h3>What residents see</h3><span className="right"><Link to={`/resident/issue/${q.id}`} className="btn sm ghost">Open in app<ArrowRight size={13} /></Link></span></div>
            <div style={{ padding: 16 }}>
              <div className="respreview">
                <div className="row" style={{ gap: 8 }}><CatIcon c={q.category} size={24} /><b>{cat.label}</b><span className="spacer" /><span className="resst" style={{ color: '#0A66D8', background: 'rgba(10,102,216,.1)' }}>{RES_STATUS[q.status]}</span></div>
                <div className="eta"><Clock3 size={14} />{q.status === 'closed' ? 'Fixed and confirmed' : eta.text}</div>
                {lastMsg && <div className="msg"><MessageSquare size={12} />{lastMsg.text}</div>}
              </div>
              <div className="tiny muted" style={{ marginTop: 10 }}>{q.reports.length} reporter{q.reports.length === 1 ? '' : 's'}{s.following.includes(q.id) ? ' and followers' : ''} get every change by text or push. Nobody has to call to ask.</div>
              {canAct && <button className="btn sm" style={{ marginTop: 12 }} onClick={() => setEdit(draft)}><Pencil size={13} />Write an update to residents</button>}
            </div>
          </div>

          {canAct && !['merged'].includes(q.status) && (
            <div className="card pad">
              <h3 style={{ fontSize: 14.5, marginBottom: 4 }}>Override the AI</h3>
              <p className="tiny muted" style={{ marginBottom: 12 }}>Every change is logged with your name and can be undone.</p>
              <div className="small dim" style={{ marginBottom: 6 }}>Priority</div>
              <div className="seg">
                {['high', 'medium', 'low'].map(l => <button key={l} className={q.override?.level === l ? 'on' : ''} onClick={() => overridePriority(q.id, l, actor)}>{LEVEL[l]}</button>)}
                <button className={!q.override ? 'on' : ''} onClick={() => overridePriority(q.id, null, actor)}>AI's choice</button>
              </div>
              <div className="col" style={{ gap: 8, marginTop: 14 }}>
                {['new', 'accepted', 'scheduled'].includes(q.status) && q.status !== 'accepted' && <button className="btn" onClick={() => setSched(true)}><CalendarCheck size={15} />{q.status === 'scheduled' ? 'Change crew or date' : 'Book a crew'}</button>}
                {['scheduled', 'in_progress'].includes(q.status) && <button className="btn" onClick={() => setFix(true)}><CheckCircle2 size={15} />Mark fixed for the crew</button>}
                {!['resolved', 'closed'].includes(q.status) && <button className="btn" onClick={() => setRR(true)}><RouteIcon size={15} />Send to another department</button>}
              </div>
            </div>
          )}
        </div>
      </div>

      {why && <WhyModal q={q} p={p} onClose={() => setWhy(false)} />}
      {rr && <RerouteModal q={q} onClose={() => setRR(false)} actor={actor} />}
      {sched && <ScheduleModal q={q} s={s} onClose={() => setSched(false)} actor={actor} />}
      {fix && (
        <Modal onClose={() => setFix(false)}>
          <ModalHead title={`Close out ${q.id}`} sub="Normally the crew does this from the crew app. The after photo and note go to every resident who reported or follows it." onClose={() => setFix(false)} />
          <div className="mb col" style={{ gap: 12 }}>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}><Photo c={q.category} label="Before" /><Photo src={(EXTRA.fix?.[q.category] || EXTRA.crew).src} c={q.category} label="After · crew photo" /></div>
            <div className="field"><label>What the crew did</label><input className="input" defaultValue={FIXNOTE[q.category] || 'Repaired and inspected on site.'} id="fixnote" /></div>
          </div>
          <div className="mf"><button className="btn" onClick={() => setFix(false)}>Cancel</button><button className="btn primary" onClick={() => { resolve(q.id, actor, document.getElementById('fixnote').value); setFix(false) }}><CheckCircle2 size={14} />Mark fixed and ask residents</button></div>
        </Modal>
      )}
      {edit !== false && (
        <Modal onClose={() => setEdit(false)}>
          <ModalHead icon={<AgentMark />} title="Update to residents" sub="The AI drafted this. Change anything before it goes out." onClose={() => setEdit(false)} />
          <div className="mb"><textarea className="textarea" style={{ minHeight: 120 }} value={edit} onChange={e => setEdit(e.target.value)} /></div>
          <div className="mf"><button className="btn" onClick={() => setEdit(false)}>Cancel</button><button className="btn primary" onClick={() => { editMessageAndSend(q.id, edit, actor); setEdit(false) }}><Send size={14} />Send to residents</button></div>
        </Modal>
      )}
    </div>
  )
}

function RerouteModal({ q, onClose, actor }) {
  const [dept, setDept] = useState(Object.keys(DEPARTMENTS).find(d => d !== q.dept))
  const [note, setNote] = useState('')
  return (
    <Modal onClose={onClose}>
      <ModalHead title={`Send ${q.id} to another department`} sub="Your reason is saved, and the AI uses it to route similar reports better next time." onClose={onClose} />
      <div className="mb col" style={{ gap: 14 }}>
        <div className="field"><label>Send to</label><select className="select" value={dept} onChange={e => setDept(e.target.value)}>{Object.entries(DEPARTMENTS).filter(([k]) => k !== q.dept).map(([k, d]) => <option key={k} value={k}>{d.name}</option>)}</select></div>
        <div className="field"><label>Reason</label><input className="input" placeholder="For example: the tree is on private property" value={note} onChange={e => setNote(e.target.value)} /></div>
      </div>
      <div className="mf"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => { reroute(q.id, dept, note, actor); onClose() }}>Send</button></div>
    </Modal>
  )
}

export function ScheduleModal({ q, s, onClose, actor }) {
  const crews = s.crews.filter(c => c.dept === q.dept)
  const [crew, setCrew] = useState(q.crew || crews.find(c => c.status === 'available')?.id || crews[0].id)
  const [when, setWhen] = useState(1)
  return (
    <Modal onClose={onClose}>
      <ModalHead title={`Book a crew for ${q.id}`} sub="The job appears in that crew's app, and residents who reported or follow it get the date automatically." onClose={onClose} />
      <div className="mb col" style={{ gap: 16 }}>
        <div className="field"><label>Crew</label>
          <div className="col" style={{ gap: 6 }}>
            {crews.map(c => (
              <button key={c.id} className={`pickrow ${crew === c.id ? 'on' : ''}`} onClick={() => setCrew(c.id)}>
                <span className="radio" /><span style={{ flex: 1, textAlign: 'left' }}><b className="small">{c.name}</b><span className="tiny muted" style={{ display: 'block' }}>Lead: {c.lead}</span></span>
                <span className={`pill ${c.status === 'available' ? 'ok' : 'warn'}`}>{c.status === 'available' ? 'Free' : `Busy · ${c.on || 'another job'}`}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="field"><label>When</label><div className="seg">{[[0.3, 'Today'], [1, 'Tomorrow'], [2, 'In 2 days'], [3, 'In 3 days']].map(([v, l]) => <button key={v} className={when === v ? 'on' : ''} onClick={() => setWhen(v)}>{l}</button>)}</div></div>
      </div>
      <div className="mf"><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => { if (q.status === 'new') accept(q.id, actor); schedule(q.id, crew, when, actor); onClose() }}><CalendarCheck size={14} />Book and tell residents</button></div>
    </Modal>
  )
}
