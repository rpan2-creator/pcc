import { useState, useRef, useEffect } from 'react'
import { HeartPulse, Sparkles, TrendingUp, TrendingDown, MapPin, Wallet, Info, AlertTriangle, ArrowRight, X } from 'lucide-react'
import { healthOf, isOpen, priorityOf } from '../store.js'
import { CATEGORIES, DOMAINS, DEPARTMENTS, districtName } from '../data/city.js'
import { HealthRing, healthColor, CatIcon, Num, AgentMark, Modal, ModalHead } from '../components/ui.jsx'
import MapView from '../components/MapView.jsx'
import { time, day } from '../format.js'
import { openDrawer } from '../session.js'

const D = 864e5
// Illustrative budget figures for the concept (FY2026, $M). Not real city budget data.
export const BUDGET = [
  { key: 'streets', spent: 4.1, budget: 6.0 }, { key: 'traffic', spent: 1.6, budget: 2.2 }, { key: 'water', spent: 5.3, budget: 6.4 },
  { key: 'clean', spent: 3.4, budget: 4.0 }, { key: 'parks', spent: 1.2, budget: 1.9 }, { key: 'housing', spent: 0.9, budget: 1.3 }, { key: 'winter', spent: 0.7, budget: 2.1 },
]
const TREND = [69, 70, 68, 71, 72, 71, 73, 72, 74, 75, 76]

const INFO = {
  index: ['City health index', 'Each service area scores 0–100. The index is their average, weighted by how much work each has open (open requests + 4).', 'All open requests in the city, plus requests closed in the last 30 days', 'Live, from this week'],
  onTime: ['On time', 'Closed requests whose fix came within the city’s promise ÷ all closed requests in that area.', 'Requests closed and confirmed in the last 30 days. Shown as “—” when nothing has closed yet, because 0% would be wrong.', 'Last 30 days'],
  late: ['Late', 'Open requests past the date promised to residents. Ones already booked with a crew count a third.', 'Open requests in the area', 'Live'],
  area: ['Area score', '100, minus points for late work and for how old open work is and how much is waiting, plus points for fixes delivered on time.', 'Open requests in the area, closed ones for the on-time part', 'Live'],
}

export default function Health({ s, head, part = 'overview' }) {
  const [info, setInfo] = useState(null)
  const [hood, setHood] = useState(null)
  const h = healthOf(s)
  const trend = [...TREND, h.index]
  const open = s.requests.filter(isOpen)
  const worst = [...h.domains].sort((a, b) => a.score - b.score)
  const avgWait = h.districts.reduce((a, d) => a + d.wait, 0) / h.districts.length
  const maxWait = Math.max(...h.districts.map(d => d.wait))
  const lagging = h.districts.filter(d => d.wait - avgWait > s.rules.equityGap)
  const hot = open.map(q => ({ q, p: priorityOf(q, s) })).filter(x => x.q.status !== 'review').sort((a, b) => b.p.score - a.p.score).slice(0, 5)
  const w = 520, hgt = 170, min = Math.floor((Math.min(...trend) - 6) / 10) * 10, max = Math.ceil((Math.max(...trend) + 4) / 10) * 10
  const pts = trend.map((v, i) => [i * (w / (trend.length - 1)), hgt - ((v - min) / (max - min)) * hgt])
  const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')
  return (
    <div className="page" style={{ maxWidth: 1400 }}>
      {head}
      <div className="demo-mark">Demo data · simulated city · updated {day(s.now)} {time(s.now)}</div>
      {info && <KpiInfo k={info} onClose={() => setInfo(null)} now={s.now} />}

      <div className="card hl-top">
        <div className="ht-ring">
          <button className="kpi-i" onClick={() => setInfo('index')} aria-label="How the city health index is calculated"><Info size={14} /></button>
          <HealthRing value={h.index} size={196} stroke={13} label="City health index" sub="out of 100" brand />
          <div className="row small" style={{ gap: 6, color: h.index >= TREND[TREND.length - 1] ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>{h.index >= TREND[TREND.length - 1] ? <TrendingUp size={15} /> : <TrendingDown size={15} />}{h.index >= TREND[TREND.length - 1] ? '+' : ''}{h.index - TREND[TREND.length - 1]} since last week</div>
          <div className="ht-scale"><span className="s1">80+ healthy</span><span className="s2">65–79 fair</span><span className="s3">50–64 strained</span><span className="s4">&lt;50 failing</span></div>
        </div>
        <div className="ht-chart">
          <div className="row" style={{ marginBottom: 4 }}><b>Last 12 weeks</b><span className="spacer" /><span className="tiny muted">hover the line · this week is live</span></div>
          <Trend trend={trend} />
          <div className="callout" style={{ marginTop: 8 }}>
            <AgentMark size="sm" />
            <span><b>What the AI sees: </b>{worst[0].label} is the weakest area ({worst[0].score}), with {worst[0].overdue} of {worst[0].open} requests past target. {lagging.length ? `${lagging.map(d => d.name).join(' and ')} wait${lagging.length === 1 ? 's' : ''} noticeably longer than the city average, so their requests get an equity boost.` : 'Wait times are even across districts.'}</span>
          </div>
        </div>
      </div>

      <div className="domgrid">
        {h.domains.map((d, i) => {
          const cats = Object.entries(CATEGORIES).filter(([, c]) => c.domain === d.key)
          return (
            <div key={d.key} className="card spot lift rowin" style={{ padding: 16, animationDelay: `${i * 50}ms` }}>
              <div className="row" style={{ gap: 8 }}><b className="small" style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={d.label}>{d.label}</b><button className="kpi-l" onClick={() => setInfo('area')} title="How this score is made"><b className="mono" style={{ fontSize: 22, color: healthColor(d.score), letterSpacing: '-.03em' }}><Num value={d.score} /></b></button></div>
              <div className="hbar spec" style={{ margin: '12px 0' }}><i style={{ width: `${d.score}%`, backgroundSize: `${10000 / Math.max(d.score, 1)}% 100%` }} /></div>
              <div className="tiny muted"><b style={{ color: 'var(--tx)' }}>{d.open}</b> open · <button className="kpi-l" onClick={() => setInfo('late')}><b style={{ color: d.overdue ? 'var(--red)' : 'var(--tx)' }}>{d.overdue}</b> late</button> · <button className="kpi-l" onClick={() => setInfo('onTime')}><b style={{ color: 'var(--tx)' }}>{d.onTime === null ? '—' : `${d.onTime}%`}</b> on time</button></div>
              <div className="row" style={{ gap: 6, marginTop: 12, flexWrap: 'wrap' }}>{cats.map(([k]) => <span key={k} title={CATEGORIES[k].label}><CatIcon c={k} size={30} /></span>)}</div>
            </div>
          )
        })}
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 8, background: 'linear-gradient(135deg, var(--mintbg), transparent)' }}>
          <Info size={18} color="var(--mint)" />
          <b className="small">How the score works</b>
          <p className="tiny dim" style={{ lineHeight: 1.5 }}>Each area starts at 100 and loses points for late requests, old open work and backlog size, and gains for fixes delivered on time. The city index weights areas by how much work is open.</p>
        </div>
      </div>

      <HoodMap s={s} h={h} hood={hood} setHood={setHood} />

      <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', alignItems: 'start' }}>
        <div className="card">
          <div className="cardhead"><Wallet size={15} /><h3>Where the money goes</h3><span className="sub">FY2026 · illustrative</span></div>
          <div style={{ padding: '12px 16px' }}>
            {BUDGET.map(b => (
              <div key={b.key} style={{ padding: '7px 0' }}>
                <div className="row small" style={{ marginBottom: 5 }}><span style={{ flex: 1, fontWeight: 600 }}>{DOMAINS[b.key].label}</span><span className="mono dim">${b.spent.toFixed(1)}M <span className="muted">/ {b.budget.toFixed(1)}</span></span></div>
                <div className="hbar"><i style={{ width: `${(b.spent / b.budget) * 100}%`, background: 'var(--tx2)' }} /></div>
              </div>
            ))}
            <div className="tiny muted" style={{ marginTop: 8 }}>Spend to date against the annual budget for each service area. Demo figures.</div>
          </div>
        </div>
        <div className="card">
          <div className="cardhead"><AlertTriangle size={15} /><h3>Hotspots to watch</h3></div>
          {hot.map(({ q, p }) => (
            <div key={q.id} className="row" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)', gap: 10, cursor: 'pointer' }} onClick={() => openDrawer(q.id)}>
              <CatIcon c={q.category} size={30} />
              <div style={{ flex: 1, minWidth: 0 }}><b className="small" style={{ fontWeight: 600 }}>{CATEGORIES[q.category].label}</b><div className="tiny muted">{q.address} · {districtName(q.district)} · {q.upvotes} votes</div></div>
              <span className="mono small" style={{ fontWeight: 750, color: p.level === 'high' ? 'var(--red)' : 'var(--amber)' }}>{p.score}</span>
            </div>
          ))}
          <div className="tiny muted" style={{ padding: '10px 16px', borderTop: '1px solid var(--line)' }}><Sparkles size={11} style={{ verticalAlign: -1 }} /> Forecast: freezing nights this week usually add 15–20 new potholes. Public Works has 2 crews free.</div>
        </div>
      </div>
    </div>
  )
}

// X5: every number can say how it was made.
function KpiInfo({ k, onClose, now }) {
  const [t, f, d, p] = INFO[k]
  return (
    <Modal onClose={onClose} width={480}>
      <ModalHead icon={<span className="ni"><Info size={17} /></span>} title={`How “${t}” is calculated`} onClose={onClose} />
      <div className="mb kpiinfo">
        <div><small>Formula</small><p>{f}</p></div>
        <div><small>Counted from</small><p>{d}</p></div>
        <div><small>Period</small><p>{p}</p></div>
        <div><small>Last updated</small><p>{day(now)} {time(now)} · recalculated after every change</p></div>
      </div>
    </Modal>
  )
}

// MP5: fairness is a map question. Each neighbourhood is coloured by how long its open work waits.
export const waitColor = (w, avg, gap) => w - avg > gap ? 'rgba(232,128,107,.6)' : w > avg ? 'rgba(237,184,118,.55)' : 'rgba(157,194,208,.55)'
export function HoodMap({ s, h, hood, setHood, title = 'Neighborhoods by days waiting', height = 420 }) {
  const avg = h.districts.reduce((a, d) => a + d.wait, 0) / h.districts.length
  const hoods = h.districts.map(d => ({ id: d.id, ll: d.ll, color: waitColor(d.wait, avg, s.rules.equityGap), label: `${d.wait.toFixed(1)} d`, on: d.id === hood }))
  const d = h.districts.find(x => x.id === hood)
  return (
    <div className="card hoodmap" style={{ marginBottom: 14 }}>
      <div className="cardhead"><MapPin size={15} /><h3>{title}</h3><span className="sub">average age of open requests · click a neighborhood</span>
        <span className="right hm-key"><span><i style={{ background: 'rgba(157,194,208,.55)' }} />at or below average</span><span><i style={{ background: 'rgba(237,184,118,.55)' }} />above average</span><span><i style={{ background: 'rgba(232,128,107,.6)' }} />over {s.rules.equityGap.toFixed(1)} d above · boosted</span></span></div>
      <div className="hm-body">
        <div style={{ padding: 8, flex: 1, minWidth: 0 }}><MapView requests={[]} hoods={hoods} onHood={setHood} now={s.now} height={height} legend={false} /></div>
        <div className="hm-side">
          {d ? <>
            <div className="tiny muted" style={{ fontWeight: 700 }}>Neighborhood</div>
            <b className="hm-name">{d.name}</b>
            <div className="hm-big" style={{ color: waitColor(d.wait, avg, s.rules.equityGap) }}>{d.wait.toFixed(1)}<small> days waiting</small></div>
            <div className="hm-row"><span>Open requests</span><b>{d.open}</b></div>
            <div className="hm-row"><span>High priority</span><b>{d.high}</b></div>
            <div className="hm-row"><span>Most common</span><b>{d.top || '—'}</b></div>
            <div className="hm-row"><span>City average</span><b>{avg.toFixed(1)} d</b></div>
            <p className="tiny dim" style={{ marginTop: 10, lineHeight: 1.5 }}>{d.wait - avg > s.rules.equityGap ? `Waits ${(d.wait - avg).toFixed(1)} days longer than average, so the AI gives its requests an equity boost.` : 'Within the fairness gap set in Rules.'}</p>
            <button className="btn sm" style={{ marginTop: 10 }} onClick={() => setHood(null)}><X size={13} />Clear</button>
          </> : <>
            <AgentMark size="sm" />
            <p className="small dim" style={{ lineHeight: 1.55, marginTop: 8 }}>{h.districts.filter(x => x.wait - avg > s.rules.equityGap).map(x => x.name).join(' and ') || 'No neighborhood'} {h.districts.filter(x => x.wait - avg > s.rules.equityGap).length === 1 ? 'waits' : 'wait'} noticeably longer than the city average of {avg.toFixed(1)} days.</p>
            <p className="tiny muted" style={{ marginTop: 10 }}>Pick a circle on the map to see a neighborhood.</p>
          </>}
        </div>
      </div>
    </div>
  )
}

// The trend draws itself in; hovering shows each week's value with a guide line.
function Trend({ trend }) {
  const [hov, setHov] = useState(null)
  const box = useRef(null), [cw, setCw] = useState(600)
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(([e]) => setCw(e.contentRect.width)); ro.observe(el); return () => ro.disconnect() }, [])
  const w = Math.max(320, cw - 40), hgt = 200
  const min = Math.floor((Math.min(...trend) - 6) / 10) * 10, max = Math.ceil((Math.max(...trend) + 4) / 10) * 10
  const pts = trend.map((v, i) => [i * (w / (trend.length - 1)), hgt - ((v - min) / (max - min)) * hgt])
  const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ')
  const move = e => { const r = e.currentTarget.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * (w + 40) - 12; setHov(Math.max(0, Math.min(trend.length - 1, Math.round(x / (w / (trend.length - 1)))))) }
  const hp = hov !== null && pts[hov]
  return (
    <div ref={box} className="trend-box"><svg className="trend" viewBox={`-12 -14 ${w + 40} ${hgt + 34}`} width={w + 40} height={hgt + 34} onMouseMove={move} onMouseLeave={() => setHov(null)}>
      <defs>
        <linearGradient id="tg-a" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#F07A62" stopOpacity=".08" /><stop offset=".5" stopColor="#F5B871" stopOpacity=".07" /><stop offset="1" stopColor="#A9CBD8" stopOpacity=".11" /></linearGradient>
        <linearGradient id="tg-fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <mask id="tg-m"><rect x="-12" y="-14" width={w + 40} height={hgt + 34} fill="url(#tg-fade)" /></mask>
        <linearGradient id="tg-l" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stopColor="#F07A62" stopOpacity=".5" /><stop offset=".5" stopColor="#F5B871" stopOpacity=".55" /><stop offset="1" stopColor="#A9CBD8" stopOpacity=".75" /></linearGradient>
      </defs>
      {[min + 10, max - 10].filter((v, i, a) => a.indexOf(v) === i && v > min && v < max).map(v => <g key={v}><line x1="0" x2={w} y1={hgt - ((v - min) / (max - min)) * hgt} y2={hgt - ((v - min) / (max - min)) * hgt} stroke="rgba(var(--ink), .07)" strokeDasharray="3 4" /><text x={w + 6} y={hgt - ((v - min) / (max - min)) * hgt + 4} fontSize="10" fill="var(--tx3)">{v}</text></g>)}
      <path className="tr-area" d={`${path} L ${w} ${hgt} L 0 ${hgt} Z`} fill="url(#tg-a)" mask="url(#tg-m)" />
      <path className="tr-line" d={path} fill="none" stroke="url(#tg-l)" strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" pathLength="1" />
      {pts.map((p, i) => <circle key={i} className="tr-dot" cx={p[0]} cy={p[1]} r={hov === i ? 5 : 2.6} style={{ animationDelay: `${0.9 + i * 0.05}s` }} fill={i === pts.length - 1 ? '#A9CBD8' : 'var(--tx2)'} />)}
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="9" fill="none" stroke="#A9CBD8" strokeOpacity=".5"><animate attributeName="r" values="5;12;5" dur="2.4s" repeatCount="indefinite" /><animate attributeName="stroke-opacity" values=".6;0;.6" dur="2.4s" repeatCount="indefinite" /></circle>
      {hp && <g className="tr-hov">
        <line x1={hp[0]} x2={hp[0]} y1={-6} y2={hgt} stroke="rgba(var(--ink), .25)" strokeDasharray="2 3" />
        <g transform={`translate(${Math.min(w - 70, Math.max(0, hp[0] - 35))} ${Math.max(-12, hp[1] - 40)})`}><rect width="70" height="26" rx="8" fill="var(--s3)" stroke="rgba(var(--ink), .15)" /><text x="35" y="17" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--tx)">W{hov + 38} · {trend[hov]}</text></g>
      </g>}
      {pts.map((p, i) => i % 2 === 1 && <text key={'t' + i} x={p[0]} y={hgt + 18} fontSize="10" fill="var(--tx3)" textAnchor="middle">W{i + 38}</text>)}
    </svg></div>
  )
}
