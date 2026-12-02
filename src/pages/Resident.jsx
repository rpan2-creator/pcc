import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Map as MapIcon, Plus, ListChecks, Inbox as InboxIcon, User, Image as ImageIcon, Pencil, Languages, Home as HomeIcon, HeartPulse, ChevronUp, ChevronDown, Camera, MapPin, ChevronLeft, Check, Sparkles, Bell, BellRing, Search, Clock3, ChevronRight, Snowflake, X, Phone, Mail, Wallet, Building2, HardHat, ArrowRight, Users } from 'lucide-react'
import { PhoneLayout } from '../components/Shell.jsx'
import MapView from '../components/MapView.jsx'
import { useStore, priorityOf, upvote, downvote, follow, submitReport, clearRun, etaOf, isOpen, confirmFix, healthOf, findDuplicate } from '../store.js'
import { EXTRA } from '../data/photos.js'
import { CATEGORIES, DEPARTMENTS, STREETS, DOMAINS, districtName, addressOnStreet } from '../data/city.js'
import { Photo, AgentMark, CatIcon, healthColor, Num, stateKey, resSay } from '../components/ui.jsx'
import { navigate, Link, usePath } from '../router.jsx'
import { ago, time, day } from '../format.js'
import { PRIYA_REPORT } from '../guide.js'
import { BUDGET } from './Health.jsx'

const HOME = (() => { const a = addressOnStreet('murray', 0.36); return { x: a.x, y: a.y } })()
const D = 864e5
const STEPS = [
  ['Received', 'The AI sorted it and checked for duplicates'],
  ['Scheduled', 'A crew and a date are set'],
  ['Crew on the way', 'You get a text when they leave'],
  ['Fixed', 'With the crew\'s after photo'],
  ['Please confirm', 'Your “It\'s fixed” closes it'],
]
const STEP_IX = { review: 0, new: 0, accepted: 0, scheduled: 1, blocked: 1, en_route: 2, in_progress: 2, resolved: 4, closed: 5, merged: 0 }
const RES_COLOR = { review: '#7A857F', new: '#7A857F', accepted: '#7A857F', scheduled: '#15171C', blocked: '#C4462C', en_route: '#C07A12', in_progress: '#C07A12', resolved: '#2E9B68', closed: '#2E9B68' }

const KEYWORDS = [
  [/pothole|hole in the road|crater/i, 'pothole'], [/sidewalk|curb|trip/i, 'sidewalk'], [/stop sign|sign (is )?(down|missing|bent)|street sign/i, 'sign'],
  [/traffic light|signal/i, 'signal'], [/street ?light|lamp|dark street/i, 'streetlight'], [/abandoned|parked|car .*(weeks|days)/i, 'vehicle'],
  [/leak|water main|burst|hydrant/i, 'leak'], [/flood|puddle|drain/i, 'flood'], [/sewer|smell|backup|manhole/i, 'sewer'],
  [/trash|garbage|recycling|pickup|bin/i, 'trash'], [/dump|mattress|couch|tires/i, 'dumping'], [/graffiti|tag|spray/i, 'graffiti'],
  [/tree|branch|limb/i, 'tree'], [/park|playground|bench|swing/i, 'park'], [/building|vacant|unsafe|collapse/i, 'building'],
  [/no heat|heating|cold apartment|radiator/i, 'heat'], [/noise|loud|music|party/i, 'noise'], [/rat|mice|rodent/i, 'rodent'], [/snow|ice|plow|slush/i, 'snow'],
]
const detect = t => (KEYWORDS.find(([re]) => re.test(t)) || [])[1] || null
const distM = q => Math.round(Math.hypot(q.x - HOME.x, q.y - HOME.y) * 4.2)

export default function Resident({ sub, id }) {
  const s = useStore()
  let screen
  if (sub === 'report') screen = <Report s={s} />
  else if (sub === 'issue') screen = <Issue s={s} id={id} />
  else if (sub === 'mine') screen = <Mine s={s} />
  else if (sub === 'alerts') screen = <Alerts s={s} />
  else if (sub === 'me') screen = <Me s={s} />
  else if (sub === 'city') screen = <City s={s} />
  else screen = <Home s={s} />
  const cur = sub === 'issue' ? s.requests.find(x => x.id === id) : null
  const left = (
    <>
      <h2>PCC for residents</h2>
      <p>Report it. Watch it get fixed.</p>
      <div className="feat3">
        <div><span><Camera size={18} /></span><b>Photo + one sentence</b><small>AI picks the type</small></div>
        <div><span><ChevronUp size={18} /></span><b>Vote, don't repeat</b><small>Duplicates merge</small></div>
        <div><span><BellRing size={18} /></span><b>Updates when it matters</b><small>Booked, on the way, fixed</small></div>
      </div>
    </>
  )
  const right = <div className="col" style={{ gap: 12 }}>{cur && <CitySees s={s} q={cur.status === 'merged' ? s.requests.find(x => x.id === cur.mergedInto) || cur : cur} />}<Inbox s={s} /></div>
  return <PhoneLayout role="resident" left={left} right={right} screenKey={sub + (id || '')} tabbar={<TabBar />}>{screen}</PhoneLayout>
}

// Side panel: the same request as city staff and the crew see it right now
function CitySees({ s, q }) {
  const p = priorityOf(q, s)
  const crew = s.crews.find(c => c.id === q.crew)
  const last = s.audit.find(a => a.reqId === q.id && a.kind !== 'notify')
  return (
    <div className="card hl">
      <div className="cardhead"><Building2 size={15} /><h3>What the city sees</h3><span className="right tiny muted">{q.id}</span></div>
      <div style={{ padding: '12px 16px 16px' }}>
        <div className="kvr"><span>Department</span><b>{DEPARTMENTS[q.dept].name}</b></div>
        <div className="kvr"><span>Priority</span><b>{p.level[0].toUpperCase() + p.level.slice(1)} · {p.score}</b></div>
        <div className="kvr"><span>Crew</span><b>{crew ? crew.name : 'Not booked yet'}</b></div>
        {last && <div className="tiny dim" style={{ marginTop: 10, lineHeight: 1.5 }}>Latest: {last.text}</div>}
        <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <Link to={`/ops/requests/${q.id}`} className="btn sm"><Building2 size={13} />Staff view</Link>
          {crew && <Link to={`/crew/job/${q.id}`} className="btn sm"><HardHat size={13} />Crew view</Link>}
        </div>
      </div>
    </div>
  )
}

function TabBar() {
  const path = usePath()
  const unread = useStore(s => (s.inbox || []).filter(m => s.now - m.at < 6 * 36e5).length)
  const tabs = [['/resident', 'Nearby', MapIcon], ['/resident/mine', 'Mine', InboxIcon], ['/resident/report', 'Report', Plus], ['/resident/alerts', 'Updates', Bell, unread], ['/resident/me', 'Me', User]]
  return (
    <nav className="tabbar five">
      {tabs.map(([to, l, I, n]) => {
        const on = to === '/resident' ? path === to || path.startsWith('/resident/issue') : path.startsWith(to) || (to === '/resident/me' && path.startsWith('/resident/city'))
        if (to === '/resident/report') return <Link key={to} to={to} className={`fab ${on ? 'on' : ''}`} aria-label="Report a problem"><span><Plus size={24} strokeWidth={2.6} /></span></Link>
        return <Link key={to} to={to} className={on ? 'on' : ''}><span style={{ position: 'relative' }}><I size={21} strokeWidth={on ? 2.4 : 1.9} />{n > 0 && <i className="tbn">{n}</i>}</span>{l}</Link>
      })}
    </nav>
  )
}

function Inbox({ s }) {
  const msgs = (s.inbox || []).slice(0, 6)
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <div className="cardhead"><BellRing size={15} color="var(--blue)" /><h3>Priya's notifications</h3><span className="right tiny muted">text + push</span></div>
      {msgs.map((m, i) => (
        <Link key={m.id} to={`/resident/issue/${m.reqId}`} className="notif rowin" style={{ animationDelay: `${i * 40}ms` }}>
          <div className="row tiny muted" style={{ gap: 6, marginBottom: 4 }}><AgentMark size="sm" />PCC Pittsburgh · {ago(m.at, s.now)}</div>
          <div className="small" style={{ lineHeight: 1.5, color: 'var(--tx2)' }}>{m.text}</div>
        </Link>
      ))}
      {!msgs.length && <div className="empty small">No messages yet</div>}
    </div>
  )
}

function AppHeader({ title, back, right }) {
  return (
    <div className="apphead">
      {back ? <Link to={back} className="iconbtn"><ChevronLeft size={22} /></Link> : <span style={{ width: 8 }} />}
      <b style={{ flex: 1 }}>{title}</b>
      {right}
    </div>
  )
}

function Vote({ q, s }) {
  const up = s.upvoted.includes(q.id), down = s.downvoted.includes(q.id)
  const net = q.upvotes - (q.downvotes || 0)
  return (
    <div className="vote" onClick={e => e.stopPropagation()}>
      <button className={`up ${up ? 'on' : ''}`} aria-label="Upvote: this matters to me" onClick={() => upvote(q.id)}><ChevronUp size={17} strokeWidth={2.6} /></button>
      <b key={net} className="bump" style={{ color: up ? '#15171C' : down ? '#C4462C' : '#15171C' }}>{net}</b>
      <button className={`down ${down ? 'on' : ''}`} aria-label="Downvote: not a real problem" onClick={() => downvote(q.id)}><ChevronDown size={17} strokeWidth={2.6} /></button>
    </div>
  )
}

function ResStatus({ q }) { const k = stateKey(q); return <span key={k} className="resst" style={{ color: RES_COLOR[k], background: RES_COLOR[k] + '18' }}>{resSay(q)}</span> }

function IssueRow({ q, s, i = 0 }) {
  return (
    <div className="issuerow rowin" style={{ animationDelay: `${i * 35}ms` }} onClick={() => navigate(`/resident/issue/${q.id}`)}>
      <div style={{ width: 58, flex: 'none' }}><Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ aspectRatio: '1', borderRadius: 11 }} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row" style={{ gap: 6 }}><CatIcon c={q.category} size={18} /><b style={{ fontSize: 13.5 }}>{CATEGORIES[q.category].label}</b></div>
        <div className="tiny muted" style={{ margin: '3px 0 5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{q.address} · {distM(q)} m</div>
        <div className="row" style={{ gap: 6 }}><ResStatus q={q} /><span className="tiny muted">{etaOf(q, s).text}</span></div>
      </div>
      <Vote q={q} s={s} />
    </div>
  )
}

function Home({ s }) {
  const [dom, setDom] = useState('all')
  const [qq, setQ] = useState('')
  const near = s.requests.filter(q => isOpen(q) && q.status !== 'review').filter(q => dom === 'all' || CATEGORIES[q.category].domain === dom)
    .filter(q => !qq || (q.address + CATEGORIES[q.category].label).toLowerCase().includes(qq.toLowerCase()))
    .sort((a, b) => (distM(a) - (a.upvotes - (a.downvotes || 0)) * 6) - (distM(b) - (b.upvotes - (b.downvotes || 0)) * 6))
  const elmSnow = s.storm && s.requests.find(q => q.category === 'snow' && q.street === 'murray' && isOpen(q))
  return (
    <>
      <div className="apphead"><span style={{ width: 8 }} /><div style={{ flex: 1 }}><div className="tiny muted">Good morning, Priya</div><b>Around 1923 Murray Ave</b></div><Link to="/resident/alerts" className="iconbtn" aria-label="Updates"><Bell size={20} /></Link></div>
      <div style={{ padding: '0 14px 110px' }}>
        <Link to="/resident/report" className="reportcta"><span className="ic"><Camera size={20} /></span><span><b>Report a problem</b><small>A photo and a sentence. The AI does the rest.</small></span><ChevronRight size={18} /></Link>
        {elmSnow && (
          <Link to={`/resident/issue/${elmSnow.id}`} className="snowbanner"><Snowflake size={18} /><span style={{ flex: 1 }}><b>Snow emergency</b><small>Murray Ave is expected to be plowed {etaOf(elmSnow, s).text.toLowerCase()}</small></span><ChevronRight size={16} /></Link>
        )}
        <div className="lsearch"><Search size={15} /><input placeholder="Search a street or problem" value={qq} onChange={e => setQ(e.target.value)} /></div>
        <div className="lcard" style={{ overflow: 'hidden', marginTop: 10, padding: 0 }}>
          <MapView requests={near.slice(0, 40)} theme="light" height={380} compact legend={false} tags={false} now={s.now} onSelect={id => navigate(`/resident/issue/${id}`)} home={HOME} initial="home" />
        </div>
        <div className="fchips">
          <button className={`fchip ${dom === 'all' ? 'on' : ''}`} onClick={() => setDom('all')}>All</button>
          {Object.entries(DOMAINS).map(([k, d]) => <button key={k} className={`fchip ${dom === k ? 'on' : ''}`} onClick={() => setDom(k)}>{d.label.split(' & ')[0]}</button>)}
        </div>
        <div className="row" style={{ margin: '6px 4px 10px' }}><b style={{ fontSize: 15 }}>Nearby</b><span className="tiny muted" style={{ marginLeft: 6 }}>{near.length} open</span><span className="spacer" /><span className="votehint"><ChevronUp size={12} strokeWidth={3} />Same problem? Vote</span></div>
        {near.slice(0, 12).map((q, i) => <IssueRow key={q.id} q={q} s={s} i={i} />)}
      </div>
    </>
  )
}

// Report in three screens: photo, confirm what the AI understood, send (outline 6.2).
function Report({ s }) {
  const guided = s.guided === 0
  const [step, setStep] = useState(guided ? 1 : 0)
  const [photo, setPhoto] = useState(guided)
  const [reading, setReading] = useState(false)
  const [cat, setCat] = useState(guided ? 'pothole' : null)
  const [street, setStreet] = useState('murray')
  const [text, setText] = useState(guided ? PRIYA_REPORT.text : '')
  const [all, setAll] = useState(false)
  const [sent, setSent] = useState(false)
  const run = s.running
  useEffect(() => { if (!reading) return; const t = setTimeout(() => { setReading(false); setCat(c => c || 'pothole'); setStep(1) }, 1400); return () => clearTimeout(t) }, [reading])
  if (run && (sent || !run.finished || guided)) return <Thinking s={s} run={run} />
  const t = street === 'murray' ? PRIYA_REPORT.t : 0.5
  const A = addressOnStreet(street, t)
  const dup = cat && findDuplicate(cat, street, t, s)
  const cats = Object.keys(CATEGORIES)
  const shown = all ? cats : cats.slice(0, 8).includes(cat) || !cat ? cats.slice(0, 8) : [...cats.slice(0, 7), cat]
  const send = async () => {
    setSent(true)
    const r = await submitReport({ category: cat, street, t, text: text.trim() || `${CATEGORIES[cat].label} at ${A.address}`, photo })
    if (r) setTimeout(() => { clearRun(); navigate(`/resident/issue/${r.reqId}`) }, 2200)
  }
  const Dots = () => <div className="rsteps">{['Photo', 'Check', 'Send'].map((l, i) => <span key={l} className={i < step ? 'done' : i === step ? 'cur' : ''}><i>{i < step ? <Check size={10} strokeWidth={3.4} /> : i + 1}</i>{l}</span>)}</div>
  if (step === 0) return (
    <>
      <AppHeader title="Report a problem" back="/resident" />
      <Dots />
      <div style={{ padding: '0 16px 110px' }} className="col">
        <div className={`camframe ${reading ? 'reading' : ''}`}>
          {photo ? <Photo c="pothole" style={{ width: '100%', height: '100%', borderRadius: 0, aspectRatio: 'auto' }} /> : <div className="viewfinder"><i /><i /><i /><i /><span>Point at the problem</span></div>}
          {reading && <div className="aiscan"><AgentMark size="sm" busy />Reading the photo…</div>}
        </div>
        <button className="shutter" aria-label="Take photo" disabled={reading} onClick={() => { setPhoto(true); setReading(true) }}><i /></button>
        <button className="lbtn block" style={{ marginTop: 6 }} disabled={reading} onClick={() => { setPhoto(true); setReading(true) }}><ImageIcon size={15} />Choose from library</button>
        <button className="linkbtn" style={{ alignSelf: 'center', marginTop: 8 }} onClick={() => { setPhoto(false); setStep(1) }}>No photo? Skip</button>
      </div>
    </>
  )
  if (step === 1) return (
    <>
      <AppHeader title="Is this right?" back="/resident" />
      <Dots />
      <div style={{ padding: '0 16px 110px' }} className="col">
        {photo && <Photo c={cat || 'pothole'} style={{ width: '100%', borderRadius: 18, aspectRatio: '16/10' }} label="Your photo" />}
        <div className="aicard">
          <div className="row tiny" style={{ gap: 6, fontWeight: 700 }}><AgentMark size="sm" />The AI understood</div>
          <div className="aic-l">{cat ? <>Looks like a <b>{CATEGORIES[cat].label.toLowerCase()}</b> near <b>{A.address}</b></> : <>Pick the type of problem below.</>}</div>
        </div>
        {dup && (
          <div className="dupcard">
            <span className="dc-n"><Users size={15} />{dup.reports.length}</span>
            <div style={{ flex: 1 }}><b>{dup.reports.length} neighbors already reported this</b><small>Your report joins theirs as a vote, so it moves faster.</small></div>
          </div>
        )}
        <div className="lfield" style={{ marginTop: 14 }}>
          <label>Type</label>
          <div className="catgrid">{shown.map(k => <button key={k} className={`catbtn ${cat === k ? 'on' : ''}`} onClick={() => setCat(k)}><CatIcon c={k} size={30} />{CATEGORIES[k].label}</button>)}</div>
          {!all && <button className="linkbtn" onClick={() => setAll(true)}>Show all 19 types</button>}
        </div>
        <div className="lfield" style={{ marginTop: 10 }}>
          <label>Where</label>
          <div className="lcard" style={{ padding: 0, overflow: 'hidden' }}><MapView requests={dup ? [dup] : []} theme="light" height={150} compact legend={false} tags={false} interactive={false} now={s.now} initial="home" home={{ x: A.x, y: A.y }} /></div>
          <div className="linput row" style={{ gap: 8, padding: '0 12px', marginTop: 8 }}><MapPin size={16} color="#15171C" /><select style={{ border: 0, outline: 'none', background: 'transparent', flex: 1, height: 42 }} value={street} onChange={e => setStreet(e.target.value)} aria-label="Move the pin">{STREETS.map(st => <option key={st.id} value={st.id}>{st.id === 'murray' ? '1923 Murray Ave (you are here)' : st.name}</option>)}</select></div>
        </div>
        <button className="lbtn primary" style={{ marginTop: 18, height: 50, fontSize: 15 }} disabled={!cat} onClick={() => setStep(2)}>{dup ? 'Join their report' : 'Looks right'}<ArrowRight size={16} /></button>
      </div>
    </>
  )
  return (
    <>
      <AppHeader title="Send" back="/resident" />
      <Dots />
      <div style={{ padding: '0 16px 110px' }} className="col">
        <div className="sumrow"><CatIcon c={cat} size={36} /><div style={{ flex: 1 }}><b>{CATEGORIES[cat].label}</b><small>{A.address}{dup ? ` · joins ${dup.id}` : ''}</small></div><button className="linkbtn" onClick={() => setStep(1)}><Pencil size={13} />Edit</button></div>
        <div className="lfield" style={{ marginTop: 14 }}>
          <label>Anything the crew should know? <span className="muted">(optional)</span></label>
          <textarea className="linput" rows={3} placeholder="For example: it's right by the bus stop" value={text} onChange={e => setText(e.target.value)} />
        </div>
        <button className="lbtn primary" style={{ marginTop: 18, height: 50, fontSize: 15 }} onClick={send}>Send report</button>
        <p className="tiny muted" style={{ marginTop: 10, textAlign: 'center' }}>Your name and phone stay private. Only the city sees them.</p>
      </div>
    </>
  )
}

function Thinking({ s, run }) {
  const res = run.result
  return (
    <>
      <AppHeader title={res ? 'Report received' : 'Sending…'} />
      <div style={{ padding: '6px 16px 110px' }}>
        <div className="bubble me">{run.text}</div>
        <div className="row tiny muted" style={{ gap: 6, margin: '16px 0 8px' }}><AgentMark size="sm" busy={!res} />PCC assistant {res ? '' : 'is working…'}</div>
        <div className="bubble bot">
          {run.steps.map((st, i) => {
            const cur = !st.done && (i === 0 || run.steps[i - 1].done)
            return (
              <div key={i} className={`step ${st.done ? 'done' : cur ? 'cur' : 'wait'}`}>
                <span className="b">{st.done && <Check size={11} strokeWidth={3} />}</span>
                <div><div style={{ fontWeight: 600 }}>{st.label}</div>{st.done && <div className="d">{st.detail}</div>}</div>
              </div>
            )
          })}
        </div>
        {res && (
          <>
            <div className="bubble bot" style={{ marginTop: 10 }}>
              {res.kind === 'merged'
                ? <>Thanks, Priya. <b>{res.count - 1} neighbors</b> already reported this, so I added your report and your vote to <b>{res.reqId}</b> instead of opening a duplicate.</>
                : <>Thanks, Priya. I opened <b>{res.reqId}</b> and sent it to the team that handles it.</>}
            </div>
            <div className="etacard"><div className="row" style={{ gap: 8 }}><Clock3 size={16} /><b>{res.eta.text}</b></div><p>{res.eta.reason}</p></div>
            <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} onClick={() => { clearRun(); navigate(`/resident/issue/${res.reqId}`) }}>See progress<ArrowRight size={15} /></button>
          </>
        )}
      </div>
    </>
  )
}

function Issue({ s, id }) {
  const [fx, setFx] = useState(false)
  useEffect(() => { const f = () => { setFx(true); setTimeout(() => setFx(false), 1600) }; addEventListener('pcc-closed', f); return () => removeEventListener('pcc-closed', f) }, [])
  const q0 = s.requests.find(x => x.id === id)
  if (!q0) return <><AppHeader title="Issue" back="/resident" /><div className="empty">Not found</div></>
  const q = q0.status === 'merged' ? s.requests.find(x => x.id === q0.mergedInto) || q0 : q0
  const eta = etaOf(q, s)
  const ix = STEP_IX[stateKey(q)]
  const fol = s.following.includes(q.id)
  const msgs = (s.inbox || []).filter(m => m.reqId === q.id)
  return (
    <>
      <AppHeader title={q.id} back="/resident" right={<button className="iconbtn" onClick={() => follow(q.id)} title={fol ? 'Stop following' : 'Follow'}>{fol ? <BellRing size={20} color="#15171C" /> : <Bell size={20} />}</button>} />
      <div style={{ padding: '0 16px 110px' }}>
        {q.afterPhoto ? (
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}><Photo c={q.category} label="Before" style={{ borderRadius: 14 }} /><Photo src={(EXTRA.fix?.[q.category] || EXTRA.crew).src} c={q.category} label="After" style={{ borderRadius: 14 }} /></div>
        ) : <Photo c={q.category} style={{ borderRadius: 16 }} />}
        <div className="row" style={{ gap: 12, marginTop: 14, alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <div className="row" style={{ gap: 7 }}><CatIcon c={q.category} size={24} /><h2 style={{ fontSize: 19, fontWeight: 750, letterSpacing: '-0.01em' }}>{CATEGORIES[q.category].label}</h2></div>
            <div className="small muted" style={{ marginTop: 4 }}>{q.address} · {districtName(q.district)}</div>
            <div className="tiny muted" style={{ marginTop: 2 }}>{q.reports.length} reports · first {ago(q.createdAt, s.now)}</div>
          </div>
          <Vote q={q} s={s} />
        </div>
        {q.status === 'resolved' && (
          <div className="confirmcard">
            <b>The crew says this is fixed. Is it?</b>
            <p>{q.fixNote}</p>
            <div className="row" style={{ gap: 8, marginTop: 12 }}>
              <button className="lbtn primary green" style={{ flex: 1 }} onClick={() => { confirmFix(q.id, true); window.dispatchEvent(new Event('pcc-closed')) }}><Check size={15} />It's fixed</button>
              <button className="lbtn" style={{ flex: 1 }} onClick={() => confirmFix(q.id, false)}><X size={15} />Still a problem</button>
            </div>
          </div>
        )}
        {q.status === 'closed' && <div className="confirmcard ok"><b>Fixed and confirmed</b><p>Closed {((q.closedAt - q.createdAt) / D).toFixed(1)} days after the first report. The city target is {CATEGORIES[q.category].target} days.</p></div>}
        {!['resolved', 'closed'].includes(q.status) && (
          <div className="etacard">
            <div className="tiny" style={{ opacity: .8, fontWeight: 650 }}>Expected fix</div>
            <div className="row" style={{ gap: 8, marginTop: 2 }}><Clock3 size={17} /><b>{eta.text}</b></div>
            <p>{eta.reason}</p>
          </div>
        )}
        {q.crew && ['scheduled', 'in_progress'].includes(q.status) && (
          <div className="lcard row" style={{ gap: 10, marginTop: 10 }}>
            <span className="stepic" style={q.status === 'in_progress' ? { background: '#FFF4E0', color: '#C07A12' } : undefined}><HardHat size={16} /></span>
            <div style={{ flex: 1 }}><b className="small">{q.status === 'in_progress' ? 'A crew is on site now' : 'A crew is booked'}</b><div className="tiny muted">{s.crews.find(c => c.id === q.crew)?.name} · you'll get a photo when it's done</div></div>
          </div>
        )}
        <div className="stepper">
          {STEPS.map(([l, sub], i) => (
            <div key={l} className={`s ${i < ix ? 'done' : i === ix ? 'cur' : ''}`}><span className="b">{i < ix && <Check size={12} strokeWidth={3} />}</span><div><b>{l}</b><small>{sub}</small></div></div>
          ))}
        </div>
        {msgs.length > 0 && <>
          <div className="tiny muted" style={{ fontWeight: 700, margin: '6px 4px 8px' }}>From the city</div>
          {msgs.map(m => <div key={m.id} className="bubble bot" style={{ marginBottom: 8 }}><div className="tiny muted row" style={{ marginBottom: 3, gap: 5 }}>{!m.from || m.from === 'PCC assistant' ? <><AgentMark size="sm" />PCC assistant (AI)</> : <><Building2 size={11} />{m.from}, City of Pittsburgh</>} · {day(m.at)}, {time(m.at)}</div>{m.text}</div>)}
        </>}
        {fx && document.querySelector('.screen') && createPortal(<div className="donefx" aria-live="polite"><span><Check size={34} strokeWidth={3} /></span><b>Thanks, Priya. It's closed.</b></div>, document.querySelector('.screen'))}
        <div className="tiny muted" style={{ fontWeight: 700, margin: '14px 4px 8px' }}>Location</div>
        <div className="lcard" style={{ padding: 0, overflow: 'hidden' }}><MapView requests={[q]} selected={q.id} theme="light" height={160} compact legend={false} tags={false} interactive={false} now={s.now} initial="focus" home={HOME} /></div>
      </div>
    </>
  )
}

function Alerts({ s }) {
  const msgs = s.inbox || []
  return (
    <>
      <AppHeader title="Updates" />
      <div style={{ padding: '0 14px 110px' }}>
        <p className="tiny muted" style={{ margin: '0 4px 10px' }}>The city texts you at four moments: scheduled, crew on the way, fixed, and if the date changes.</p>
        {msgs.map((m, i) => {
          const q = s.requests.find(x => x.id === m.reqId)
          return (
            <div key={m.id} className="alertrow rowin" style={{ animationDelay: `${i * 30}ms` }} onClick={() => navigate(`/resident/issue/${m.reqId}`)}>
              {q ? <CatIcon c={q.category} size={34} /> : <AgentMark />}
              <div style={{ flex: 1, minWidth: 0 }}><div className="row tiny muted" style={{ gap: 6 }}><b style={{ color: '#15171C' }}>{!m.from || m.from === 'PCC assistant' ? 'PCC assistant' : m.from}</b><span className="spacer" />{ago(m.at, s.now)}</div><div className="small" style={{ marginTop: 3, lineHeight: 1.45 }}>{m.text}</div></div>
            </div>
          )
        })}
        {!msgs.length && <div className="lcard tiny muted" style={{ textAlign: 'center', padding: 24 }}>No updates yet.</div>}
      </div>
    </>
  )
}

function Me({ s }) {
  const [ch, setCh] = useState({ push: true, text: true, email: false })
  const [lang, setLang] = useState('English')
  const h = healthOf(s)
  return (
    <>
      <AppHeader title="Me" />
      <div style={{ padding: '0 14px 110px' }}>
        <div className="lcard row" style={{ gap: 12, padding: 14 }}><span className="avatar me lg" style={{ background: '#0A66D8', color: '#fff' }}>PS</span><div style={{ flex: 1 }}><b>Priya Shah</b><div className="tiny muted">Squirrel Hill</div></div></div>
        <div className="tiny muted" style={{ fontWeight: 700, margin: '16px 4px 8px' }}>Home address</div>
        <div className="lcard row" style={{ gap: 10, padding: 14 }}><HomeIcon size={17} /><span style={{ flex: 1 }} className="small">1923 Murray Ave, Pittsburgh, PA 15217</span><Pencil size={14} color="#8A8F98" /></div>
        <div className="tiny muted" style={{ fontWeight: 700, margin: '16px 4px 8px' }}>How the city reaches you</div>
        <div className="lcard" style={{ padding: '4px 14px' }}>
          {[['push', 'Push notification', Bell], ['text', 'Text message', Phone], ['email', 'Email', Mail]].map(([k, l, I]) => (
            <div key={k} className="row setrow"><I size={16} /><span style={{ flex: 1 }}>{l}</span><button className={`toggle light ${ch[k] ? 'on' : ''}`} aria-pressed={ch[k]} aria-label={l} onClick={() => setCh(x => ({ ...x, [k]: !x[k] }))}><i /></button></div>
          ))}
        </div>
        <div className="tiny muted" style={{ fontWeight: 700, margin: '16px 4px 8px' }}>Language</div>
        <div className="lcard row" style={{ gap: 10, padding: '0 14px' }}><Languages size={16} /><select value={lang} onChange={e => setLang(e.target.value)} style={{ border: 0, background: 'transparent', flex: 1, height: 46, outline: 'none' }} aria-label="Language">{['English', 'Español', '中文', 'العربية', 'Français', 'Nepali'].map(x => <option key={x}>{x}</option>)}</select></div>
        <Link to="/resident/city" className="lcard row" style={{ gap: 12, padding: 14, marginTop: 16 }}><HeartPulse size={18} /><span style={{ flex: 1 }}><b className="small">How Pittsburgh is doing</b><div className="tiny muted">City health {h.index} / 100</div></span><ChevronRight size={16} color="#8A8F98" /></Link>
      </div>
    </>
  )
}

function Mine({ s }) {
  const mine = s.requests.filter(q => q.status !== 'merged' && s.reports.some(r => r.reqId === q.id && r.residentId === s.priya))
  const fol = s.requests.filter(q => q.status !== 'merged' && s.following.includes(q.id) && !mine.includes(q))
  return (
    <>
      <AppHeader title="Mine" />
      <div style={{ padding: '0 14px 110px' }}>
        <div className="tiny muted" style={{ fontWeight: 700, margin: '4px 4px 8px' }}>Reported by you · {mine.length}</div>
        {mine.map((q, i) => <IssueRow key={q.id} q={q} s={s} i={i} />)}
        {!mine.length && <div className="lcard" style={{ padding: 16, textAlign: 'center' }} ><div className="small muted">Nothing yet.</div><Link to="/resident/report" className="lbtn primary" style={{ marginTop: 10 }}>Report a problem</Link></div>}
        <div className="tiny muted" style={{ fontWeight: 700, margin: '18px 4px 8px' }}>Following · {fol.length}</div>
        {fol.map((q, i) => <IssueRow key={q.id} q={q} s={s} i={i} />)}
      </div>
    </>
  )
}

function City({ s }) {
  const h = healthOf(s)
  const closed = s.requests.filter(q => q.status === 'closed' && q.closedAt)
  const r = 54, c = 2 * Math.PI * r
  return (
    <>
      <AppHeader title="How Pittsburgh is doing" back="/resident/me" />
      <div style={{ padding: '0 14px 110px' }}>
        <div className="lcard" style={{ padding: 18, display: 'flex', gap: 16, alignItems: 'center' }}>
          <svg width="128" height="128" style={{ transform: 'rotate(-90deg)', flex: 'none' }}>
            <circle cx="64" cy="64" r={r} fill="none" stroke="#E8ECE9" strokeWidth="11" />
            <circle className="ringarc" cx="64" cy="64" r={r} fill="none" stroke={h.index >= 65 ? '#121419' : h.index >= 50 ? '#C77700' : '#D93025'} strokeWidth="11" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - h.index / 100)} />
          </svg>
          <div><div className="tiny muted" style={{ fontWeight: 700 }}>City health index</div><b style={{ fontSize: 40, letterSpacing: '-.04em', lineHeight: 1 }}><Num value={h.index} /></b><span className="muted"> / 100</span><p className="tiny muted" style={{ marginTop: 6, lineHeight: 1.45 }}>Updated live from every open request. Goes up when problems get fixed on time.</p></div>
        </div>
        <div className="tiny muted" style={{ fontWeight: 700, margin: '16px 4px 8px' }}>By service</div>
        <div className="lcard" style={{ padding: '6px 14px' }}>
          {h.domains.map(d => (
            <div key={d.key} style={{ padding: '9px 0', borderBottom: '1px solid #EEF1EE' }}>
              <div className="row" style={{ fontSize: 13, marginBottom: 6 }}><span style={{ flex: 1, fontWeight: 600 }}>{d.label}</span><span className="tiny muted" style={{ marginRight: 8 }}>{d.open} open</span><b>{d.score}</b></div>
              <div style={{ height: 6, borderRadius: 9, background: '#EDF0EE', overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${d.score}%`, background: '#121419', borderRadius: 9, transition: 'width 1s' }} /></div>
            </div>
          ))}
        </div>
        <div className="tiny muted row" style={{ fontWeight: 700, margin: '16px 4px 8px', gap: 5 }}><Wallet size={12} />Where the money goes this year</div>
        <div className="lcard" style={{ padding: '6px 14px' }}>
          {BUDGET.map(b => (
            <div key={b.key} className="row" style={{ padding: '8px 0', borderBottom: '1px solid #EEF1EE', fontSize: 13 }}>
              <span style={{ flex: 1 }}>{DOMAINS[b.key].label}</span><b>${b.spent.toFixed(1)}M</b><span className="tiny muted" style={{ width: 62, textAlign: 'right' }}>of ${b.budget.toFixed(1)}M</span>
            </div>
          ))}
          <div className="tiny muted" style={{ padding: '8px 0' }}>Illustrative figures for a fictional city.</div>
        </div>
        <div className="tiny muted" style={{ textAlign: 'center', marginTop: 14 }}>{closed.length} problems fixed and confirmed by residents recently</div>
      </div>
    </>
  )
}
