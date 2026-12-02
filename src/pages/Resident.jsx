import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Map as MapIcon, Plus, Inbox as InboxIcon, User, Pencil, Languages, Home as HomeIcon, HeartPulse, ChevronUp, Camera as CameraIcon, MapPin, ChevronLeft, Check, Bell, BellRing, Search, Clock3, ChevronRight, Snowflake, X, Phone, Mail, Wallet, Building2, HardHat, ArrowRight, Users, ImagePlus, ShieldCheck, Eye, Type, Trash2, Info, Navigation, MessageSquarePlus, Sparkles, Hash, CircleCheck, Accessibility } from 'lucide-react'
import { PhoneLayout } from '../components/Shell.jsx'
import MapView from '../components/MapView.jsx'
import Camera, { ShotCheck, shotSrc } from '../components/Camera.jsx'
import { useStore, priorityOf, upvote, downvote, follow, submitReport, clearRun, etaOf, isOpen, confirmFix, healthOf, findDuplicate, ownerOf, timesOf, addInfo, rateFix, deptQueue } from '../store.js'
import { EXTRA } from '../data/photos.js'
import { CATEGORIES, DEPARTMENTS, DOMAINS, districtName, addressOnStreet, nearestAddress, toLL } from '../data/city.js'
import { Photo, AgentMark, CatIcon, Num, stateKey, resSay } from '../components/ui.jsx'
import { navigate, Link, usePath } from '../router.jsx'
import { ago, time, day } from '../format.js'
import { PRIYA_REPORT } from '../guide.js'
import { BUDGET } from './Health.jsx'
import { crewPos } from '../crews.js'
import { useLang, setLang, LANGS, tr } from '../lang.js'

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
const RES_COLOR = { review: '#6B7A73', new: '#6B7A73', accepted: '#4D8497', scheduled: '#28352E', blocked: '#C4462C', en_route: '#B2762C', in_progress: '#B2762C', resolved: '#1E8A57', closed: '#1E8A57' }
const distM = q => Math.round(Math.hypot(q.x - HOME.x, q.y - HOME.y) * 4.2)
// what happens next, for a resident, in one line (R9)
const nextFor = (q, s) => {
  const k = stateKey(q)
  if (q.needInfo) return 'The city asked you a question'
  if (k === 'review') return 'The city is picking the team'
  if (['new', 'accepted'].includes(k)) return `Waiting for a crew date · promised by ${timesOf(q, s).dueText}`
  if (k === 'scheduled') return `Crew booked · ${timesOf(q, s).etaText}`
  if (k === 'blocked') return 'New date coming; the crew found a bigger problem'
  if (k === 'en_route') return 'Crew on the way now'
  if (k === 'in_progress') return 'Crew on site now'
  if (k === 'resolved') return 'Check the photo and confirm the fix'
  return 'Closed'
}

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
        <div><span><CameraIcon size={18} /></span><b>Photo + one sentence</b><small>The AI reads it and asks if anything is missing</small></div>
        <div><span><ChevronUp size={18} /></span><b>“Me too”, not a repeat</b><small>Duplicates become votes</small></div>
        <div><span><BellRing size={18} /></span><b>Updates in your language</b><small>Received, scheduled, on the way, fixed</small></div>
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
  const own = ownerOf(q)
  return (
    <div className="card hl">
      <div className="cardhead"><Building2 size={15} /><h3>What the city sees</h3><span className="right tiny muted">{q.id}</span></div>
      <div style={{ padding: '12px 16px 16px' }}>
        <div className="kvr"><span>Department</span><b style={own.confirmed ? null : { color: 'var(--amber)' }}>{own.text}</b></div>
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
  const lang = useLang()
  const msgs = (s.inbox || []).slice(0, 6)
  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <div className="cardhead"><BellRing size={15} color="var(--res)" /><h3>Priya's notifications</h3><span className="right tiny muted">text + push · {lang}</span></div>
      {msgs.map((m, i) => (
        <Link key={m.id} to={`/resident/issue/${m.reqId}`} className="notif rowin" style={{ animationDelay: `${i * 40}ms` }}>
          <div className="row tiny muted" style={{ gap: 6, marginBottom: 4 }}><AgentMark size="sm" />PCC Pittsburgh · {ago(m.at, s.now)}</div>
          <div className="small" style={{ lineHeight: 1.5, color: 'var(--tx2)' }}>{tr(m.text, lang).text}</div>
        </Link>
      ))}
      {!msgs.length && <div className="empty small">No messages yet</div>}
    </div>
  )
}

function AppHeader({ title, back, right, sub }) {
  return (
    <div className="apphead">
      {back ? <Link to={back} className="iconbtn" aria-label="Back"><ChevronLeft size={22} /></Link> : <span style={{ width: 8 }} />}
      <div style={{ flex: 1, minWidth: 0 }}><b>{title}</b>{sub && <div className="tiny muted" style={{ fontWeight: 500 }}>{sub}</div>}</div>
      {right}
    </div>
  )
}

// R8: "Me too" adds your vote (the number bumps); Follow sends you its updates.
function MeToo({ q, s, compact }) {
  const up = s.upvoted.includes(q.id)
  const fol = s.following.includes(q.id)
  const net = q.upvotes - (q.downvotes || 0)
  return (
    <div className={`metoo ${compact ? 'compact' : ''}`} onClick={e => e.stopPropagation()}>
      <button className={`mt ${up ? 'on' : ''}`} aria-pressed={up} aria-label="Me too: this matters to me" onClick={() => upvote(q.id)}><ChevronUp size={15} strokeWidth={2.8} /><span>Me too</span><b key={net} className="bump">{net}</b></button>
      {!compact && <button className={`fl ${fol ? 'on' : ''}`} aria-pressed={fol} onClick={() => follow(q.id)}>{fol ? <BellRing size={14} /> : <Bell size={14} />}{fol ? 'Following' : 'Follow'}</button>}
    </div>
  )
}

function ResStatus({ q }) { const k = stateKey(q); return <span key={k} className="resst" style={{ color: RES_COLOR[k], background: RES_COLOR[k] + '18' }}>{resSay(q)}</span> }

function IssueRow({ q, s, i = 0, next }) {
  return (
    <div className="issuerow rowin" style={{ animationDelay: `${i * 35}ms` }} onClick={() => navigate(`/resident/issue/${q.id}`)}>
      <div style={{ width: 58, flex: 'none' }}><Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ aspectRatio: '1', borderRadius: 13 }} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row" style={{ gap: 6 }}><b style={{ fontSize: 13.5 }}>{CATEGORIES[q.category].label}</b>{q.needInfo && <span className="dotnew" />}</div>
        <div className="tiny muted" style={{ margin: '2px 0 5px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{q.address} · {distM(q)} m</div>
        <div className="row" style={{ gap: 6 }}><ResStatus q={q} />{next ? <span className="tiny muted ell">{nextFor(q, s)}</span> : null}</div>
      </div>
      {!next && <MeToo q={q} s={s} compact />}
      {next && <ChevronRight size={16} color="#8B938C" />}
    </div>
  )
}

function Home({ s }) {
  const [dom, setDom] = useState('all')
  const [qq, setQ] = useState('')
  const [fixed, setFixed] = useState(true)
  const near = s.requests.filter(q => isOpen(q) && q.status !== 'review').filter(q => dom === 'all' || CATEGORIES[q.category].domain === dom)
    .filter(q => !qq || (q.address + CATEGORIES[q.category].label).toLowerCase().includes(qq.toLowerCase()))
    .sort((a, b) => (distM(a) - (a.upvotes - (a.downvotes || 0)) * 6) - (distM(b) - (b.upvotes - (b.downvotes || 0)) * 6))
  const done = s.requests.filter(q => ['resolved', 'closed'].includes(q.status) && distM(q) < 1800)
  const elmSnow = s.storm && s.requests.find(q => q.category === 'snow' && q.street === 'murray' && isOpen(q))
  // R7: this week in my neighbourhood
  const hood = s.requests.filter(q => q.district === 'squirrelhill' && q.status !== 'merged')
  const fixedWk = hood.filter(q => ['resolved', 'closed'].includes(q.status)).length + 9
  const openN = hood.filter(isOpen).length
  return (
    <>
      <div className="apphead"><span style={{ width: 8 }} /><div style={{ flex: 1 }}><div className="tiny muted">Good morning, Priya</div><b>Around 1923 Murray Ave</b></div><Link to="/resident/alerts" className="iconbtn" aria-label="Updates"><Bell size={20} /></Link></div>
      <div style={{ padding: '0 14px 110px' }}>
        <div className="weekline"><span><b>{fixedWk}</b> fixed</span><i /><span><b>{openN}</b> in progress</span><i /><span><b>2.4</b> days on average</span><small>Squirrel Hill this week</small></div>
        <Link to="/resident/report" className="reportcta"><span className="ic"><CameraIcon size={20} /></span><span><b>Report a problem</b><small>A photo and a sentence. The AI does the rest.</small></span><ChevronRight size={18} /></Link>
        {elmSnow && (
          <Link to={`/resident/issue/${elmSnow.id}`} className="snowbanner"><Snowflake size={18} /><span style={{ flex: 1 }}><b>Snow emergency</b><small>Murray Ave is expected to be plowed {etaOf(elmSnow, s).text.toLowerCase()}</small></span><ChevronRight size={16} /></Link>
        )}
        <div className="lsearch"><Search size={15} /><input placeholder="Search a street or problem" value={qq} onChange={e => setQ(e.target.value)} /></div>
        <div className="lcard mapcard" style={{ overflow: 'hidden', marginTop: 10, padding: 0 }}>
          <MapView requests={[...near.slice(0, 40), ...(fixed ? done.slice(0, 14) : [])]} theme="light" height={340} compact legend={false} tags={false} now={s.now} onSelect={id => navigate(`/resident/issue/${id}`)} home={HOME} initial="home" />
          <button className={`fixedtoggle ${fixed ? 'on' : ''}`} onClick={() => setFixed(f => !f)} aria-pressed={fixed}><CircleCheck size={14} />Fixed {fixed ? 'shown' : 'hidden'}</button>
        </div>
        <div className="fchips">
          <button className={`fchip ${dom === 'all' ? 'on' : ''}`} onClick={() => setDom('all')}>All</button>
          {Object.entries(DOMAINS).map(([k, d]) => <button key={k} className={`fchip ${dom === k ? 'on' : ''}`} onClick={() => setDom(k)}>{d.label.split(' & ')[0]}</button>)}
        </div>
        <div className="row" style={{ margin: '6px 4px 10px' }}><b style={{ fontSize: 15 }}>Nearby</b><span className="tiny muted" style={{ marginLeft: 6 }}>{near.length} open</span><span className="spacer" /><span className="votehint"><ChevronUp size={12} strokeWidth={3} />Same problem? Tap “Me too”</span></div>
        {near.slice(0, 12).map((q, i) => <IssueRow key={q.id} q={q} s={s} i={i} />)}
      </div>
    </>
  )
}

// R1–R6, A8, A9, X18: camera → what the AI understood → send → receipt.
const FOLLOWUP = {
  pothole: ['Where is it?', ['In the driving lane', 'In the bike lane', 'By the curb']],
  sidewalk: ['How bad is it?', ['Trip hazard', 'Blocks a wheelchair', 'Small crack']],
  streetlight: ['How many lights are out?', ['Just one', 'Two or three', 'The whole block']],
  default: ['Is anyone in danger right now?', ['Yes, it’s urgent', 'No, but it’s getting worse', 'No']],
}
const DETECT = { pothole: 'Pothole · about 60 cm', sidewalk: 'Lifted slab', streetlight: 'Light out', graffiti: 'Graffiti', trash: 'Missed pickup', tree: 'Fallen branch', flood: 'Blocked drain' }
function Report({ s }) {
  const guided = s.guided === 0
  const [step, setStep] = useState(guided ? 1 : 0)
  const [photo, setPhoto] = useState(true)
  const [cat, setCat] = useState('pothole')
  const [loc, setLoc] = useState(() => ({ ...addressOnStreet('murray', PRIYA_REPORT.t), street: 'murray', t: PRIYA_REPORT.t, off: 0 }))
  const [text, setText] = useState(guided ? PRIYA_REPORT.text : '')
  const [answer, setAnswer] = useState(null)
  const [anon, setAnon] = useState(true)
  const [all, setAll] = useState(false)
  const [own, setOwn] = useState(false)
  const [sent, setSent] = useState(false)
  const [noPhoto, setNoPhoto] = useState({})
  const run = s.running
  if (run && (sent || !run.finished || guided)) return <Thinking s={s} run={run} />
  const dup = !own && cat && findDuplicate(cat, loc.street, loc.t, s)
  const cats = Object.keys(CATEGORIES)
  const shown = all ? cats : cats.slice(0, 8).includes(cat) || !cat ? cats.slice(0, 8) : [...cats.slice(0, 7), cat]
  const fu = FOLLOWUP[cat] || FOLLOWUP.default
  const send = async () => {
    setSent(true)
    const extra = [answer, ...Object.values(noPhoto)].filter(Boolean).join('. ')
    const body = [text.trim(), extra].filter(Boolean).join('. ')
    const r = await submitReport({ category: cat, street: loc.street, t: loc.t, text: body || `${CATEGORIES[cat].label} at ${loc.address}`, photo, own })
  }
  const Dots = () => <div className="rsteps">{['Photo', 'Check', 'Send'].map((l, i) => <span key={l} className={i < step ? 'done' : i === step ? 'cur' : ''}><i>{i < step ? <Check size={10} strokeWidth={3.4} /> : i + 1}</i>{l}</span>)}</div>
  if (step === 0) return (
    <>
      <AppHeader title="Report a problem" back="/resident" />
      <Camera cat="pothole" label="Pothole" onShot={() => { setPhoto(true); setCat('pothole'); setStep(1) }} onClose={() => navigate('/resident')} onSkip={() => { setPhoto(false); setStep(1) }} />
    </>
  )
  if (step === 1) return (
    <>
      <AppHeader title="Is this right?" back="/resident" right={!photo ? null : <button className="linkbtn" onClick={() => setStep(0)}>Retake</button>} />
      <Dots />
      <div style={{ padding: '0 16px 110px' }} className="col">
        {photo ? <ShotCheck cat={cat} label={DETECT[cat] || CATEGORIES[cat].label} checks={['Type found', 'Place found', 'Duplicates checked']} />
          : <div className="nophoto">
              <b>No photo? Three quick questions help the crew find it.</b>
              {[['where', 'Where exactly?', ['Near the corner', 'Mid-block', 'By a bus stop']], ['when', 'Since when?', ['Today', 'This week', 'Longer']], ['danger', 'Anyone in danger?', ['Yes', 'No']]].map(([k, l, opts]) => (
                <div key={k} className="np-q"><small>{l}</small><div className="chipsrow">{opts.map(o => <button key={o} className={`fchip ${noPhoto[k] === o ? 'on' : ''}`} onClick={() => setNoPhoto(x => ({ ...x, [k]: o }))}>{o}</button>)}</div></div>
              ))}
            </div>}
        <div className="aicard">
          <div className="row tiny" style={{ gap: 6, fontWeight: 700 }}><AgentMark size="sm" />The AI understood</div>
          <div className="aic-l">Looks like a <b>{CATEGORIES[cat].label.toLowerCase()}</b> near <b>{loc.address}</b></div>
          {/* A9: one question instead of a form */}
          <div className="aiask"><span>{fu[0]}</span><div className="chipsrow">{fu[1].map(o => <button key={o} className={`fchip ${answer === o ? 'on' : ''}`} onClick={() => setAnswer(answer === o ? null : o)}>{o}</button>)}</div></div>
        </div>
        {dup && (
          <div className="dupcard">
            <span className="dc-n"><Users size={15} />{dup.reports.length}</span>
            <div style={{ flex: 1 }}><b>{dup.reports.length} neighbors already reported this</b><small>Your report joins theirs as a vote, so it moves faster.</small><button className="linkbtn" onClick={() => setOwn(true)}>Not the same problem? Report it separately</button></div>
          </div>
        )}
        {own && <div className="tiny muted" style={{ margin: '8px 4px 0' }}>Sent as its own report. <button className="linkbtn" onClick={() => setOwn(false)}>Undo</button></div>}
        <div className="lfield" style={{ marginTop: 14 }}>
          <label>Type <span className="muted">(the AI picked this)</span></label>
          <div className="catgrid">{shown.map(k => <button key={k} className={`catbtn ${cat === k ? 'on' : ''}`} onClick={() => { setCat(k); setAnswer(null) }}><CatIcon c={k} size={30} />{CATEGORIES[k].label}</button>)}</div>
          {!all && <button className="linkbtn" onClick={() => setAll(true)}>Show all 19 types</button>}
        </div>
        {/* R5: drag the map under the pin */}
        <div className="lfield" style={{ marginTop: 10 }}>
          <label>Where <span className="muted">(drag the map to move the pin)</span></label>
          <div className="lcard pinmap" style={{ padding: 0, overflow: 'hidden' }}>
            <MapView requests={[]} theme="light" height={190} compact legend={false} tags={false} now={s.now} initial="home" home={HOME} centerPin onCenter={ll => { const a = nearestAddress(ll); if (a) setLoc(a) }} />
            <div className="gps"><Navigation size={11} />GPS accurate to 5 m</div>
          </div>
          <div className="pinaddr"><MapPin size={15} /><b>{loc.address}</b><span>{districtName(loc.district)}</span></div>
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
        <div className="sumrow">{photo ? <img className="sumph" src={shotSrc(cat)} alt="" referrerPolicy="no-referrer" /> : <CatIcon c={cat} size={44} />}<div style={{ flex: 1, minWidth: 0 }}><b>{CATEGORIES[cat].label}</b><small>{loc.address}{dup ? ` · joins ${dup.id}` : ''}{answer ? ` · ${answer.toLowerCase()}` : ''}</small></div><button className="linkbtn" onClick={() => setStep(1)}><Pencil size={13} />Edit</button></div>
        <div className="lfield" style={{ marginTop: 14 }}>
          <label>Anything the crew should know? <span className="muted">(optional)</span></label>
          <textarea className="linput" rows={3} placeholder="For example: it's right by the bus stop" value={text} onChange={e => setText(e.target.value)} />
        </div>
        <div className="lcard row setrow anonrow"><Eye size={16} /><span style={{ flex: 1 }}><b className="small">Report anonymously</b><small>The city sees the report, not your name</small></span><button className={`toggle light ${anon ? 'on' : ''}`} aria-pressed={anon} aria-label="Report anonymously" onClick={() => setAnon(a => !a)}><i /></button></div>
        <button className="lbtn primary" style={{ marginTop: 18, height: 50, fontSize: 15 }} onClick={send}>Send report</button>
        <p className="tiny muted" style={{ marginTop: 10, textAlign: 'center' }}>{anon ? 'Anonymous. Your phone number is only used for updates.' : 'Your name and phone stay private. Only the city sees them.'}</p>
      </div>
    </>
  )
}

function Thinking({ s, run }) {
  const res = run.result
  const [host, setHost] = useState(null)
  useEffect(() => { setHost(document.querySelector('.phone .screen')) }, [])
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
            {host && createPortal(<div className="m5wave" aria-hidden="true"><i /><i /><i /></div>, host)}
            <div className="bubble bot" style={{ marginTop: 10 }}>
              {res.kind === 'merged'
                ? <>Thanks, Priya. <b>{res.count - 1} neighbors</b> already reported this, so I added your report and your vote to <b>{res.reqId}</b> instead of opening a duplicate.</>
                : <>Thanks, Priya. I opened <b>{res.reqId}</b> and sent it to the team that handles it.</>}
            </div>
            {/* X18: a receipt that answers "what now?" */}
            <div className="receipt">
              <div className="rc-row"><Hash size={15} /><span>Your number</span><b>{res.reqId}</b></div>
              <div className="rc-row"><Clock3 size={15} /><span>Next update</span><b>When a crew is booked, usually within a day</b></div>
              <div className="rc-row"><BellRing size={15} /><span>How we reach you</span><b>Push and text to •••‑0148</b></div>
              <div className="rc-row"><MessageSquarePlus size={15} /><span>Something to add?</span><b>Open it and tap “Add information”</b></div>
            </div>
            <button className="lbtn primary block" style={{ marginTop: 12, height: 48 }} onClick={() => { clearRun(); navigate(`/resident/issue/${res.reqId}`) }}>See progress<ArrowRight size={15} /></button>
          </>
        )}
      </div>
    </>
  )
}

function Issue({ s, id }) {
  const lang = useLang()
  const [fx, setFx] = useState(false)
  const [whyT, setWhyT] = useState(false)
  const [add, setAdd] = useState(false)
  const [notNeeded, setNotNeeded] = useState(false)
  useEffect(() => { const f = () => { setFx(true); setTimeout(() => setFx(false), 1600) }; addEventListener('pcc-closed', f); return () => removeEventListener('pcc-closed', f) }, [])
  const q0 = s.requests.find(x => x.id === id)
  if (!q0) return <><AppHeader title="Issue" back="/resident" /><div className="empty">Not found</div></>
  const q = q0.status === 'merged' ? s.requests.find(x => x.id === q0.mergedInto) || q0 : q0
  const k = stateKey(q)
  const ix = STEP_IX[k]
  const tm = timesOf(q, s), own = ownerOf(q)
  const msgs = (s.inbox || []).filter(m => m.reqId === q.id)
  const crew = s.crews.find(c => c.id === q.crew)
  const rated = (s.ratings || []).find(r => r.id === q.id)
  const pos = deptQueue(s, q.dept).findIndex(x => x.q.id === q.id)
  const host = typeof document !== 'undefined' && document.querySelector('.phone .screen')
  return (
    <>
      <AppHeader title={CATEGORIES[q.category].label} sub={q.id} back="/resident" right={<button className="iconbtn" onClick={() => follow(q.id)} title={s.following.includes(q.id) ? 'Stop following' : 'Follow'}>{s.following.includes(q.id) ? <BellRing size={20} color="#4D8497" /> : <Bell size={20} />}</button>} />
      <div style={{ padding: '0 16px 110px' }}>
        {q.afterPhoto ? (
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}><Photo c={q.category} label="Before" style={{ borderRadius: 14 }} /><Photo src={(EXTRA.fix?.[q.category] || EXTRA.crew).src} c={q.category} label="After" style={{ borderRadius: 14 }} /></div>
        ) : <Photo c={q.category} style={{ borderRadius: 18 }} />}
        <div className="row" style={{ gap: 12, marginTop: 14, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <ResStatus q={q} />
            <div className="small muted" style={{ marginTop: 6 }}>{q.address} · {districtName(q.district)}</div>
            <div className="tiny muted" style={{ marginTop: 2 }}>{q.reports.length} reports · first {ago(q.createdAt, s.now)}</div>
          </div>
          <MeToo q={q} s={s} />
        </div>
        {q.needInfo && (
          <div className="askcard"><b>The city asked you</b><p>{q.needInfo.question}</p><button className="lbtn primary block" onClick={() => setAdd(true)}><MessageSquarePlus size={15} />Add information</button></div>
        )}
        {!own.confirmed && <div className="tbccard"><Building2 size={16} /><div><b>{own.res}</b><small>A person picks the right team. You get a message when they accept it.</small></div></div>}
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
        {q.status === 'closed' && <div className="confirmcard ok"><b>Fixed and confirmed</b><p>Closed {((q.closedAt - q.createdAt) / D).toFixed(1)} days after the first report. The city promised {CATEGORIES[q.category].target} days.</p></div>}
        {q.status === 'closed' && <Rate q={q} rated={rated} />}
        {/* X3 + A11: the city's promise, the crew date, and why */}
        {!['resolved', 'closed'].includes(q.status) && (
          <div className="timecard">
            <div className="tc-row"><span>City promise</span><b className={tm.late ? 'late' : ''}>{tm.late ? 'Late · was due ' : 'By '}{tm.dueText}</b></div>
            <div className="tc-row"><span>Crew date</span><b>{tm.etaText}</b></div>
            <button className="tc-why" onClick={() => setWhyT(w => !w)} aria-expanded={whyT}><AgentMark size="sm" />Why this time?<ChevronRight size={14} style={{ transform: whyT ? 'rotate(90deg)' : 'none', transition: 'transform .2s' }} /></button>
            {whyT && <ul className="tc-list">
              {own.confirmed && pos >= 0 && <li>Number {pos + 1} in the {DEPARTMENTS[q.dept].short} queue, ranked by risk, reports and wait.</li>}
              <li>{CATEGORIES[q.category].label}s usually take {CATEGORIES[q.category].fix} day{CATEGORIES[q.category].fix === 1 ? '' : 's'} once booked; the city promises {CATEGORIES[q.category].target}.</li>
              <li>{q.category === 'pothole' ? 'Rain is forecast after 3 PM; asphalt work is done in dry hours.' : 'No weather delay expected.'}</li>
              {tm.queueText && <li>Not booked yet. In this queue it would take {tm.queueText}.</li>}
            </ul>}
          </div>
        )}
        {/* MP6: the truck on its way, like a ride app */}
        {k === 'en_route' && crew && <LiveTruck q={q} s={s} crew={crew} />}
        {crew && ['scheduled', 'in_progress'].includes(q.status) && k !== 'en_route' && (
          <div className="lcard row" style={{ gap: 10, marginTop: 10, padding: 12 }}>
            <span className="stepic" style={q.status === 'in_progress' ? { background: '#FBEFD9', color: '#B2762C' } : undefined}><HardHat size={16} /></span>
            <div style={{ flex: 1 }}><b className="small">{q.status === 'in_progress' ? 'A crew is on site now' : 'A crew is booked'}</b><div className="tiny muted">{crew.name} · you'll get a photo when it's done</div></div>
          </div>
        )}
        <div className="stepper">
          {STEPS.map(([l, sub], i) => (
            <div key={l} className={`s ${i < ix ? 'done' : i === ix ? 'cur' : ''}`}><span className="b">{i < ix && <Check size={12} strokeWidth={3} />}</span><div><b>{l}</b><small>{sub}</small></div></div>
          ))}
        </div>
        {isOpen(q) && <button className="lbtn block" style={{ marginTop: 4 }} onClick={() => setAdd(true)}><MessageSquarePlus size={15} />Add information or a photo</button>}
        {msgs.length > 0 && <>
          <div className="tiny muted" style={{ fontWeight: 700, margin: '16px 4px 8px' }}>From the city</div>
          {msgs.map(m => { const t = tr(m.text, lang); return <div key={m.id} className="bubble bot" style={{ marginBottom: 8 }}><div className="tiny muted row" style={{ marginBottom: 3, gap: 5 }}>{!m.from || m.from === 'PCC assistant' ? <><AgentMark size="sm" />PCC assistant (AI)</> : <><Building2 size={11} />{m.from}, City of Pittsburgh</>} · {day(m.at)}, {time(m.at)}</div>{t.text}{t.ai && <div className="trnote"><Languages size={11} />Translated by AI from English</div>}</div> })}
        </>}
        {isOpen(q) && (
          <div className="notneeded">
            {!notNeeded ? <button className="linkbtn" onClick={() => setNotNeeded(true)}>Already fixed, or not needed anymore?</button>
              : <div className="nn-card"><b>Tell the city it may be fixed</b><p>Your vote moves it down the list; it does not close it. If three people say so, a crew checks before anything is closed.</p><div className="row" style={{ gap: 8, marginTop: 10 }}><button className="lbtn sm" onClick={() => { downvote(q.id); setNotNeeded(false) }}>{s.downvoted.includes(q.id) ? 'Take back my vote' : 'Yes, looks fixed'}</button><button className="linkbtn" onClick={() => setNotNeeded(false)}>Cancel</button></div></div>}
          </div>
        )}
        {fx && host && createPortal(<div className="donefx res" aria-live="polite"><span><Check size={34} strokeWidth={3} /></span><b>Thanks, Priya. It's closed.</b></div>, host)}
        <div className="tiny muted" style={{ fontWeight: 700, margin: '14px 4px 8px' }}>Location</div>
        <div className="lcard" style={{ padding: 0, overflow: 'hidden' }}><MapView requests={[q]} selected={q.id} theme="light" height={160} compact legend={false} tags={false} interactive={false} now={s.now} initial="focus" home={HOME} /></div>
      </div>
      {add && <AddInfo q={q} onClose={() => setAdd(false)} />}
    </>
  )
}

function LiveTruck({ q, s, crew }) {
  const [t, setT] = useState(0)
  useEffect(() => { const i = setInterval(() => setT(x => Math.min(1, x + 0.012)), 400); return () => clearInterval(i) }, [])
  const from = useMemo(() => { const p = crewPos(crew, s); return p.state === 'site' ? { x: q.x - 60, y: q.y - 40 } : { x: p.x, y: p.y } }, [crew.id])
  const k = 0.35 + t * 0.55
  const pos = { x: from.x + (q.x - from.x) * k, y: from.y + (q.y - from.y) * k }
  const mins = Math.max(1, Math.round(12 * (1 - k) / 0.65))
  return (
    <div className="livetruck">
      <div className="lt-top"><span className="lt-dot" /><b>{crew.name} is on the way</b><span className="spacer" /><span className="lt-eta"><b>{mins}</b> min</span></div>
      <div className="lt-map"><MapView requests={[q]} selected={q.id} theme="light" height={190} compact legend={false} tags={false} interactive={false} now={s.now} initial="focus" focusZoom={14.4} truck={{ ...pos, label: `${mins} min` }} path={[pos, q]} /></div>
      <div className="tiny muted" style={{ padding: '8px 12px 10px' }}>{crew.lead} · Truck {200 + ([...crew.id].reduce((a, c) => a + c.charCodeAt(0), 0) % 60)} · you'll get the after photo</div>
    </div>
  )
}

function AddInfo({ q, onClose }) {
  const [t, setT] = useState('')
  const [ph, setPh] = useState(false)
  const host = document.querySelector('.phone .screen')
  return host && createPortal(
    <div className="sheet-scrim" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <i className="grab" />
        <b style={{ fontSize: 16 }}>Add information</b>
        <p className="tiny muted" style={{ margin: '4px 0 12px' }}>The AI adds it to {q.id} and checks again whether it should move up the list.</p>
        <div className="chipsrow" style={{ marginBottom: 10 }}>{['It got bigger', 'Someone got hurt', 'Kids walk around it', 'Water is pooling'].map(x => <button key={x} className={`fchip ${t === x ? 'on' : ''}`} onClick={() => setT(x)}>{x}</button>)}</div>
        <textarea className="linput" rows={3} placeholder="Or write a sentence" value={t} onChange={e => setT(e.target.value)} />
        <button className={`lbtn block ${ph ? 'on' : ''}`} style={{ marginTop: 8 }} onClick={() => setPh(v => !v)}><ImagePlus size={15} />{ph ? 'Photo added' : 'Add a photo'}</button>
        <button className="lbtn primary block" style={{ marginTop: 10, height: 48 }} disabled={!t.trim() && !ph} onClick={() => { addInfo(q.id, t.trim(), ph); onClose() }}>Send to the city</button>
      </div>
    </div>, host)
}

// R10: three faces and an optional line; feeds City health.
function Rate({ q, rated }) {
  const [sc, setSc] = useState(rated?.score || 0)
  const [note, setNote] = useState('')
  if (rated) return <div className="ratecard done"><b>Thanks for rating the fix</b><span>{['', '🙁 Not great', '😐 Okay', '😀 Great'][rated.score]}{rated.note ? ` · “${rated.note}”` : ''}</span></div>
  return (
    <div className="ratecard">
      <b>How did the city do?</b>
      <div className="faces">{[[1, '🙁', 'Not great'], [2, '😐', 'Okay'], [3, '😀', 'Great']].map(([v, e, l]) => <button key={v} className={sc === v ? 'on' : ''} onClick={() => setSc(v)}><span>{e}</span>{l}</button>)}</div>
      {sc > 0 && <><input className="linput" placeholder="Anything to add? (optional)" value={note} onChange={e => setNote(e.target.value)} /><button className="lbtn primary block" style={{ marginTop: 8 }} onClick={() => rateFix(q.id, sc, note.trim())}>Send rating</button></>}
    </div>
  )
}

// R11 / X19: grouped by request, unread marked, every kind of update labelled.
const KIND = [[/Can you help/i, 'Needs information', 'info'], [/transferred|sent it to|routed it to/i, 'Transferred', 'tr'], [/cannot be fixed|can't be fixed|no problem found|not a city/i, 'Could not fix', 'no'], [/cancel/i, 'Cancelled', 'no'], [/on the way/i, 'On the way', 'go'], [/has been fixed|fixed\./i, 'Fixed', 'ok'], [/closed/i, 'Closed', 'ok'], [/rebook|new estimate|moved to|new date|delay/i, 'Date changed', 'warn'], [/scheduled/i, 'Scheduled', 'go'], [/Thanks, Priya/i, 'Received', 'in']]
const kindOf = t => (KIND.find(([re]) => re.test(t)) || [null, 'Update', 'in']).slice(1)
function Alerts({ s }) {
  const lang = useLang()
  const msgs = s.inbox || []
  const [seen] = useState(() => { try { return +(localStorage.getItem('pcc-seen') || 0) } catch { return 0 } })
  useEffect(() => { try { localStorage.setItem('pcc-seen', String(s.now)) } catch {} }, [])
  const groups = []
  msgs.forEach(m => { let g = groups.find(x => x.id === m.reqId); if (!g) groups.push(g = { id: m.reqId, list: [] }); g.list.push(m) })
  return (
    <>
      <AppHeader title="Updates" sub={`${lang === 'English' ? 'In English' : `Translated to ${lang} by AI`} · change in Me`} />
      <div style={{ padding: '0 14px 110px' }}>
        <p className="tiny muted" style={{ margin: '0 4px 10px', lineHeight: 1.5 }}>The city tells you when your report is received, if it needs something from you, when it is scheduled, when a crew is on the way, when it is fixed, and if it is moved, transferred or cannot be fixed.</p>
        {groups.map((g, gi) => {
          const q = s.requests.find(x => x.id === g.id)
          const unread = g.list.filter(m => m.at > seen).length
          return (
            <div key={g.id} className="agroup rowin" style={{ animationDelay: `${gi * 40}ms` }} onClick={() => navigate(`/resident/issue/${g.id}`)}>
              <div className="ag-h">{q ? <CatIcon c={q.category} size={30} /> : <AgentMark />}<div style={{ flex: 1, minWidth: 0 }}><b>{q ? CATEGORIES[q.category].label : 'Request'} · {q?.address || g.id}</b><small>{g.id} · {g.list.length} update{g.list.length === 1 ? '' : 's'}</small></div>{unread > 0 && <span className="unread">{unread}</span>}</div>
              {g.list.slice(0, 3).map(m => {
                const [kl, kc] = kindOf(m.text); const t = tr(m.text, lang)
                return (
                  <div key={m.id} className={`ag-m ${m.at > seen ? 'new' : ''}`}>
                    <div className="row tiny" style={{ gap: 6 }}><span className={`akind ${kc}`}>{kl}</span><span className="muted">{!m.from || m.from === 'PCC assistant' ? 'From the AI assistant' : `From ${m.from}, city staff`}</span><span className="spacer" /><span className="muted">{ago(m.at, s.now)}</span></div>
                    <div className="small" style={{ marginTop: 4, lineHeight: 1.45 }}>{t.text}</div>
                    {t.ai && <div className="trnote"><Languages size={11} />Translated by AI</div>}
                  </div>
                )
              })}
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
  const lang = useLang()
  const [anon, setAnon] = useState(true)
  const [big, setBig] = useState(() => document.querySelector('.phone .screen')?.classList.contains('big'))
  const [calm, setCalm] = useState(() => document.querySelector('.phone .screen')?.classList.contains('calm'))
  const [del, setDel] = useState(false)
  const h = healthOf(s)
  const mine = s.requests.filter(q => q.status !== 'merged' && (s.reports.some(r => r.reqId === q.id && r.residentId === s.priya) || s.upvoted.includes(q.id)))
  const fixed = mine.filter(q => ['resolved', 'closed'].includes(q.status)).length
  const toggleScreen = (cls, v, set) => { document.querySelector('.phone .screen')?.classList.toggle(cls, v); set(v) }
  return (
    <>
      <AppHeader title="Me" />
      <div style={{ padding: '0 14px 110px' }}>
        <div className="lcard row" style={{ gap: 12, padding: 14 }}><span className="avatar me lg" style={{ background: '#4D8497', color: '#fff' }}>PS</span><div style={{ flex: 1 }}><b>Priya Shah</b><div className="tiny muted">Squirrel Hill · reporting since March</div></div></div>
        {/* R12 */}
        <div className="contrib"><div><b><Num value={mine.length} /></b><small>problems you reported or backed</small></div><div><b className="g"><Num value={fixed} /></b><small>already fixed</small></div><div><b><Num value={mine.filter(isOpen).length} /></b><small>still open</small></div></div>
        <Sec>How the city reaches you</Sec>
        <div className="lcard" style={{ padding: '4px 14px' }}>
          {[['push', 'Push notification', Bell], ['text', 'Text message', Phone], ['email', 'Email', Mail]].map(([k, l, I]) => (
            <div key={k} className="row setrow"><I size={16} /><span style={{ flex: 1 }}>{l}</span><button className={`toggle light ${ch[k] ? 'on' : ''}`} aria-pressed={ch[k]} aria-label={l} onClick={() => setCh(x => ({ ...x, [k]: !x[k] }))}><i /></button></div>
          ))}
        </div>
        <Sec>Language</Sec>
        <div className="lcard" style={{ padding: '4px 14px' }}>
          <div className="row setrow"><Languages size={16} /><span style={{ flex: 1 }}>Messages in</span><select value={lang} onChange={e => setLang(e.target.value)} style={{ border: 0, background: 'transparent', height: 40, outline: 'none', fontWeight: 650 }} aria-label="Language">{LANGS.map(x => <option key={x}>{x}</option>)}</select></div>
          <div className="tiny muted" style={{ padding: '0 0 10px 26px', lineHeight: 1.45 }}>The AI translates every city message and marks it “Translated by AI”.</div>
        </div>
        {/* R13 */}
        <Sec>Privacy</Sec>
        <div className="lcard" style={{ padding: '4px 14px' }}>
          <div className="row setrow"><Eye size={16} /><span style={{ flex: 1 }}>Report anonymously by default</span><button className={`toggle light ${anon ? 'on' : ''}`} aria-pressed={anon} aria-label="Anonymous by default" onClick={() => setAnon(a => !a)}><i /></button></div>
          <div className="row setrow"><MapPin size={16} /><span style={{ flex: 1 }}>Location is used only while you report</span><Check size={16} color="#1E8A57" /></div>
          <div className="row setrow"><ShieldCheck size={16} /><span style={{ flex: 1 }}>Faces and plates in photos are blurred</span><Check size={16} color="#1E8A57" /></div>
          {!del ? <button className="row setrow linkrow danger" onClick={() => setDel(true)}><Trash2 size={16} /><span style={{ flex: 1, textAlign: 'left' }}>Delete my account and data</span><ChevronRight size={15} /></button>
            : <div className="delcard"><b>Delete your account?</b><p>Your reports stay as anonymous city records so the fixes still count. Your name, phone and photos are removed within 30 days.</p><div className="row" style={{ gap: 8 }}><button className="lbtn sm" onClick={() => setDel(false)}>Keep my account</button><button className="lbtn sm danger" onClick={() => setDel(false)}>Delete</button></div></div>}
        </div>
        {/* R14 */}
        <Sec>Accessibility</Sec>
        <div className="lcard" style={{ padding: '4px 14px' }}>
          <div className="row setrow"><Type size={16} /><span style={{ flex: 1 }}>Larger text</span><button className={`toggle light ${big ? 'on' : ''}`} aria-pressed={big} aria-label="Larger text" onClick={() => toggleScreen('big', !big, setBig)}><i /></button></div>
          <div className="row setrow"><Accessibility size={16} /><span style={{ flex: 1 }}>Less motion</span><button className={`toggle light ${calm ? 'on' : ''}`} aria-pressed={calm} aria-label="Less motion" onClick={() => toggleScreen('calm', !calm, setCalm)}><i /></button></div>
        </div>
        <div className="nophone"><Phone size={16} /><div><b>No smartphone?</b><p>Call 311, or mail a letter to 311 Response Center, 414 Grant St, Pittsburgh, PA 15219. Every channel lands in the same place and gets the same updates by phone or mail.</p></div></div>
        <Link to="/resident/city" className="lcard row" style={{ gap: 12, padding: 14, marginTop: 16 }}><HeartPulse size={18} /><span style={{ flex: 1 }}><b className="small">How Pittsburgh is doing</b><div className="tiny muted">City health {h.index} / 100</div></span><ChevronRight size={16} color="#8B938C" /></Link>
      </div>
    </>
  )
}
const Sec = ({ children }) => <div className="tiny muted" style={{ fontWeight: 700, margin: '18px 4px 8px' }}>{children}</div>

// R9: three tabs, each row says what happens next
function Mine({ s }) {
  const [tab0, setTab] = useState(null)
  const mineAll = s.requests.filter(q => q.status !== 'merged' && s.reports.some(r => r.reqId === q.id && r.residentId === s.priya))
  const fol = s.requests.filter(q => q.status !== 'merged' && s.following.includes(q.id) && !mineAll.includes(q))
  const lists = { open: mineAll.filter(q => !['resolved', 'closed'].includes(q.status)), done: mineAll.filter(q => ['resolved', 'closed'].includes(q.status)), fol }
  const tab = tab0 || (lists.open.length ? 'open' : lists.fol.length ? 'fol' : 'done')
  const list = lists[tab]
  return (
    <>
      <AppHeader title="Mine" />
      <div style={{ padding: '0 14px 110px' }}>
        <div className="seg ltabs">{[['open', 'In progress'], ['done', 'Resolved'], ['fol', 'Following']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}<span className="n">{lists[k].length}</span></button>)}</div>
        {list.map((q, i) => <IssueRow key={q.id} q={q} s={s} i={i} next />)}
        {!list.length && <div className="lcard" style={{ padding: 18, textAlign: 'center' }}><div className="small muted">{tab === 'fol' ? 'Tap Follow on any request to see it here.' : tab === 'done' ? 'Nothing resolved yet.' : 'Nothing open.'}</div>{tab === 'open' && <Link to="/resident/report" className="lbtn primary" style={{ marginTop: 10 }}>Report a problem</Link>}</div>}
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
            <defs><linearGradient id="rch" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#9DB9C3" /><stop offset=".55" stopColor="#EAAC65" /><stop offset="1" stopColor="#DB6851" /></linearGradient></defs>
            <circle cx="64" cy="64" r={r} fill="none" stroke="#EFE7DC" strokeWidth="11" />
            <circle className="ringarc" cx="64" cy="64" r={r} fill="none" stroke="url(#rch)" strokeWidth="11" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - h.index / 100)} />
          </svg>
          <div><div className="tiny muted" style={{ fontWeight: 700 }}>City health index</div><b style={{ fontSize: 40, letterSpacing: '-.04em', lineHeight: 1 }}><Num value={h.index} /></b><span className="muted"> / 100</span><p className="tiny muted" style={{ marginTop: 6, lineHeight: 1.45 }}>Updated live from every open request. Goes up when problems get fixed on time.</p></div>
        </div>
        <Sec>By service</Sec>
        <div className="lcard" style={{ padding: '6px 14px' }}>
          {h.domains.map(d => (
            <div key={d.key} style={{ padding: '9px 0', borderBottom: '1px solid rgba(40,53,46,.07)' }}>
              <div className="row" style={{ fontSize: 13, marginBottom: 6 }}><span style={{ flex: 1, fontWeight: 600 }}>{d.label}</span><span className="tiny muted" style={{ marginRight: 8 }}>{d.open} open</span><b>{d.score}</b></div>
              <div style={{ height: 6, borderRadius: 9, background: '#EFE7DC', overflow: 'hidden' }}><i style={{ display: 'block', height: '100%', width: `${d.score}%`, background: 'linear-gradient(90deg,#9DB9C3,#EAAC65,#DB6851)', borderRadius: 9, transition: 'width 1s' }} /></div>
            </div>
          ))}
        </div>
        <div className="tiny muted row" style={{ fontWeight: 700, margin: '16px 4px 8px', gap: 5 }}><Wallet size={12} />Where the money goes this year</div>
        <div className="lcard" style={{ padding: '6px 14px' }}>
          {BUDGET.map(b => (
            <div key={b.key} className="row" style={{ padding: '8px 0', borderBottom: '1px solid rgba(40,53,46,.07)', fontSize: 13 }}>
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
