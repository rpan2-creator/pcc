import { useMemo, useRef, useState } from 'react'
import { Layers, Route, BellRing, Database, Radar, ListChecks, Inbox, HeartPulse, SlidersHorizontal, History, ArrowRight, Check, X, Info, ShieldAlert, Undo2, Sparkles, ArrowUp, ArrowDown, Minus, CheckCircle2, Search, Lightbulb, AlertTriangle, Clock, Gauge, Bot, Users, Map as MapIcon, Smartphone, Wrench, BadgeCheck, Hourglass, Building2 } from 'lucide-react'
import Shell from '../components/Shell.jsx'
import MapView from '../components/MapView.jsx'
import { useStore, priorityOf, etaOf, isOpen, decideReview, decideProposal, setWeight, commitWeights, setRule, undo, FACTOR_LABEL, healthOf } from '../store.js'
import { CATEGORIES, DEPARTMENTS, DISTRICTS, DOMAINS, districtName } from '../data/city.js'
import { Priority, Status, Cat, Conf, WhyModal, AgentMark, FeedIcon, Num, HealthRing, healthColor, CatIcon, Photo } from '../components/ui.jsx'
import { navigate, Link } from '../router.jsx'
import { ago, time, dayTime } from '../format.js'
import DataPage from './Data.jsx'
import RequestDetail from './RequestDetail.jsx'
import Health from './Health.jsx'

const D = 864e5
export const decisionCount = s => s.requests.filter(q => q.status === 'review' || (q.flags.includes('escalated') && isOpen(q))).length + s.proposals.filter(p => p.status === 'pending').length
export function opsGroups(s) {
  return [
    { label: 'Today', items: [
      { to: '/ops', label: 'Overview', icon: Radar, exact: true },
      { to: '/ops/decisions', label: 'Needs your decision', icon: Inbox, count: decisionCount(s) },
      { to: '/ops/map', label: 'Live map', icon: MapIcon },
      { to: '/ops/requests', label: 'All requests', icon: ListChecks },
    ] },
    { label: 'City', items: [
      { to: '/ops/health', label: 'City health', icon: HeartPulse },
    ] },
    { label: 'Oversight', items: [
      { to: '/ops/data', label: 'Data sources', icon: Database },
      { to: '/ops/settings', label: 'Priority rules', icon: SlidersHorizontal },
      { to: '/ops/history', label: 'Activity log & undo', icon: History },
    ] },
  ]
}

export default function Ops({ sub, id }) {
  const s = useStore()
  let page
  if (sub === 'decisions') page = <Decisions s={s} />
  else if (sub === 'map') page = <LiveMap s={s} base="/ops/requests/" />
  else if (sub === 'requests' && id) page = <RequestDetail id={id} role="ops" />
  else if (sub === 'requests') page = <Requests s={s} />
  else if (sub === 'health') page = <Health s={s} />
  else if (sub === 'data') page = <DataPage s={s} />
  else if (sub === 'settings') page = <Settings s={s} />
  else if (sub === 'history') page = <HistoryPage s={s} />
  else page = <Overview s={s} />
  return <Shell role="ops" groups={opsGroups(s)}>{page}</Shell>
}

export function liveKpis(s) {
  const open = s.requests.filter(isOpen)
  const dayStart = s.now - ((s.now - Date.parse('2026-12-07T00:00:00-05:00')) % D)
  const today = s.reports.filter(r => r.at >= dayStart).length
  const overdue = open.filter(q => s.now - q.createdAt > CATEGORIES[q.category].target * D).length
  const closed = s.requests.filter(q => q.status === 'closed' && q.closedAt).map(q => (q.closedAt - q.createdAt) / D).sort((a, b) => a - b)
  const median = closed.length ? closed[Math.floor(closed.length / 2)] : 0
  const human = s.audit.filter(a => a.kind === 'review' && a.actor !== 'agent').length + s.requests.filter(q => q.status === 'review').length
  const auto = s.stats.merged + s.stats.routed
  return { open: open.length, today, overdue, median, autoPct: Math.round((auto / (auto + human)) * 100), hours: Math.round(auto * 0.18 + s.stats.notified * 0.05) }
}

// The request lifecycle as a row of counts. Each stage says who owns it.
export function pipelineOf(s) {
  const by = st => s.requests.filter(q => st.includes(q.status)).length
  const week = s.requests.filter(q => q.status === 'closed' && q.closedAt && s.now - q.closedAt < 7 * D).length
  return [
    { key: 'review', label: 'Needs a decision', who: 'Operations', icon: Inbox, n: by(['review']), warn: true },
    { key: 'new', label: 'With departments', who: 'Department to accept', icon: Building2, n: by(['new']) },
    { key: 'sched', label: 'Booked', who: 'Crew and date set', icon: Clock, n: by(['accepted', 'scheduled']) },
    { key: 'in_progress', label: 'Crew on site', who: 'Field crew', icon: Wrench, n: by(['in_progress']) },
    { key: 'resolved', label: 'Awaiting resident', who: 'Resident confirms', icon: Smartphone, n: by(['resolved']) },
    { key: 'closed', label: 'Closed this week', who: 'Fixed and confirmed', icon: BadgeCheck, n: week },
  ]
}
export function Pipeline({ s, base = '/ops/requests' }) {
  const st = pipelineOf(s)
  return (
    <div className="pipe">
      {st.map((x, i) => (
        <Link key={x.key} to={`${base}?s=${x.key}`} className={`pipe-st ${x.warn && x.n ? 'warn' : ''}`}>
          <span className="pi"><x.icon size={15} /></span>
          <b className="mono"><Num value={x.n} /></b>
          <span className="l">{x.label}</span>
          <span className="w">{x.who}</span>
          {i < st.length - 1 && <i className="ar" />}
        </Link>
      ))}
    </div>
  )
}

function Overview({ s }) {
  const k = liveKpis(s)
  const h = healthOf(s)
  const open = s.requests.filter(isOpen)
  const review = s.requests.filter(q => q.status === 'review')
  const esc = open.filter(q => q.flags.includes('escalated'))
  const blocked = open.filter(q => q.flags.includes('blocked'))
  const props = s.proposals.filter(p => p.status === 'pending')
  const top = open.filter(q => q.status !== 'review').map(q => ({ q, p: priorityOf(q, s) })).sort((a, b) => b.p.score - a.p.score).slice(0, 5)
  const nDec = review.length + esc.length + props.length + blocked.length
  const recent = s.audit.filter(a => a.actor === 'agent' && a.kind !== 'notify').slice(0, 3)
  return (
    <div className="page wide">
      <div className="pagehead">
        <div><h1>Good morning, Dana</h1><p>What the agent did since 7 AM, and what it needs from you.</p></div>
        <div className="actions"><Link to="/ops/map" className="btn"><MapIcon size={15} />Live map</Link><Link to="/ops/data" className="btn"><Database size={15} />Data sources</Link></div>
      </div>

      <div className="brief">
        <div className="card brief-l">
          <div className="row" style={{ gap: 10 }}><AgentMark busy={!!s.running} /><div><b style={{ fontSize: 15 }}>PCC agent</b><div className="tiny muted">Watching {open.length} open requests across 8 sources</div></div></div>
          <div className="brief-stats">
            {[[Layers, s.stats.merged, 'duplicates merged'], [Route, s.stats.routed, 'requests routed'], [BellRing, s.stats.notified, 'residents updated'], [Hourglass, s.stats.nudges, 'late jobs chased']].map(([I, n, l]) => (
              <div key={l}><I size={15} /><b><Num value={n} /></b><span>{l}</span></div>
            ))}
          </div>
          <div className="brief-feed">
            {recent.map(a => (
              <Link key={a.id} to={a.reqId ? `/ops/requests/${a.reqId}` : '/ops/history'} className="bf">
                <FeedIcon kind={a.kind} /><span style={{ flex: 1, minWidth: 0 }}>{a.text}</span><time>{time(a.at)}</time>
              </Link>
            ))}
            <Link to="/ops/history" className="tiny" style={{ fontWeight: 650, color: 'var(--tx2)', marginTop: 4, display: 'inline-flex', gap: 4, alignItems: 'center' }}>Every action, with why and undo<ArrowRight size={12} /></Link>
          </div>
        </div>
        <div className={`card brief-r ${nDec ? 'hl' : ''}`}>
          <div className="cardhead"><Inbox size={15} /><h3>Needs you</h3><span className="right">{nDec > 0 && <span className="count">{nDec}</span>}</span></div>
          <div className="needs">
            {props.map(p => <NeedCard key={p.id} icon={<Lightbulb size={16} />} title={p.title} why="A plan that changes residents' times" to="/ops/decisions" tone="warn" />)}
            {blocked.map(q => <NeedCard key={q.id} c={q.category} title={`Crew flagged ${q.address}`} why={q.blocked} to={`/ops/requests/${q.id}`} tone="warn" />)}
            {esc.map(q => <NeedCard key={q.id} c={q.category} title={`${CATEGORIES[q.category].label} is late`} why={`${DEPARTMENTS[q.dept].short} did not act after a reminder`} to={`/ops/requests/${q.id}`} tone="warn" />)}
            {review.map(q => <NeedCard key={q.id} c={q.category} title={q.reviewKind === 'route' ? 'Which department?' : q.reviewKind === 'merge' ? 'Same problem or new?' : 'Which kind of problem?'} why={`${q.address} · AI ${Math.round(q.confidence * 100)}% sure`} to="/ops/decisions" />)}
            {!nDec && <div className="empty small"><CheckCircle2 size={22} color="var(--green)" /><div style={{ marginTop: 8 }}>Nothing waiting. The agent has the rest.</div></div>}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="cardhead"><h3>Where every request is</h3><span className="sub">click a stage to open it</span></div>
        <Pipeline s={s} />
      </div>

      <div className="grid ov-grid">
        <div className="card" style={{ overflow: 'hidden' }}>
          <div className="cardhead"><h3>Live map</h3><span className="sub">top 60 by priority</span><span className="right"><Link to="/ops/map" className="btn sm ghost">Full map<ArrowRight size={13} /></Link></span></div>
          <div style={{ padding: 8 }}><MapView requests={[...open].map(q => ({ q, sc: priorityOf(q, s).score })).sort((a, b) => b.sc - a.sc).slice(0, 60).map(x => x.q)} total={open.length} onSelect={id => navigate(`/ops/requests/${id}`)} now={s.now} height={500} /></div>
        </div>
        <div className="grid">
          <div className="card">
            <div className="cardhead"><h3>Most urgent</h3><span className="right"><Link to="/ops/requests" className="btn sm ghost">All<ArrowRight size={13} /></Link></span></div>
            {top.map(({ q, p }, i) => (
              <Link key={q.id} to={`/ops/requests/${q.id}`} className="urow rowin" style={{ animationDelay: `${i * 40}ms` }}>
                <Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 46, aspectRatio: '1', borderRadius: 12, flex: 'none' }} />
                <div style={{ flex: 1, minWidth: 0 }}><b>{CATEGORIES[q.category].label}</b><span>{q.address} · {districtName(q.district)}</span></div>
                <Priority p={p} showScore={false} /><ArrowRight size={14} className="go" />
              </Link>
            ))}
          </div>
          <div className="kpis" style={{ gridTemplateColumns: '1fr 1fr', margin: 0 }}>
            <Kpi icon={Clock} l="Past target" v={k.overdue} d={k.overdue ? 'Agent reminds first' : 'All on time'} tone={k.overdue ? 'bad' : 'good'} />
            <Kpi icon={Gauge} l="Median days to fix" v={k.median} dec={1} d="4.6 before PCC" tone="good" />
          </div>
          <Link to="/ops/health" className="card spot lift" style={{ padding: 16, display: 'flex', gap: 14, alignItems: 'center' }}>
            <HealthRing value={h.index} size={84} stroke={8} label="Health" />
            <div style={{ flex: 1 }}><b style={{ fontSize: 14 }}>City health</b><div className="tiny muted" style={{ marginTop: 3 }}>Weakest: {h.domains.slice().sort((a, b) => a.score - b.score)[0].label}</div></div>
            <ArrowRight size={15} className="dim" />
          </Link>
        </div>
      </div>
    </div>
  )
}

function NeedCard({ icon, c, title, why, to, tone }) {
  return (
    <Link to={to} className={`needcard ${tone || ''}`}>
      {c ? <CatIcon c={c} size={36} /> : <span className="ni">{icon}</span>}
      <div style={{ flex: 1, minWidth: 0 }}><b>{title}</b><span>{why}</span></div>
      <span className="btn sm primary">Decide</span>
    </Link>
  )
}

// Full-height map with a list of what is in view (Citizen-style).
export function LiveMap({ s, base, dept }) {
  const [dom, setDom] = useState('all')
  const [lvl, setLvl] = useState('all')
  const [sel, setSel] = useState(null)
  const open = s.requests.filter(q => isOpen(q) && (!dept || q.dept === dept))
  const shown = open.filter(q => dom === 'all' || CATEGORIES[q.category].domain === dom).map(q => ({ q, p: priorityOf(q, s) }))
    .filter(x => lvl === 'all' || x.p.level === lvl).sort((a, b) => b.p.score - a.p.score)
  return (
    <div className="mapscreen">
      <div className="ms-list card">
        <div style={{ padding: '16px 16px 10px' }}>
          <div className="eyebrow"><MapIcon size={13} />Live map{dept ? ` · ${DEPARTMENTS[dept].name}` : ''}</div>
          <h2 style={{ fontSize: 20, fontWeight: 780, letterSpacing: '-.02em' }}>{shown.length} open problems</h2>
          <div className="seg" style={{ marginTop: 12 }}>{[['all', 'All'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']].map(([k, l]) => <button key={k} className={lvl === k ? 'on' : ''} onClick={() => setLvl(k)}>{l}</button>)}</div>
          <div className="chips scroll" style={{ marginTop: 10 }}>
            <button className={`chip ${dom === 'all' ? 'on' : ''}`} onClick={() => setDom('all')}>All types</button>
            {Object.entries(DOMAINS).filter(([k]) => !dept || open.some(q => CATEGORIES[q.category].domain === k)).map(([k, d]) => <button key={k} className={`chip ${dom === k ? 'on' : ''}`} onClick={() => setDom(k)}>{d.label}</button>)}
          </div>
        </div>
        <div className="ms-items">
          {shown.slice(0, 80).map(({ q, p }, i) => (
            <button key={q.id} className={`ms-it ${sel === q.id ? 'on' : ''}`} style={{ animationDelay: `${Math.min(i, 14) * 25}ms` }} onMouseEnter={() => setSel(q.id)} onClick={() => navigate(base + q.id)}>
              <CatIcon c={q.category} size={34} />
              <span className="bd"><b>{CATEGORIES[q.category].label}</b><span>{q.address} · {districtName(q.district)}</span><span><Status s={q.status} /></span></span>
              <span className="rt"><i className={`lvl lv-${p.level}`} /><span className="mono">{q.reports.length}<small> rep.</small></span><span className="tiny muted">{ago(q.createdAt, s.now)}</span></span>
            </button>
          ))}
        </div>
      </div>
      <div className="ms-map">
        <MapView requests={shown.map(x => x.q)} selected={sel} onSelect={id => navigate(base + id)} now={s.now} height="100%" />
      </div>
    </div>
  )
}

function DeptLoad({ s }) {
  const rows = Object.entries(DEPARTMENTS).map(([k, d]) => {
    const open = s.requests.filter(q => q.dept === k && isOpen(q))
    const late = open.filter(q => s.now - q.createdAt > CATEGORIES[q.category].target * D).length
    const crews = s.crews.filter(c => c.dept === k)
    return { k, d, open: open.length, late, free: crews.filter(c => c.status === 'available').length, crews: crews.length }
  })
  const max = Math.max(...rows.map(r => r.open))
  return (
    <div className="card">
      <div className="cardhead"><h3>Workload by department</h3><span className="sub">open · crews free</span></div>
      <div style={{ padding: '6px 18px 14px' }}>
        {rows.map(r => (
          <div key={r.k} style={{ padding: '7px 0' }}>
            <div className="row small" style={{ marginBottom: 6, gap: 8 }}><b style={{ flex: 1, fontWeight: 600 }}>{r.d.name}</b>{r.late > 0 && <span className="pill bad" style={{ height: 20 }}>{r.late} late</span>}<span className="mono" style={{ fontWeight: 750, width: 28, textAlign: 'right' }}>{r.open}</span><span className="tiny muted" style={{ width: 52, textAlign: 'right' }}>{r.free}/{r.crews} free</span></div>
            <div className="hbar"><i style={{ width: `${(r.open / max) * 100}%`, background: r.late ? 'var(--amber)' : 'var(--tx)' }} /></div>
          </div>
        ))}
      </div>
    </div>
  )
}

function Kpi({ icon: I, l, v, d, tone, agent, dec = 0, suffix = '' }) {
  return (
    <div className={`card kpi spot ${agent ? 'agentk' : ''}`}>
      <div className="l"><I size={14} />{l}</div>
      <div className="v"><Num value={v} decimals={dec} />{suffix}</div>
      <div className={`d ${tone || ''}`}>{d}</div>
    </div>
  )
}

function DecisionRow({ icon, title, sub, to, warn }) {
  return (
    <Link to={to} className="drow">
      <span className={`dic ${warn ? 'warn' : ''}`}>{icon}</span>
      <span style={{ flex: 1, minWidth: 0 }}><b>{title}</b><span>{sub}</span></span>
      <ArrowRight size={14} className="go" />
    </Link>
  )
}

export function RequestTable({ rows, s, onWhy, base = '/ops/requests/' }) {
  return (
    <table className="table rtable">
      <thead><tr><th>Problem</th><th>Where</th><th>Owner</th><th>Priority</th><th>Signals</th><th>Status</th><th>Expected</th><th /></tr></thead>
      <tbody>
        {rows.map(({ q, p }, i) => (
          <tr key={q.id} className="click rowin" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }} onClick={() => navigate(base + q.id)}>
            <td><div className="row" style={{ gap: 10 }}><Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 40, aspectRatio: '1', borderRadius: 10, flex: 'none' }} /><div><b className="small" style={{ fontWeight: 650 }}>{CATEGORIES[q.category].label}</b><div className="id">{q.id}</div></div></div></td>
            <td className="small">{q.address}<div className="tiny muted">{districtName(q.district)}</div></td>
            <td className="small dim">{DEPARTMENTS[q.dept].short}</td>
            <td><Priority p={p} /></td>
            <td className="small dim"><span className="sig"><Users size={12} />{q.reports.length}</span><span className="sig"><ArrowUp size={12} />{q.upvotes}</span></td>
            <td><Status s={q.status} />{q.flags.includes('blocked') && <div className="tiny" style={{ color: 'var(--red)', marginTop: 3 }}>Crew flagged</div>}</td>
            <td className="small dim">{etaOf(q, s).text}</td>
            <td onClick={e => e.stopPropagation()}><button className="btn sm ghost rwhy" onClick={() => onWhy({ q, p })}><Info size={13} />Why</button></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Decisions({ s }) {
  const review = s.requests.filter(q => q.status === 'review')
  const esc = s.requests.filter(q => q.flags.includes('escalated') && isOpen(q))
  const props = s.proposals
  const [tab, setTab] = useState(props.some(p => p.status === 'pending') ? 'plans' : 'unsure')
  const done = s.audit.filter(a => ['review', 'approve', 'reject'].includes(a.kind) && a.actor !== 'agent').slice(0, 6)
  const tabs = [['unsure', 'AI is unsure', review.length], ['late', 'Late work', esc.length], ['plans', 'Plans to approve', props.filter(p => p.status === 'pending').length]]
  return (
    <div className="page">
      <div className="pagehead"><div><h1>Needs your decision</h1><p>Below {s.rules.threshold}% sure, the AI stops and asks you.</p></div></div>
      <div className="seg" style={{ marginBottom: 16 }}>{tabs.map(([k, l, n]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{n > 0 && <span className="pill" style={{ marginLeft: 6, height: 18, padding: '0 6px', background: 'var(--mintbg)', color: 'var(--mint)' }}>{n}</span>}</button>)}</div>
      {tab === 'unsure' && <div className="grid">{review.map(q => <ReviewCard key={q.id} q={q} s={s} />)}{!review.length && <Empty text="The AI is confident about everything right now." />}</div>}
      {tab === 'late' && <div className="grid">{esc.map(q => (
        <div key={q.id} className="card pad row spot" style={{ gap: 14 }}>
          <CatIcon c={q.category} size={40} />
          <div style={{ flex: 1 }}><b>{CATEGORIES[q.category].label} at {q.address}</b><div className="small muted" style={{ marginTop: 3 }}>{DEPARTMENTS[q.dept].name} has not scheduled it after {((s.now - q.createdAt) / D).toFixed(1)} days and one reminder. Target: {CATEGORIES[q.category].target} days.</div></div>
          <Link to={`/ops/requests/${q.id}`} className="btn primary">Open and act</Link>
        </div>
      ))}{!esc.length && <Empty text="Nothing is late. The AI reminds departments before anything reaches you." />}</div>}
      {tab === 'plans' && <div className="grid">{props.map(p => <ProposalCard key={p.id} p={p} s={s} />)}{!props.length && <Empty text="No plans waiting. During a snowstorm, the AI proposes route plans here." />}</div>}
      {done.length > 0 && (
        <div className="card" style={{ marginTop: 22 }}>
          <div className="cardhead"><h3>Decided recently</h3></div>
          {done.map(a => <div key={a.id} className="row small" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)' }}><Check size={14} color="var(--green)" /><span style={{ flex: 1 }}>{a.text}</span><span className="muted">{time(a.at)}</span>{a.before && !a.undone && <button className="btn sm ghost" onClick={() => undo(a.id)}><Undo2 size={13} />Undo</button>}</div>)}
        </div>
      )}
    </div>
  )
}
const Empty = ({ text }) => <div className="card empty"><CheckCircle2 size={24} color="var(--green)" /><div style={{ marginTop: 10, color: 'var(--tx2)' }}>{text}</div></div>

function ReviewCard({ q, s }) {
  const rep = s.reports.find(r => q.reports.includes(r.id))
  const opts = q.reviewKind === 'route'
    ? [[q.guess, `Send to ${DEPARTMENTS[q.guess].name}`, true], [q.alt, `Send to ${DEPARTMENTS[q.alt].name}`]]
    : q.reviewKind === 'category'
      ? [[q.guess, `It is a ${CATEGORIES[q.guess].label.toLowerCase()}`, true], [q.alt, `It is a ${CATEGORIES[q.alt].label.toLowerCase()} (urgent)`]]
      : [['merge', `Same problem as ${q.guess}: merge`, true], ['new', 'Different problem: keep separate']]
  return (
    <div className="card spot" style={{ overflow: 'hidden' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '200px minmax(0, 1fr) minmax(0, 1.15fr)' }}>
        <Photo c={q.category} seed={2} style={{ borderRadius: 0, aspectRatio: 'auto', height: '100%', minHeight: 200 }} />
        <div style={{ padding: 18, borderRight: '1px solid var(--line)' }}>
          <div className="row" style={{ marginBottom: 10, gap: 8, flexWrap: 'wrap' }}><span className="id" style={{ whiteSpace: 'nowrap' }}>{q.id}</span><span className="tiny muted">{q.address} · {ago(q.createdAt, s.now)}</span></div>
          <div className="small muted" style={{ marginBottom: 6 }}>Resident wrote</div>
          <p style={{ fontSize: 15, lineHeight: 1.5 }}>“{rep?.text}”</p>
          <div className="tiny muted" style={{ marginTop: 8 }}>{rep?.residentName} · {rep?.channel}</div>
        </div>
        <div style={{ padding: 18 }}>
          <div className="row small" style={{ marginBottom: 8, color: 'var(--mint)', fontWeight: 700 }}><Sparkles size={14} />Why the AI stopped<span className="spacer" /><Conf v={q.confidence} /></div>
          <p className="small dim" style={{ lineHeight: 1.55 }}>{q.reviewNote}</p>
          <div className="col" style={{ gap: 8, marginTop: 14 }}>
            {opts.map(([v, l, best]) => (
              <button key={v} className={`btn ${best ? 'primary' : ''}`} style={{ justifyContent: 'flex-start', height: 'auto', minHeight: 38, padding: '8px 16px', whiteSpace: 'normal', lineHeight: 1.3 }} onClick={() => decideReview(q.id, v)}>
                {best ? <Sparkles size={14} /> : <ArrowRight size={14} />}<span style={{ flex: 1, textAlign: 'left' }}>{l}</span>{best && <span style={{ fontSize: 10.5, opacity: .75, whiteSpace: 'nowrap', flex: 'none' }}>AI's pick</span>}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function ProposalCard({ p, s }) {
  const H = 3600e3
  const max = Math.max(...p.diff.map(d => (d.after - p.at) / H))
  const rows = [...p.diff].sort((a, b) => (a.after - b.after))
  const pending = p.status === 'pending'
  return (
    <div className="card" style={pending ? { borderColor: 'rgba(var(--acc), .35)', boxShadow: '0 0 40px -20px var(--mintglow)' } : null}>
      <div className="cardhead">
        <AgentMark size="sm" /><h3>{p.title}</h3>
        <span className="right">{pending ? <span className="pill agent"><span className="dot" />Waiting for your approval</span> : <span className={`pill ${p.status === 'approved' ? 'ok' : ''}`}>{p.status === 'approved' ? `Approved by ${p.decidedBy}` : `Rejected by ${p.decidedBy}`}</span>}</span>
      </div>
      <div style={{ padding: 18 }}>
        <p style={{ fontSize: 14.5, lineHeight: 1.55 }}>{p.summary}</p>
        <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>{p.checks.map((c, i) => <span key={i} className="pill ok" style={{ height: 26 }}><Check size={13} />{c.text}</span>)}</div>
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1fr)', marginTop: 18, gap: 24 }}>
          <div>
            <div className="row small" style={{ marginBottom: 10 }}><b>When each street will be plowed</b><span className="spacer" /><span className="row tiny muted" style={{ gap: 10 }}><span className="row" style={{ gap: 4 }}><i style={{ width: 10, height: 3, background: 'rgba(var(--ink), .25)', borderRadius: 2 }} />current</span><span className="row" style={{ gap: 4 }}><i style={{ width: 10, height: 3, background: 'var(--mint)', borderRadius: 2 }} />proposed</span></span></div>
            {rows.map((d, i) => {
              const b = (d.before - p.at) / H, a = (d.after - p.at) / H
              const late = d.delta > 0.25
              return (
                <div key={d.street} className="row rowin" style={{ gap: 10, padding: '3px 0', animationDelay: `${i * 30}ms` }}>
                  <span className="small" style={{ width: 118, fontWeight: late ? 650 : 500, color: late ? 'var(--tx)' : 'var(--tx2)' }}>{d.name}</span>
                  <span style={{ flex: 1, position: 'relative', height: 14 }}>
                    <i style={{ position: 'absolute', top: 2, left: 0, height: 3, borderRadius: 2, width: `${(b / max) * 100}%`, background: 'rgba(var(--ink), .22)' }} />
                    <i style={{ position: 'absolute', top: 8, left: 0, height: 3, borderRadius: 2, width: `${(a / max) * 100}%`, background: late ? 'var(--amber)' : 'var(--mint)' }} />
                  </span>
                  <span className="tiny mono" style={{ width: 60, textAlign: 'right', color: late ? 'var(--amber)' : 'var(--tx3)', fontWeight: 700 }}>{late ? `+${d.delta.toFixed(1)} h` : 'same'}</span>
                </div>
              )
            })}
          </div>
          <div>
            <div className="small" style={{ marginBottom: 10 }}><b>Longest wait by district</b></div>
            {DISTRICTS.map(dd => { const hh = p.byDistrict[dd.id] || 0; return (
              <div key={dd.id} className="row" style={{ gap: 10, padding: '4px 0' }}>
                <span className="small dim" style={{ width: 84 }}>{dd.name}</span>
                <span className="hbar" style={{ flex: 1 }}><i style={{ width: `${(hh / max) * 100}%`, background: 'var(--mint)' }} /></span>
                <span className="tiny mono" style={{ width: 40, textAlign: 'right', fontWeight: 700 }}>{hh.toFixed(1)} h</span>
              </div>
            ) })}
            <div className="callout" style={{ marginTop: 14, fontSize: 12.5 }}><Info size={15} style={{ flex: 'none', marginTop: 1 }} />Within each road type, districts that waited longest this year go first, so the delay is shared instead of landing on one neighborhood.</div>
          </div>
        </div>
      </div>
      {pending && (
        <div className="row" style={{ padding: '14px 18px', borderTop: '1px solid var(--line)', gap: 8 }}>
          <span className="small muted" style={{ marginRight: 'auto' }}>Approving texts new times to residents on {p.diff.filter(d => d.delta > 0.25).length} streets and sends the new order to drivers.</span>
          <button className="btn" onClick={() => decideProposal(p.id, false)}><X size={14} />Keep current plan</button>
          <button className="btn primary" onClick={() => decideProposal(p.id, true)}><Check size={14} />Approve new plan</button>
        </div>
      )}
    </div>
  )
}

const STATUS_FILTER = { open: q => isOpen(q), review: q => q.status === 'review', new: q => q.status === 'new', sched: q => ['accepted', 'scheduled'].includes(q.status), in_progress: q => q.status === 'in_progress', resolved: q => q.status === 'resolved', closed: q => q.status === 'closed', all: () => true }
function Requests({ s }) {
  const init = new URLSearchParams(location.search).get('s')
  const [f, setF] = useState({ status: STATUS_FILTER[init] ? init : 'open', dept: 'all', domain: 'all', q: '' })
  const [why, setWhy] = useState(null)
  const base = s.requests.filter(q => q.status !== 'merged')
    .filter(q => f.dept === 'all' || q.dept === f.dept)
    .filter(q => f.domain === 'all' || CATEGORIES[q.category].domain === f.domain)
    .filter(q => !f.q || (q.id + q.address + CATEGORIES[q.category].label + districtName(q.district)).toLowerCase().includes(f.q.toLowerCase()))
  const rows = base.filter(STATUS_FILTER[f.status]).map(q => ({ q, p: priorityOf(q, s) })).sort((a, b) => b.p.score - a.p.score)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const TABS = [['open', 'Open', Radar], ['review', 'Needs you', Inbox], ['new', 'With departments', Building2], ['sched', 'Booked', Clock], ['in_progress', 'Crew on site', Wrench], ['resolved', 'Awaiting resident', Smartphone], ['closed', 'Closed', BadgeCheck]]
  return (
    <div className="page wide">
      <div className="pagehead"><div><h1>All requests</h1><p>Sorted by the agent with your priority rules. Click any row for the full loop.</p></div>
        <div className="actions"><Link to="/ops/map" className="btn"><MapIcon size={15} />Map view</Link></div></div>
      <div className="card">
        <div className="rtabs">
          {TABS.map(([k, l, I]) => { const n = base.filter(STATUS_FILTER[k]).length; return (
            <button key={k} className={f.status === k ? 'on' : ''} onClick={() => set('status', k)}><I size={14} />{l}<span className="n">{n}</span></button>
          ) })}
        </div>
        <div className="rfilters">
          <div className="rsearch"><Search size={15} /><input placeholder="Search address, neighborhood, ID or type" value={f.q} onChange={e => set('q', e.target.value)} />{f.q && <button onClick={() => set('q', '')} aria-label="Clear"><X size={13} /></button>}</div>
          <label className="rsel"><span>Type</span><select value={f.domain} onChange={e => set('domain', e.target.value)}><option value="all">All types</option>{Object.entries(DOMAINS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</select></label>
          <label className="rsel"><span>Owner</span><select value={f.dept} onChange={e => set('dept', e.target.value)}><option value="all">All departments</option>{Object.entries(DEPARTMENTS).map(([k, d]) => <option key={k} value={k}>{d.name}</option>)}</select></label>
          <span className="spacer" /><span className="tiny muted"><Num value={rows.length} /> shown</span>
        </div>
        <RequestTable rows={rows.slice(0, 120)} s={s} onWhy={setWhy} />
        {!rows.length && <div className="empty">No requests match. Try another stage or clear the search.</div>}
      </div>
      {why && <WhyModal q={why.q} p={why.p} onClose={() => setWhy(null)} />}
    </div>
  )
}

function Settings({ s }) {
  const w = s.rules.weights
  const base = useRef(null)
  const ranked = s.requests.filter(q => ['new', 'accepted'].includes(q.status)).map(q => ({ q, p: priorityOf(q, s) })).sort((a, b) => b.p.score - a.p.score)
  if (!base.current) base.current = ranked.map(x => x.q.id)
  const [dirty, setDirty] = useState(false)
  const totalW = Object.values(w).reduce((a, b) => a + b, 0) || 1
  const HELP = { safety: 'How dangerous it is, plus schools and hospitals nearby', community: 'Votes and number of reports from residents', age: 'Time open compared with the target for that type', resources: 'Whether the department has crews free', equity: 'Boost for districts that waited longer than the city median' }
  return (
    <div className="page wide">
      <div className="pagehead"><div><h1>Priority rules</h1><p>Drag a slider, preview the new order, then apply.</p></div>
        <div className="actions"><button className="btn" onClick={() => { Object.entries({ safety: 35, community: 15, age: 20, resources: 15, equity: 15 }).forEach(([k, v]) => setWeight(k, v)); setDirty(true) }}>Restore defaults</button><button className="btn primary" disabled={!dirty} onClick={() => { commitWeights(base.current.slice(0, 5)); base.current = ranked.map(x => x.q.id); setDirty(false) }}>Apply to the city</button></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(300px, .85fr) minmax(0, 1.15fr)', alignItems: 'start' }}>
        <div className="grid">
          <div className="card pad">
            <h3 style={{ fontSize: 14.5, marginBottom: 4 }}>What matters most</h3>
            <p className="small muted" style={{ marginBottom: 16 }}>Each factor's share of the 0–100 score.</p>
            {Object.keys(w).map(k => (
              <div key={k} style={{ marginBottom: 18 }}>
                <div className="row small"><b>{FACTOR_LABEL[k]}</b><span className="spacer" /><span className="mono" style={{ fontWeight: 750, color: 'var(--mint)' }}>{Math.round((w[k] / totalW) * 100)}%</span></div>
                <div className="tiny muted" style={{ margin: '2px 0 8px' }}>{HELP[k]}</div>
                <input type="range" min="0" max="60" value={w[k]} onChange={e => { setWeight(k, +e.target.value); setDirty(true) }} aria-label={FACTOR_LABEL[k]} />
              </div>
            ))}
          </div>
          <div className="card pad">
            <h3 style={{ fontSize: 14.5, marginBottom: 16 }}>Guardrails</h3>
            <div style={{ marginBottom: 20 }}>
              <div className="row small"><b>AI acts alone above</b><span className="spacer" /><span className="mono" style={{ fontWeight: 750, color: 'var(--mint)' }}>{s.rules.threshold}% sure</span></div>
              <div className="tiny muted" style={{ margin: '2px 0 8px' }}>Below this, the decision comes to you.</div>
              <input type="range" min="60" max="98" value={s.rules.threshold} onChange={e => setRule('threshold', +e.target.value)} aria-label="Confidence threshold" />
            </div>
            <div>
              <div className="row small"><b>Fairness gap between districts</b><span className="spacer" /><span className="mono" style={{ fontWeight: 750, color: 'var(--mint)' }}>{s.rules.equityGap.toFixed(1)} days</span></div>
              <div className="tiny muted" style={{ margin: '2px 0 8px' }}>If a district waits this much longer than the city median, the AI boosts its requests and tells you.</div>
              <input type="range" min="0.5" max="3" step="0.1" value={s.rules.equityGap} onChange={e => setRule('equityGap', +e.target.value)} aria-label="Equity gap" />
            </div>
          </div>
        </div>
        <div className="card">
          <div className="cardhead"><AgentMark size="sm" /><h3>Live preview: next 12 jobs to schedule</h3></div>
          <table className="table">
            <thead><tr><th style={{ width: 54 }}>Rank</th><th>Problem</th><th>Priority</th><th style={{ width: 70 }}>Moved</th></tr></thead>
            <tbody>
              {ranked.slice(0, 12).map(({ q, p }, i) => {
                const d = base.current.indexOf(q.id) - i
                return (
                  <tr key={q.id} style={{ transition: 'background .4s', background: d ? 'rgba(var(--acc), .04)' : undefined }}>
                    <td className="mono" style={{ fontWeight: 750 }}>{i + 1}</td>
                    <td><div className="row" style={{ gap: 9 }}><CatIcon c={q.category} size={26} /><div style={{ minWidth: 0 }}><b className="small">{CATEGORIES[q.category].label}</b><div className="tiny muted">{q.address} · {districtName(q.district)}</div></div></div></td>
                    <td><Priority p={p} /></td>
                    <td className="small" style={{ fontWeight: 750, color: d > 0 ? 'var(--green)' : d < 0 ? 'var(--red)' : 'var(--tx3)' }}>{d > 0 ? <span className="row" style={{ gap: 2 }}><ArrowUp size={13} />{d}</span> : d < 0 ? <span className="row" style={{ gap: 2 }}><ArrowDown size={13} />{-d}</span> : <Minus size={13} />}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function HistoryPage({ s }) {
  const [who, setWho] = useState('all')
  const rows = s.audit.filter(a => who === 'all' || (who === 'agent' ? a.actor === 'agent' : a.actor !== 'agent'))
  return (
    <div className="page wide">
      <div className="pagehead"><div><h1>Activity log</h1><p>Every action, with its reason. Anything can be undone.</p></div>
        <div className="actions"><div className="seg">{[['all', 'Everyone'], ['agent', 'AI only'], ['people', 'People only']].map(([k, l]) => <button key={k} className={who === k ? 'on' : ''} onClick={() => setWho(k)}>{l}</button>)}</div></div>
      </div>
      <div className="card">
        <table className="table">
          <thead><tr><th style={{ width: 96 }}>When</th><th style={{ width: 140 }}>Who</th><th style={{ width: '42%' }}>What happened</th><th>Why</th><th style={{ width: 90 }} /></tr></thead>
          <tbody>
            {rows.slice(0, 150).map((a, i) => (
              <tr key={a.id} className="rowin" style={{ opacity: a.undone ? .5 : 1, animationDelay: `${Math.min(i, 15) * 20}ms` }}>
                <td className="tiny muted">{dayTime(a.at)}</td>
                <td className="small">{a.actor === 'agent' ? <span className="row" style={{ gap: 7 }}><AgentMark size="sm" />PCC agent</span> : <span className="row" style={{ gap: 7, fontWeight: 600 }}><span className="agentmark sm" style={{ background: 'var(--bluebg)', color: 'var(--blue)', boxShadow: 'none' }}><Users size={11} /></span>{a.actor}</span>}</td>
                <td className="small" style={{ fontWeight: 550, textDecoration: a.undone ? 'line-through' : 'none' }}><span className="row" style={{ gap: 7 }}><span style={{ color: 'var(--tx3)' }}><FeedIcon kind={a.kind} size={13} /></span>{a.text}</span>{a.tool && <span className="toolchip" style={{ marginTop: 5 }}>{a.tool}</span>}</td>
                <td className="small muted">{a.why}</td>
                <td>{a.undone ? <span className="pill">Undone</span> : a.before ? <button className="btn sm" onClick={() => undo(a.id)}><Undo2 size={13} />Undo</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
