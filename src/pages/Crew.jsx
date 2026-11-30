import { useState } from 'react'
import { ListChecks, Map as MapIcon, CheckCircle2, ChevronLeft, MapPin, Navigation, Camera, Check, Users, ThumbsUp, Clock3, HardHat, ArrowRight, Building2, Smartphone, Radio } from 'lucide-react'
import { PhoneLayout } from '../components/Shell.jsx'
import MapView from '../components/MapView.jsx'
import { useStore, priorityOf, crewCheckIn, crewClose } from '../store.js'
import { EXTRA } from '../data/photos.js'
import { CATEGORIES, districtName } from '../data/city.js'
import { Photo, CatIcon, AgentMark, LEVEL } from '../components/ui.jsx'
import { Link, navigate, usePath } from '../router.jsx'
import { time, ago } from '../format.js'
import { FIXNOTE } from './RequestDetail.jsx'

const D = 864e5
const LV = { high: '#D93A2B', medium: '#C98410', low: '#6B7280' }

function crewOf(s) {
  // the crew this phone belongs to: whoever has REQ-2041 if anyone, otherwise crew 2
  const q = s.requests.find(x => x.id === 'REQ-2041')
  return s.crews.find(c => c.id === q?.crew) || s.crews.find(c => c.id === 'C-PW2') || s.crews[0]
}

export default function Crew({ sub, id }) {
  const s = useStore()
  const crew = crewOf(s)
  const mine = s.requests.filter(q => q.crew === crew.id)
  const todo = mine.filter(q => ['scheduled', 'in_progress'].includes(q.status)).sort((a, b) => (b.status === 'in_progress') - (a.status === 'in_progress') || (a.scheduledFor || 0) - (b.scheduledFor || 0))
  const done = mine.filter(q => ['resolved', 'closed'].includes(q.status)).sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0))
  let screen
  if (sub === 'job') screen = <Job s={s} id={id} crew={crew} />
  else if (sub === 'map') screen = <CrewMap s={s} todo={todo} />
  else if (sub === 'done') screen = <Done s={s} done={done} />
  else screen = <Today s={s} crew={crew} todo={todo} done={done} />

  const left = (
    <>
      <div className="eyebrow">Crew app · Public Works</div>
      <h2>The crew closes the loop from the street</h2>
      <p>When a department books a crew, the job lands here with the residents' photos, the exact spot and why it is a priority. The crew checks in on site, fixes it, and closes it with an after photo. Residents and staff see every step instantly.</p>
      <div className="col" style={{ gap: 8, marginTop: 18 }}>
        <span className="chip"><MapPin size={13} />GPS check-in tells residents a crew is there</span>
        <span className="chip"><Camera size={13} />After photo goes straight to the people who reported it</span>
        <span className="chip"><Users size={13} />Residents confirm the fix, or reopen it</span>
      </div>
    </>
  )
  const right = <LiveLink s={s} q={s.requests.find(x => x.id === id) || todo[0] || done[0]} />
  return <PhoneLayout role="crew" left={left} right={right} screenKey={sub + (id || '')} tabbar={<CrewTabs n={todo.length} />}>{screen}</PhoneLayout>
}

function CrewTabs({ n }) {
  const path = usePath()
  const tabs = [['/crew', 'Today', ListChecks], ['/crew/map', 'Map', MapIcon], ['/crew/done', 'Done', CheckCircle2]]
  return (
    <nav className="tabbar">
      {tabs.map(([to, l, I]) => {
        const on = to === '/crew' ? path === to || path.startsWith('/crew/job') : path.startsWith(to)
        return <Link key={to} to={to} className={on ? 'on' : ''}><span style={{ position: 'relative' }}><I size={21} strokeWidth={on ? 2.4 : 1.9} />{to === '/crew' && n > 0 && <i className="tbn">{n}</i>}</span>{l}</Link>
      })}
    </nav>
  )
}

function Head({ title, back, sub }) {
  return (
    <div className="apphead">
      {back ? <Link to={back} className="iconbtn"><ChevronLeft size={22} /></Link> : <span style={{ width: 8 }} />}
      <div style={{ flex: 1 }}><b>{title}</b>{sub && <div className="tiny muted" style={{ fontWeight: 500 }}>{sub}</div>}</div>
    </div>
  )
}

function JobRow({ q, s, i, first }) {
  const p = priorityOf(q, s)
  return (
    <div className={`jobrow rowin ${first ? 'first' : ''}`} style={{ animationDelay: `${i * 40}ms` }} onClick={() => navigate(`/crew/job/${q.id}`)}>
      <span className="jn">{i + 1}</span>
      <div style={{ width: 54, flex: 'none' }}><Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ aspectRatio: '1', borderRadius: 11 }} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row" style={{ gap: 6 }}><CatIcon c={q.category} size={17} /><b style={{ fontSize: 13.5 }}>{CATEGORIES[q.category].label}</b></div>
        <div className="tiny muted" style={{ marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{q.address}</div>
        <div className="row tiny" style={{ gap: 8, marginTop: 5 }}>
          <span style={{ color: LV[p.level], fontWeight: 700 }}>{LEVEL[p.level]}</span>
          {q.status === 'in_progress' ? <span style={{ color: '#C07A12', fontWeight: 700 }}>On site</span> : <span className="muted">{q.scheduledFor <= s.now + D * 0.6 ? 'Today' : 'Booked ' + time(q.scheduledFor)}</span>}
        </div>
      </div>
      <ArrowRight size={16} color="#9AA0AA" />
    </div>
  )
}

function Today({ s, crew, todo, done }) {
  return (
    <>
      <Head title={crew.name} sub={`Lead: ${crew.lead} · ${todo.length} job${todo.length === 1 ? '' : 's'} today`} />
      <div style={{ padding: '4px 16px 24px' }}>
        <div className="crewsum">
          <div><b>{todo.length}</b><span>to do</span></div>
          <div><b>{todo.filter(q => q.status === 'in_progress').length}</b><span>on site</span></div>
          <div><b>{done.filter(q => s.now - (q.resolvedAt || 0) < D).length}</b><span>done today</span></div>
        </div>
        <div className="lsec-h"><b>Route for today</b><span className="tiny muted" style={{ fontWeight: 500 }}>sorted by priority and distance</span></div>
        {todo.map((q, i) => <JobRow key={q.id} q={q} s={s} i={i} first={i === 0} />)}
        {!todo.length && (
          <div className="lcard" style={{ textAlign: 'center', padding: '28px 18px' }}>
            <CheckCircle2 size={30} color="#2E9B68" />
            <b style={{ display: 'block', marginTop: 8 }}>No jobs booked</b>
            <p className="tiny muted" style={{ marginTop: 6, lineHeight: 1.5 }}>When Public Works books this crew from the staff console, the job shows up here right away.</p>
            <Link to="/dept" className="lbtn block" style={{ marginTop: 14 }}>Open the work queue</Link>
          </div>
        )}
        {done.length > 0 && <>
          <div className="lsec-h" style={{ marginTop: 18 }}><b>Recently closed</b></div>
          {done.slice(0, 3).map(q => (
            <div key={q.id} className="issuerow" onClick={() => navigate(`/crew/job/${q.id}`)}>
              <CatIcon c={q.category} size={30} />
              <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13 }}>{CATEGORIES[q.category].label}</b><div className="tiny muted">{q.address}</div></div>
              <span className="resst" style={{ color: '#2E9B68', background: '#2E9B6818' }}>{q.status === 'closed' ? 'Confirmed' : 'Awaiting resident'}</span>
            </div>
          ))}
        </>}
      </div>
    </>
  )
}

function Job({ s, id, crew }) {
  const q = s.requests.find(x => x.id === id)
  const [shot, setShot] = useState(false)
  const [note, setNote] = useState(q ? FIXNOTE[q.category] || 'Repaired and inspected on site.' : '')
  if (!q) return <><Head title="Job" back="/crew" /><div className="lcard" style={{ margin: 16 }}>This job is no longer assigned to you.</div></>
  const p = priorityOf(q, s)
  const reps = s.reports.filter(r => q.reports.includes(r.id)).sort((a, b) => b.at - a.at)
  const closed = ['resolved', 'closed'].includes(q.status)
  const after = (EXTRA.fix?.[q.category] || EXTRA.crew).src
  return (
    <>
      <Head title={q.id} back="/crew" sub={`${CATEGORIES[q.category].label} · ${districtName(q.district)}`} />
      <div style={{ padding: '0 16px 28px' }}>
        <div className="jobmap"><MapView requests={[q]} selected={q.id} now={s.now} height={170} theme="light" initial="focus" compact legend={false} tags={false} /></div>
        <div className="row" style={{ gap: 10, marginTop: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontSize: 17, letterSpacing: '-.01em' }}>{q.address}</b>
            <div className="tiny muted" style={{ marginTop: 2 }}>{q.nearby ? `Near ${q.nearby}` : districtName(q.district)}</div>
          </div>
          {!closed && <button className="lbtn" onClick={() => {}}><Navigation size={15} />Directions</button>}
        </div>
        <div className="jobfacts">
          <span style={{ color: LV[p.level] }}><b>{LEVEL[p.level]}</b>priority</span>
          <span><b>{q.reports.length}</b>reports</span>
          <span><b>{q.upvotes}</b>votes</span>
          <span><b>{Math.max(1, Math.round((s.now - q.createdAt) / D))}d</b>waiting</span>
        </div>
        <div className="lcard ai">
          <div className="row tiny" style={{ gap: 6, fontWeight: 700 }}><AgentMark size="sm" />Why this is on your list</div>
          <p className="small" style={{ marginTop: 6, lineHeight: 1.5 }}>{[...p.factors].sort((a, b) => b.contrib - a.contrib).slice(0, 2).map(f => f.note).join('. ')}.</p>
        </div>

        <div className="lsec-h" style={{ marginTop: 16 }}><b>What residents said</b></div>
        {reps.slice(0, 3).map((r, i) => (
          <div key={r.id} className="row" style={{ gap: 10, padding: '8px 0', alignItems: 'flex-start' }}>
            <div style={{ width: 44, flex: 'none' }}><Photo c={q.category} seed={i} style={{ aspectRatio: '1', borderRadius: 9 }} /></div>
            <div className="small" style={{ lineHeight: 1.45 }}>{r.text}<div className="tiny muted" style={{ marginTop: 2 }}>{r.residentName} · {ago(r.at, s.now)}</div></div>
          </div>
        ))}

        <div className="lsec-h" style={{ marginTop: 16 }}><b>Close-out</b></div>
        {q.status === 'scheduled' && (
          <div className="lcard">
            <div className="row" style={{ gap: 10 }}><span className="stepic"><MapPin size={16} /></span><div style={{ flex: 1 }}><b className="small">Check in when you arrive</b><div className="tiny muted">Residents who reported it get “a crew is working on it now”.</div></div></div>
            <button className="lbtn primary block" style={{ marginTop: 12 }} onClick={() => crewCheckIn(q.id, `${crew.lead.replace('T.', 'Tom')} (${crew.name})`)}><MapPin size={16} />I'm on site</button>
          </div>
        )}
        {q.status === 'in_progress' && (
          <div className="lcard">
            <div className="tiny" style={{ color: '#C07A12', fontWeight: 700, marginBottom: 10 }}>● On site since {time(q.timeline.filter(t => /checked in/.test(t.text)).slice(-1)[0]?.at || s.now)}</div>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <Photo c={q.category} label="Before" style={{ aspectRatio: '1' }} />
              {shot ? <Photo src={after} c={q.category} label="After" style={{ aspectRatio: '1' }} /> : <button className="photodrop" style={{ aspectRatio: '1', minHeight: 0 }} onClick={() => setShot(true)}><Camera size={22} /><span>Take after photo</span></button>}
            </div>
            <label className="tiny muted" style={{ display: 'block', margin: '12px 0 6px', fontWeight: 650 }}>What you did</label>
            <textarea className="linput" style={{ minHeight: 64, resize: 'none' }} value={note} onChange={e => setNote(e.target.value)} />
            <button className="lbtn green block" style={{ marginTop: 12 }} disabled={!shot} onClick={() => crewClose(q.id, note, `${crew.lead.replace('T.', 'Tom')} (${crew.name})`)}><Check size={16} />{shot ? 'Close job and notify residents' : 'Add the after photo to close'}</button>
          </div>
        )}
        {closed && (
          <div className="confirmcard ok">
            <div className="row" style={{ gap: 8 }}><CheckCircle2 size={18} /><b>{q.status === 'closed' ? 'Resident confirmed the fix' : 'Closed. Waiting for a resident to confirm'}</b></div>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}><Photo c={q.category} label="Before" style={{ aspectRatio: '1' }} /><Photo src={after} c={q.category} label="After" style={{ aspectRatio: '1' }} /></div>
            <p className="tiny" style={{ marginTop: 10, lineHeight: 1.5 }}>{q.fixNote}</p>
          </div>
        )}
      </div>
    </>
  )
}

function CrewMap({ s, todo }) {
  return (
    <>
      <Head title="Today's jobs" sub={`${todo.length} stops`} />
      <div style={{ padding: '0 12px 16px' }}>
        <div className="jobmap"><MapView requests={todo} now={s.now} height={520} theme="light" compact legend={false} onSelect={id => navigate(`/crew/job/${id}`)} /></div>
        <p className="tiny muted" style={{ marginTop: 10, textAlign: 'center' }}>Tap a pin to open the job.</p>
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
            <div style={{ width: 54, flex: 'none' }}><Photo src={(EXTRA.fix?.[q.category] || EXTRA.crew).src} c={q.category} style={{ aspectRatio: '1', borderRadius: 11 }} /></div>
            <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 13 }}>{CATEGORIES[q.category].label}</b><div className="tiny muted">{q.address} · {ago(q.resolvedAt, s.now)}</div></div>
            <span className="resst" style={{ color: '#2E9B68', background: '#2E9B6818' }}>{q.status === 'closed' ? 'Confirmed' : 'Waiting'}</span>
          </div>
        ))}
        {!done.length && <div className="lcard tiny muted" style={{ textAlign: 'center', padding: 24 }}>Nothing closed yet.</div>}
      </div>
    </>
  )
}

// Right side panel: the same job, seen from the other two apps
function LiveLink({ s, q }) {
  if (!q) return null
  const msg = (s.inbox || []).find(m => m.reqId === q.id)
  const lastLog = s.audit.find(a => a.reqId === q.id && a.kind !== 'notify')
  return (
    <div className="col" style={{ gap: 12 }}>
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
    </div>
  )
}
