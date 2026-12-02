// The request drawer (outline 4.4): opens over any staff page, shows only the action for
// the step this request is on, and closes itself when the step is done.
import { useEffect, useState } from 'react'
import { Lock, X, ChevronUp, ChevronDown, ArrowRight, Check, Sparkles, Camera, MapPin, Route as RouteIcon, CalendarCheck, HardHat, Clock3, Send, Building2, Snowflake, Hourglass, CheckCircle2, Smartphone, Users, ThumbsUp, Zap, CalendarClock, MessageSquareQuote, Wrench, Pencil } from 'lucide-react'
import { useStore, priorityOf, etaOf, decideReview, assign, rebook, expedite, changeCommitment, decideProposal, pushToast, lastUndoable, STAGES, STAGE_IX, getState, ownerOf, timesOf, requestChange } from '../store.js'
import MapView from './MapView.jsx'
import { crewPos, dayPlan, fmtClock } from '../crews.js'
import { CATEGORIES, DEPARTMENTS, districtName } from '../data/city.js'
import { useSession, closeDrawer, openDrawer, useMe, can, why, hoursLeft } from '../session.js'
import { Photo, CatIcon, Status, Priority, AgentMark, Conf, stateKey, LEVEL } from './ui.jsx'
import { EXTRA } from '../data/photos.js'
import { Link, navigate } from '../router.jsx'
import { ago, time, dayTime } from '../format.js'
import { loopOf } from '../pages/RequestDetail.jsx'

const D = 864e5, H = 36e5
const short = k => DEPARTMENTS[k]?.short || k

// The words on an inbox card, bell item and drawer header, in three layers (X6):
// what it is, who it waits on and for how long, and what the AI suggests. Plus what the AI
// already prepared (A3), so the person only confirms.
const hrs = ms => { const h = ms / H; return h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days` }
export function itemText(it, s) {
  if (it.kind === 'approve') {
    const pr = it.proposal
    const n = pr.diff.filter(d => d.delta > 0.25).length
    return { title: pr.title, who: `Waiting on an admin · proposed ${hrs(s.now - pr.at)} ago`, ai: `New plow times for ${n} streets; emergency routes keep theirs`, why: `Changes plow times on ${n} streets. Needs an admin.`, action: 'Review plan', prep: ['Impact checked', `${n} resident messages drafted`] }
  }
  const q = it.q, pct = Math.round(q.confidence * 100)
  const title = `${CATEGORIES[q.category].label} · ${q.address}`
  const age = s.now - q.createdAt
  const dept = short(q.dept)
  if (it.kind === 'decide') {
    const ai = q.reviewKind === 'route' ? `AI leans ${short(q.guess)} (${pct}%), could be ${short(q.alt)}` : q.reviewKind === 'category' ? `AI leans ${CATEGORIES[q.guess].label.toLowerCase()} (${pct}%), could be ${CATEGORIES[q.alt].label.toLowerCase()}` : `AI thinks it may be ${q.guess} (${pct}% sure)`
    return { title, who: `Waiting on Operations to decide · reported ${hrs(age)} ago`, ai, why: `AI is only ${pct}% sure. ${ai}.`, action: q.reviewKind === 'route' ? 'Choose department' : q.reviewKind === 'category' ? 'Choose type' : 'Compare', prep: ['Both options checked', 'Similar past cases found', 'Resident reply drafted'] }
  }
  if (it.kind === 'blocked') return { title, who: `Waiting on ${dept} to rebook · flagged ${hrs(s.now - (q.timeline.filter(t => /could not finish/.test(t.text)).slice(-1)[0]?.at || s.now))} ago`, warn: true, ai: /department|gas|water/i.test(q.blocked || '') ? 'AI suggests booking Water & Sewer with the crew' : 'AI suggests the same crew tomorrow', why: `Crew flagged: ${q.blocked}`, action: 'Reschedule', prep: ['Other team’s free days checked', 'New date message drafted'] }
  if (it.kind === 'overdue') {
    const h = hoursLeft(q, s)
    const crew = recommendCrew(q, s)
    return { title, who: h < 0 ? `Waiting on ${dept} · ${hrs(-h * H)} past the promise` : `Waiting on ${dept} · ${Math.max(0, Math.round(h))} h left on the promise`, warn: true, ai: `AI suggests booking ${crew?.name || 'a free crew'} today`, why: q.flags.includes('escalated') ? `Still no crew after a reminder to ${dept}` : `${Math.max(0, Math.round(h))} h left on the promise to residents. ${dept} was reminded.`, action: 'Expedite', prep: ['Free crew found', 'Apology and new date drafted'] }
  }
  const crew = recommendCrew(q, s)
  const d = crew ? crewDistance(crew, q, s) : null
  if (it.kind === 'accept') {
    // the 4-hour clock starts when the AI made it high priority (or opened it)
    const since = s.audit.filter(a => a.reqId === q.id && ['priority', 'route', 'merge'].includes(a.kind)).map(a => a.at).sort((a, b) => a - b)[0] || q.createdAt
    const over = (s.now - since) / H - 4
    return { title, who: over > 0 ? `Waiting on ${dept} to accept · ${hrs(over * H)} over the 4-hour target` : `Waiting on ${dept} to accept · ${hrs(-over * H)} left`, warn: over > 0, ai: `AI suggests ${crew?.name || 'a crew'}${d ? `, ${d.toFixed(1)} km away` : ''}`, why: `High priority${q.nearby ? `, near ${q.nearby}` : ''}. AI suggests ${crew?.name || 'a crew'}.`, action: 'Accept & assign', prep: ['Crew picked', 'Resident message drafted', q.nearby ? 'School route checked' : 'Underground lines checked'] }
  }
  const acc = q.timeline.filter(t => /accepted/i.test(t.text)).slice(-1)[0]?.at || q.createdAt
  return { title, who: q.flags.includes('reopened') ? `Waiting on ${dept} to send a crew back · reopened by a resident` : `Waiting on ${dept} to book a crew · accepted ${hrs(s.now - acc)} ago`, warn: q.flags.includes('reopened'), ai: `AI suggests ${crew?.name || 'a crew'}${d ? `, ${d.toFixed(1)} km away` : ''}`, why: q.flags.includes('reopened') ? 'Reopened: a resident says it is still a problem' : `Accepted by ${dept}, no crew yet`, action: 'Assign crew', prep: ['Crew picked', 'Resident message drafted'] }
}
// km from the crew's nearest booked job (or its yard) to this request
export function crewDistance(c, q, s) {
  const jobs = s.requests.filter(r => r.crew === c.id && ['scheduled', 'in_progress'].includes(r.status))
  const near = jobs.length ? Math.min(...jobs.map(r => Math.hypot(r.x - q.x, r.y - q.y))) : Math.hypot(455 - q.x, 318 - q.y)
  return Math.max(0.2, near * 4.2 / 1000)
}

// The free crew whose booked work is closest to this request.
export function recommendCrew(q, s) {
  const crews = s.crews.filter(c => c.dept === q.dept)
  const near = c => Math.min(1e9, ...s.requests.filter(r => r.crew === c.id && ['scheduled', 'in_progress'].includes(r.status)).map(r => Math.hypot(r.x - q.x, r.y - q.y)))
  return [...crews].sort((a, b) => (a.status === 'available' ? 0 : 1) - (b.status === 'available' ? 0 : 1) || near(a) - near(b))[0]
}

// Which panel a request needs right now.
function modeOf(q, s) {
  if (q.status === 'review') return 'decide'
  if (q.status === 'scheduled' && q.flags.includes('blocked')) return 'reschedule'
  if (['new', 'accepted'].includes(q.status) && (q.flags.includes('escalated') || (q.flags.includes('nudged') && hoursLeft(q, s) <= 4))) return 'overdue'
  if (['new', 'accepted'].includes(q.status)) return 'assign'
  return q.status
}

export default function Drawer() {
  const d = useSession(x => x.drawer)
  const s = useStore()
  useEffect(() => {
    if (!d) return
    const k = e => {
      if (e.key === 'Escape') closeDrawer()
      if (['ArrowUp', 'ArrowDown'].includes(e.key) && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) { e.preventDefault(); step(e.key === 'ArrowDown' ? 1 : -1) }
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  }, [d])
  if (!d) return null
  const list = (d.list || []).filter(id => id.startsWith('PR') ? s.proposals.some(p => p.id === id) : s.requests.some(q => q.id === id))
  const pos = list.indexOf(d.id)
  function step(dir) { const L = getStateList(); const i = L.indexOf(d.id); const n = L[i + dir]; if (n) openDrawer(n, { action: d.action }) }
  function getStateList() { return list }
  const pr = d.id.startsWith('PR') ? s.proposals.find(p => p.id === d.id) : null
  const q = pr ? null : s.requests.find(x => x.id === d.id)
  return (
    <div className="dw-scrim" onMouseDown={e => e.target === e.currentTarget && closeDrawer()}>
      <aside className="drawer" role="dialog" aria-label="Request details">
        <div className="dw-bar">
          {list.length > 1 && pos >= 0 && <>
            <button className="iconbtn" onClick={() => step(-1)} disabled={pos <= 0} aria-label="Previous"><ChevronUp size={17} /></button>
            <button className="iconbtn" onClick={() => step(1)} disabled={pos >= list.length - 1} aria-label="Next"><ChevronDown size={17} /></button>
            <span className="tiny muted">{pos + 1} of {list.length}</span>
          </>}
          <span className="spacer" />
          {q && <Link to={`/ops/requests/${q.id}`} className="btn sm ghost" onClick={closeDrawer}>Open full page<ArrowRight size={13} /></Link>}
          <button className="iconbtn" onClick={closeDrawer} aria-label="Close"><X size={17} /></button>
        </div>
        <div className="dw-scroll" key={d.id + d.n}>
          {pr ? <PlanBody pr={pr} s={s} /> : q ? <ReqBody q={q} s={s} panel={d.panel} /> : <div className="empty">This request was merged or removed.</div>}
        </div>
      </aside>
    </div>
  )
}

function ReqBody({ q, s, panel }) {
  const [mode, setMode] = useState(panel || modeOf(q, s))
  const [view, setView] = useState('photo')
  useEffect(() => { setMode(panel || modeOf(q, s)) }, [q.status, q.flags.join()])
  const p = priorityOf(q, s)
  const tl = loopOf(q, s).slice(-3).reverse()
  const own = ownerOf(q), tm = timesOf(q, s)
  const ACT = { decide: 'Decide', assign: q.status === 'new' ? 'Accept and assign' : 'Assign a crew', reschedule: 'Reschedule', overdue: 'Late: act now' }
  return (
    <>
      {/* 1 · what and where: title first, readable, never over a photo */}
      <div className="dw-head">
        <div className="dw-media">
          {view === 'photo' ? <Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ borderRadius: 0, aspectRatio: 'auto', height: '100%' }} /> : <ReqMap q={q} s={s} />}
          <div className="seg dw-view" role="tablist" aria-label="Photo or map">
            <button className={view === 'photo' ? 'on' : ''} onClick={() => setView('photo')}><Camera size={13} />Photo</button>
            <button className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}><MapPin size={13} />Map{q.reports.length > 1 ? ` · ${q.reports.length} reports` : ''}</button>
          </div>
        </div>
        <div className="dw-title">
          <div className="row" style={{ gap: 8 }}><span className="id">{q.id}</span><Status q={q} /><span className="spacer" /><Priority p={p} showScore={false} /></div>
          <h2 className="row" style={{ gap: 10 }}><CatIcon c={q.category} size={30} />{CATEGORIES[q.category].label}</h2>
          <div className="dw-addr2"><MapPin size={13} />{q.address} · {districtName(q.district)}</div>
        </div>
      </div>
      {/* 2 · the facts, one grid, same shape */}
      <div className="dw-facts">
        <div><small>Owner</small><b className={own.confirmed ? '' : 'tbc'}>{own.confirmed ? short(q.dept) : 'To confirm'}</b></div>
        <div><small>Reports · votes</small><b>{q.reports.length} · {q.upvotes}</b></div>
        <div><small>Work on site</small><b>about {tm.work} h</b></div>
        <div><small>City promise</small><b className={tm.late ? 'late' : ''}>{tm.late ? 'Late · ' : 'By '}{tm.dueText}</b></div>
        <div className="w2"><small>Crew date</small><b>{tm.etaText}</b></div>
      </div>
      <MiniLoop q={q} />
      <AISteps q={q} s={s} p={p} />
      {/* 3 · the one thing to do now */}
      <div className={`dw-action m-${mode}`}>
        {ACT[mode] && <div className="dw-step"><span>Your step</span></div>}
        {mode === 'decide' && <DecidePanel q={q} s={s} />}
        {mode === 'assign' && <AssignPanel q={q} s={s} />}
        {mode === 'reschedule' && <ReschedulePanel q={q} s={s} />}
        {mode === 'overdue' && <OverduePanel q={q} s={s} onAssign={() => setMode('assign')} />}
        {['scheduled', 'in_progress', 'resolved', 'closed', 'merged'].includes(mode) && <StatusPanel q={q} s={s} onChange={() => setMode('assign')} />}
      </div>
      {/* 4 · how it got here */}
      <div className="dw-sec">
        <div className="dw-h">Latest</div>
        {tl.map((it, i) => (
          <div key={i} className={`dw-tl ${it.lane}`}><i /><div><b>{it.text}</b><span>{it.who} · {dayTime(it.at)}</span></div></div>
        ))}
        <Link to={`/ops/requests/${q.id}`} className="dw-full" onClick={closeDrawer}>Full timeline, reports and resident view<ArrowRight size={13} /></Link>
      </div>
    </>
  )
}

// Points around a request where each merged report came from (stable per report).
export function reportSpots(q) {
  return q.reports.slice(0, 16).map((rid, i) => {
    const h = [...rid].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7)
    const ang = (h / 997) * Math.PI * 2 + i, r = 7 + (h % 13)
    return { x: q.x + Math.cos(ang) * r, y: q.y + Math.sin(ang) * r * 0.8 }
  })
}
// MP2: this request on the map, its merged reports joined to it, the school or stop that
// raises the risk, and where the suggested crew is now.
function ReqMap({ q, s }) {
  const crew = q.crew ? s.crews.find(c => c.id === q.crew) : recommendCrew(q, s)
  const pos = crew && crewPos(crew, s)
  const d = crew && crewDistance(crew, q, s)
  const pois = q.nearby ? [{ x: q.x - 14, y: q.y - 10, kind: /hospital/i.test(q.nearby) ? 'hospital' : /bus/i.test(q.nearby) ? 'bus' : 'school', label: q.nearby.replace(/^a /, '') }] : []
  return (
    <div className="dw-map">
      <MapView requests={[q]} selected={q.id} now={s.now} height="100%" initial="focus" focusZoom={15.3} controls={false} compact legend={false} tags={false}
        spokes={q.reports.length > 1 ? { center: q, pts: reportSpots(q).slice(1) } : null} pois={pois}
        crews={pos ? [{ ...pos, id: crew.id, name: crew.name, on: true, label: `${crew.name.replace('Public Works ', '')} · ${d.toFixed(1)} km` }] : []} />
      <div className="dw-mapkey"><span><i className="rp" />{q.reports.length} resident report{q.reports.length === 1 ? '' : 's'}, merged</span>{pos && <span><i className="tk" />{q.crew ? 'Booked crew' : 'Suggested crew'}</span>}{pois.length > 0 && <span><i className="pi" />Raises the risk</span>}</div>
    </div>
  )
}

// A4: what the AI already did on this request, before a person saw it.
function AISteps({ q, s, p }) {
  const [open, setOpen] = useState(false)
  const cat = CATEGORIES[q.category], pct = Math.round(q.confidence * 100)
  const steps = [
    ['Read the photo and the words', q.category === 'pothole' ? 'Pothole, about 60 cm across, in the driving lane' : `${cat.label} in the resident's photo`, '311 intake'],
    ['Sorted it', q.status === 'review' ? `Only ${pct}% sure, below the ${s.rules.threshold}% it needs` : `${cat.label} · ${pct}% sure`, null],
    ['Checked for duplicates', q.reports.length > 1 ? `Merged ${q.reports.length - 1} matching reports within 40 m` : 'No open request of this type within 60 m', '311 intake'],
    ['Checked the city map', q.nearby ? `Next to ${q.nearby}; ${/pothole|sidewalk|leak/.test(q.category) ? 'gas line 2 m under the street' : 'no utilities in the way'}` : 'No school or hospital within 200 m', 'GIS'],
    q.status === 'review' ? ['Stopped and asked a person', q.reviewNote, null] : ['Ranked it', `${LEVEL[p.level]} priority, ${p.score} of 100`, 'Priority rules'],
  ]
  return (
    <div className={`aisteps ${open ? 'open' : ''}`}>
      <button className="as-h" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <AgentMark size="sm" /><b>The AI already did {steps.length} steps</b>
        <span className="as-dots">{steps.map((_, i) => <i key={i} />)}</span>
        <ChevronDown size={15} className="chev" />
      </button>
      {open && <ol>{steps.map(([t, d, tool], i) => <li key={i} style={{ animationDelay: `${i * 50}ms` }}><span className="n">{i + 1}</span><div><b>{t}</b><small>{d}</small></div>{tool && <span className="toolchip">{tool}</span>}</li>)}</ol>}
    </div>
  )
}

function MiniLoop({ q }) {
  const ix = STAGE_IX[q.status] ?? 0
  return (
    <div className="mloop" aria-label="Progress">
      {STAGES.map((st, i) => <div key={st.key} className={`ml ${i < ix ? 'done' : i === ix ? 'cur' : ''}`}><span>{i < ix ? <Check size={10} strokeWidth={3.4} /> : null}</span><small>{st.label}</small></div>)}
    </div>
  )
}

// One place to finish an action: close the drawer, tell the person, offer undo.
function finish(text, actor) {
  closeDrawer()
  setTimeout(() => pushToast(text, 'ok', { undoId: lastUndoable(actor, getState()) }), 60)
}

function PanelHead({ icon, title, sub, ai }) {
  return <div className="ph"><span className={`ph-i ${ai ? 'ai' : ''}`}>{icon}</span><div><b>{title}</b>{sub && <small>{sub}</small>}</div></div>
}

function Choice({ on, onClick, title, sub, tag, children }) {
  return (
    <button className={`choice ${on ? 'on' : ''}`} onClick={onClick} aria-pressed={on}>
      <span className="radio" />
      <span className="ch-t"><b>{title}{tag && <em>{tag}</em>}</b>{sub && <small>{sub}</small>}{children}</span>
    </button>
  )
}

function DecidePanel({ q, s }) {
  const m = useMe()
  const rep = s.reports.find(r => q.reports.includes(r.id))
  const pct = Math.round(q.confidence * 100)
  const opts = q.reviewKind === 'route'
    ? [[q.guess, DEPARTMENTS[q.guess].name, pct], [q.alt, DEPARTMENTS[q.alt].name, 100 - pct]]
    : q.reviewKind === 'category'
      ? [[q.guess, CATEGORIES[q.guess].label, pct], [q.alt, `${CATEGORIES[q.alt].label} (urgent)`, 100 - pct]]
      : [['merge', `Same problem as ${q.guess}`, pct], ['new', 'A different problem', 100 - pct]]
  const [pick, setPick] = useState(null)
  const name = opts.find(o => o[0] === pick)?.[1]
  const go = () => { decideReview(q.id, pick, m.name); finish(q.reviewKind === 'merge' ? (pick === 'merge' ? `Merged into ${q.guess}` : 'Kept as its own request') : `Sent to ${name}. The AI will learn from this.`, m.name) }
  return (
    <>
      <PanelHead ai icon={<Sparkles size={15} />} title={q.reviewKind === 'route' ? 'Which department owns this?' : q.reviewKind === 'category' ? 'Which kind of problem is it?' : 'Same problem, or a new one?'} sub={`The AI is ${pct}% sure, below the ${s.rules.threshold}% it needs to act alone.`} />
      <blockquote className="quote"><MessageSquareQuote size={14} />“{rep?.text}”<cite>{rep?.residentName} · {rep?.channel}</cite></blockquote>
      <div className="aiwhy"><AgentMark size="sm" /><span>{q.reviewNote}</span></div>
      <div className="choices">
        {opts.map(([v, label, c], i) => (
          <Choice key={v} on={pick === v} onClick={() => setPick(v)} title={label} tag={i === 0 ? 'AI leans here' : null}>
            <span className="cbar"><i style={{ width: `${c}%` }} /><span>{c}%</span></span>
            <Evidence q={q} s={s} v={v} i={i} rep={rep} />
          </Choice>
        ))}
      </div>
      <div className="dw-go">
        <span className="tiny muted">Logged with your name. Can be undone.</span>
        <Act need="decide" disabled={!pick} onClick={go}>{pick ? (q.reviewKind === 'route' ? `Send to ${short(pick)}` : 'Confirm') : 'Pick one'}</Act>
      </div>
    </>
  )
}

// X7: what each option rests on: the words that point to it, the photos, and past cases.
const CUE = { water: /drain|water|flood|leak|sewer|pool/i, parks: /tree|branch|root|leaves|park/i, publicworks: /sidewalk|road|pothole|pavement|curb/i, transport: /light|signal|sign|flash/i, code: /building|heat|noise|rat/i, sanitation: /trash|dump|graffiti/i }
function Evidence({ q, s, v, i, rep }) {
  const words = (rep?.text || '').split(/[ ,.]+/)
  if (q.reviewKind === 'merge') {
    const other = s.requests.find(x => x.id === q.guess)
    return (
      <span className="evid" onClick={e => e.stopPropagation()}>
        {i === 0 && other ? <><span className="ev-ph"><Photo c={q.category} seed={1} style={{ width: 46, aspectRatio: '1', borderRadius: 8 }} /><Photo c={q.category} seed={3} style={{ width: 46, aspectRatio: '1', borderRadius: 8 }} /></span><span className="ev-t">60 m apart · same type · the walls in the two photos differ</span></>
          : <span className="ev-t">7 of the last 9 graffiti reports this close were separate walls</span>}
      </span>
    )
  }
  const key = q.reviewKind === 'route' ? v : CATEGORIES[v]?.dept
  const cue = words.filter(w => CUE[key]?.test(w)).slice(0, 2)
  const past = i === 0 ? [8, 6] : [8, 2]
  return (
    <span className="evid" onClick={e => e.stopPropagation()}>
      {i === 0 && <span className="ev-ph"><Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 46, aspectRatio: '1', borderRadius: 8 }} /></span>}
      <span className="ev-t">{cue.length ? <>The report says <b>“{cue.join('”, “')}”</b>. </> : null}Last 90 days: {past[1]} of {past[0]} similar reports nearby went {q.reviewKind === 'route' ? `to ${DEPARTMENTS[v].short}` : `as ${CATEGORIES[v].label.toLowerCase()}`}.</span>
    </span>
  )
}

function AssignPanel({ q, s }) {
  const m = useMe()
  const crews = s.crews.filter(c => c.dept === q.dept)
  const rec = recommendCrew(q, s)
  const [crew, setCrew] = useState(q.crew || rec?.id)
  const [when, setWhen] = useState(q.category === 'heat' || priorityOf(q, s).level === 'high' ? 1 : 2)
  const load = c => s.requests.filter(r => r.crew === c.id && ['scheduled', 'in_progress'].includes(r.status)).length
  const dayName = d => d < 0.6 ? 'Today' : d < 1.6 ? 'Tomorrow' : new Date(s.now + d * D).toLocaleDateString('en-US', { weekday: 'long' })
  const c = crews.find(x => x.id === crew)
  const go = () => { assign(q.id, crew, when, m.name); finish(`${c.name} assigned for ${dayName(when).toLowerCase()}. Residents notified.`, m.name) }
  return (
    <>
      <PanelHead icon={<CalendarCheck size={15} />} title={q.status === 'new' ? 'Accept and assign a crew' : 'Assign a crew'} sub={`${DEPARTMENTS[q.dept].name}. The job appears in the crew's app.`} />
      <div className="choices">
        {crews.map(x => {
          const d = crewDistance(x, q, s)
          return <Choice key={x.id} on={crew === x.id} onClick={() => setCrew(x.id)} title={x.name} tag={x.id === rec?.id ? `AI suggests · closest, ${d.toFixed(1)} km` : null} sub={`${x.lead} · ${d.toFixed(1)} km away · ${x.status === 'available' ? 'free now' : 'on a job'} · ${load(x)} booked`} />
        })}
      </div>
      {c && <Impact q={q} s={s} c={c} when={when} />}
      <div className="dw-h" style={{ marginTop: 14 }}>When</div>
      <div className="seg datechips">{[0.3, 1, 2, 3].map(v => <button key={v} className={when === v ? 'on' : ''} onClick={() => setWhen(v)}>{dayName(v)}</button>)}</div>
      <div className="preview"><Smartphone size={13} /><span>Residents get: “A {short(q.dept)} crew is scheduled for {dayName(when).toLowerCase()}.”</span></div>
      <div className="dw-go">
        <span className="tiny muted">Logged with your name. Can be undone.</span>
        <Act need="assign" disabled={!crew} onClick={go}>Confirm and notify residents</Act>
      </div>
    </>
  )
}

// X8: what picking this crew does to the rest of its day, before anyone confirms.
function Impact({ q, s, c, when }) {
  const plan = dayPlan(c, s)
  const d = crewDistance(c, q, s)
  const others = plan.route.filter(x => x.id !== q.id).length
  const add = Math.round(timesOf(q, s).work * 60 + 15)
  const today = when < 0.6
  const ends = plan.finish + add * 60e3
  return (
    <div className="impact2">
      <div><RouteIcon size={13} /><span><b>+{d.toFixed(1)} km</b> of driving for {c.name}</span></div>
      <div><Clock3 size={13} /><span>{others ? <>{today ? 'Their' : 'On that day their'} {others} other stop{others === 1 ? '' : 's'} move about <b>{add} min</b> later</> : 'No other stops are affected'}</span></div>
      {today && <div className={ends > plan.end ? 'warn' : ''}><HardHat size={13} /><span>Day ends about <b>{fmtClock(ends)}</b>{ends > plan.end ? ' · past the 5 PM shift end' : ''}</span></div>}
    </div>
  )
}

function ReschedulePanel({ q, s }) {
  const m = useMe()
  const crew = s.crews.find(c => c.id === q.crew)
  const needsOther = /department|gas|water|sewer/i.test(q.blocked || '')
  const other = q.dept === 'water' ? 'publicworks' : 'water'
  const monday = (() => { const d = new Date(s.now); const add = ((8 - d.getDay()) % 7) || 7; return add })()
  const plans = [
    ...(needsOther ? [{ k: 'with', days: monday, with: other, title: `With ${DEPARTMENTS[other].name}, ${new Date(s.now + monday * D).toLocaleDateString('en-US', { weekday: 'long' })}`, sub: `${DEPARTMENTS[other].short} checks the line first, then ${crew?.name || 'the crew'} returns` }] : []),
    { k: 'same', days: 1, title: `${crew?.name || 'Same crew'}, tomorrow`, sub: 'Same crew, with what they asked for' },
    { k: 'later', days: 3, title: 'Later this week', sub: 'If the crew needs a larger window' },
  ]
  const [pick, setPick] = useState(plans[0].k)
  const pl = plans.find(x => x.k === pick)
  const go = () => { rebook(q.id, { days: pl.days, with: pl.with, note: pl.sub }, m.name); finish(`Rebooked. Residents got the new date and the reason.`, m.name) }
  return (
    <>
      <PanelHead icon={<Wrench size={15} />} title="The crew could not finish" sub={`${crew?.name || 'The crew'} flagged it from the crew app.`} />
      <blockquote className="quote warn"><HardHat size={14} />{q.blocked}<cite>{crew?.lead} · crew app</cite></blockquote>
      <div className="aiwhy"><AgentMark size="sm" /><span>{needsOther ? `This needs ${DEPARTMENTS[other].name} on site before the repair. The AI suggests booking both together.` : 'The AI suggests the same crew tomorrow.'}</span></div>
      <div className="choices">{plans.map((x, i) => <Choice key={x.k} on={pick === x.k} onClick={() => setPick(x.k)} title={x.title} sub={x.sub} tag={i === 0 ? 'AI suggests' : null} />)}</div>
      <div className="preview"><Smartphone size={13} /><span>Residents get the new date and the reason, so nobody has to call.</span></div>
      <div className="dw-go"><span className="tiny muted">Logged with your name. Can be undone.</span><Act need="reschedule" onClick={go}>Confirm new date</Act></div>
    </>
  )
}

function OverduePanel({ q, s }) {
  const m = useMe()
  const h = hoursLeft(q, s)
  const crew = recommendCrew(q, s)
  const [pick, setPick] = useState('expedite')
  const [text, setText] = useState(`Update on ${q.id} (${q.address}): ${DEPARTMENTS[q.dept].name} needs two more days. The new date is ${new Date(s.now + 2 * D).toLocaleDateString('en-US', { weekday: 'long' })}. Sorry for the wait, and thanks for reporting it.`)
  const go = () => {
    if (pick === 'expedite') { expedite(q.id, m.name); finish(`${crew?.name || 'A crew'} booked for today. Residents notified.`, m.name) }
    else { changeCommitment(q.id, 2, text, m.name); finish('New date sent to residents.', m.name) }
  }
  return (
    <>
      <PanelHead icon={<Hourglass size={15} />} title={q.flags.includes('escalated') ? 'Late after a reminder' : `${Math.max(0, Math.round(h))} hours left on the promise`} sub={`Residents were told ${CATEGORIES[q.category].target} day${CATEGORIES[q.category].target === 1 ? '' : 's'}. ${short(q.dept)} was reminded and has not booked a crew.`} />
      <div className="choices">
        <Choice on={pick === 'expedite'} onClick={() => setPick('expedite')} title="Expedite" tag="AI suggests" sub={`Book ${crew?.name || 'the first free crew'} today`} />
        <Choice on={pick === 'move'} onClick={() => setPick('move')} title="Change the commitment" sub="Move the date by 2 days and tell residents why" />
      </div>
      {pick === 'move' && <div className="field" style={{ marginTop: 12 }}><label className="row" style={{ gap: 6 }}><AgentMark size="sm" />Message to residents, drafted by the AI</label><textarea className="textarea" value={text} onChange={e => setText(e.target.value)} style={{ minHeight: 96 }} /></div>}
      <div className="dw-go"><span className="tiny muted">Logged with your name. Can be undone.</span><Act need="reschedule" onClick={go}>{pick === 'expedite' ? <><Zap size={14} />Book crew today</> : <><Send size={14} />Send new date</>}</Act></div>
    </>
  )
}

function StatusPanel({ q, s, onChange }) {
  const crew = s.crews.find(c => c.id === q.crew)
  const k = stateKey(q)
  const info = {
    scheduled: [CalendarClock, `Booked: ${crew?.name || 'a crew'}`, `${etaOf(q, s).text}. Nothing to do; the crew app has it.`],
    en_route: [HardHat, `${crew?.name || 'The crew'} is on the way`, 'Residents were told. Next: the crew checks in on site.'],
    in_progress: [Wrench, `${crew?.name || 'The crew'} is on site`, 'Next: the crew closes it with an after photo.'],
    resolved: [Smartphone, 'Fixed. Waiting for a resident to confirm', 'It closes when a resident confirms, or after 3 days with no reply.'],
    closed: [CheckCircle2, 'Closed and confirmed', q.closedAt ? `Closed ${ago(q.closedAt, s.now)}.` : ''],
    merged: [Check, `Merged into ${q.mergedInto}`, ''],
  }[k] || [Clock3, 'In progress', '']
  const I = info[0]
  return (
    <>
      <PanelHead icon={<I size={15} />} title={info[1]} sub={info[2]} />
      {k === 'scheduled' && <div className="dw-go"><span className="tiny muted">The crew sees changes right away.</span><Act need="assign" className="btn" onClick={onChange}><Pencil size={13} />Change crew or date</Act></div>}
    </>
  )
}

function PlanBody({ pr, s }) {
  const m = useMe()
  const pushed = pr.diff.filter(d => d.delta > 0.25)
  const pending = pr.status === 'pending'
  const go = ok => { decideProposal(pr.id, ok, m.name); closeDrawer() }
  return (
    <>
      <div className="dw-hero">
        <Photo src={EXTRA.plow.src} c="snow" style={{ borderRadius: 0, aspectRatio: 'auto', height: '100%' }} />
        <div className="dw-hero-t">
          <div className="row" style={{ gap: 8 }}><span className="pill agent"><Sparkles size={12} />AI proposal</span>{pending ? <span className="pill warn">Waiting for approval</span> : <span className="pill ok">{pr.status === 'approved' ? 'Approved' : 'Rejected'} by {pr.decidedBy}</span>}</div>
          <h2 className="row" style={{ gap: 10 }}><span className="caticon" style={{ width: 32, height: 32 }}><Snowflake size={16} /></span>{pr.title}</h2>
        </div>
      </div>
      <div className="dw-action">
        <PanelHead ai icon={<Sparkles size={15} />} title="What changes" sub={pr.summary} />
        <div className="checks">{pr.checks.map((c, i) => <div key={i}><Check size={13} />{c.text}</div>)}</div>
        <div className="dw-h" style={{ marginTop: 14 }}>Streets that move later</div>
        <div className="plandiff">
          {pushed.slice(0, 7).map(d => (
            <div key={d.street}><b>{d.name}</b><span className="tiny muted">{time(d.before)}</span><ArrowRight size={12} className="dim" /><span className="tiny" style={{ fontWeight: 700 }}>{time(d.after)}</span><em>+{d.delta.toFixed(1)} h</em></div>
          ))}
        </div>
        <Link to="/ops/crews/snow" className="dw-full" onClick={closeDrawer}>See the plow map<ArrowRight size={13} /></Link>
        {pending && <div className="dw-go">
          <Act need="approve" className="btn" onClick={() => go(false)}>Keep current plan</Act>
          <Act need="approve" onClick={() => go(true)}><Check size={14} />Approve and text residents</Act>
        </div>}
      </div>
    </>
  )
}

// local copy to avoid a circular import with Shell. Without permission the button becomes a
// plain note and a way to ask someone who can (X9), not a dead control.
function Act({ need, className = 'btn primary', children, onClick, disabled }) {
  const m = useMe()
  const ok = can(need, m)
  if (!ok) return <span className="ro-note"><Lock size={12} />{m.role === 'viewer' ? 'View only' : 'Admins do this'}<button className="btn sm" onClick={() => requestChange(`do this step (${need})`, m.name, m.role === 'viewer' ? 'a handler' : 'an admin')}>Ask {m.role === 'viewer' ? 'a handler' : 'an admin'}</button></span>
  return <button className={className} disabled={disabled} onClick={onClick}>{children}</button>
}
