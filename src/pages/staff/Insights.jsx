import { HeartPulse, Scale, Repeat, MapPin, Landmark, Sparkles, Info } from 'lucide-react'
import { useStore, healthOf, isOpen, EQUITY } from '../../store.js'
import { CATEGORIES, DISTRICTS } from '../../data/city.js'
import { AgentMark, CatIcon, Num } from '../../components/ui.jsx'
import MapView from '../../components/MapView.jsx'
import { openDrawer } from '../../session.js'
import Health, { HoodMap } from '../Health.jsx'
import { useState } from 'react'
import Head from './Head.jsx'

const TABS = [['/ops/insights', 'Overview', HeartPulse], ['/ops/insights/equity', 'Equity', Scale], ['/ops/insights/repeat', 'Repeat problems', Repeat]]

export default function Insights({ sub }) {
  const s = useStore()
  if (sub === 'equity') return <Equity s={s} />
  if (sub === 'repeat') return <RepeatPage />
  return <Health s={s} head={<Head title="Insights" sub="One live score across every city service. It moves with every confirmed fix." tabs={TABS} />} />
}

function Equity({ s }) {
  const h = healthOf(s)
  const [hood, setHood] = useState(null)
  const avg = h.districts.reduce((a, d) => a + d.wait, 0) / h.districts.length
  const max = Math.max(...h.districts.map(d => d.wait))
  const rows = [...h.districts].sort((a, b) => b.wait - a.wait)
  const lag = rows.filter(d => d.wait - avg > s.rules.equityGap)
  const open = s.requests.filter(isOpen)
  return (
    <div className="page wide">
      <Head title="Insights" sub="How long each neighborhood waits. Districts that wait longer get a priority boost." tabs={TABS} />
      <div className="demo-mark">Demo data · simulated city</div>
      <div className="callout ai" style={{ marginBottom: 14 }}>
        <AgentMark size="sm" />
        <span>{lag.length ? <><b>{lag.map(d => d.name).join(', ')}</b> wait{lag.length === 1 ? 's' : ''} more than {s.rules.equityGap.toFixed(1)} days longer than the city average of {avg.toFixed(1)} days, so {lag.length === 1 ? 'its' : 'their'} requests are boosted.</> : <>Every district is within {s.rules.equityGap.toFixed(1)} days of the city average ({avg.toFixed(1)} days).</>} The threshold is set in AI oversight → Rules.</span>
      </div>
      <div className="grid two-col eqgrid" style={{ '--a': '.8fr' }}>
        <div className="card">
          <div className="cardhead"><MapPin size={15} /><h3>Average days waiting, by neighborhood</h3><span className="sub">open requests now</span></div>
          <div style={{ padding: '10px 18px 16px' }}>
            {rows.map((d, i) => {
              const boosted = d.wait - avg > s.rules.equityGap
              return (
                <div key={d.id} className={`eqrow rowin ${hood === d.id ? 'on' : ''}`} style={{ animationDelay: `${i * 25}ms`, cursor: 'pointer' }} onClick={() => setHood(d.id)}>
                  <span className="small" style={{ width: 128, fontWeight: 600 }}>{d.name}</span>
                  <span className="hbar" style={{ flex: 1, position: 'relative' }}><i style={{ width: `${(d.wait / max) * 100}%`, background: boosted ? 'linear-gradient(90deg, rgba(245,184,113,.2), rgba(232,128,107,.6))' : d.wait > avg ? 'linear-gradient(90deg, rgba(169,203,216,.18), rgba(237,184,118,.55))' : 'linear-gradient(90deg, rgba(169,203,216,.12), rgba(157,194,208,.5))' }} /><em className="avgline" style={{ left: `${(avg / max) * 100}%` }} /></span>
                  <span className="mono small" style={{ width: 54, textAlign: 'right', fontWeight: 700 }}>{d.wait.toFixed(1)} d</span>
                  <span style={{ width: 70, textAlign: 'right' }}>{boosted ? <span className="pill" style={{ height: 20, color: "var(--staff)", background: "rgba(var(--staff-rgb), .14)" }}>Boosted</span> : <span className="tiny muted">{d.open} open</span>}</span>
                </div>
              )
            })}
            <div className="tiny muted row" style={{ gap: 6, marginTop: 10 }}><em className="avgline inline" />City average {avg.toFixed(1)} days</div>
          </div>
        </div>
        <HoodMap s={s} h={h} hood={hood} setHood={setHood} title="Who waits longest, on the map" height={520} />
      </div>
    </div>
  )
}

const HOT = [
  ['pothole', '1900 block of Murray Ave', 'Squirrel Hill', 9, 'Patched every 5–6 weeks since March.', 'Resurface the block', '$38k', 'vs $44k for two more years of patching'],
  ['graffiti', 'Smallman St under the 16th St Bridge', 'Strip District', 7, 'Same wall each time.', 'Anti-graffiti coating or a commissioned mural', '$6k', 'vs $9k a year in cleanups'],
  ['flood', '500 block of Greenfield Ave', 'Greenfield', 6, 'Floods after every heavy rain. The inlet is undersized.', 'Larger storm inlet (capital request pending)', '$120k', 'avoids repeat emergency call-outs'],
  ['tree', 'Shady Ave, 2200–2300', 'Squirrel Hill', 5, 'Aging street trees.', 'Forestry survey before winter', '$4k', 'cuts emergency limb removals'],
  ['streetlight', 'Centre Ave & N Craig St', 'Oakland', 4, 'Same fixture keeps failing.', 'Replace the wiring, not the lamp', '$3k', 'vs four truck rolls a year'],
  ['heat', 'Atwood St apartments', 'Oakland', 4, 'Four no-heat complaints from one building in two winters.', 'Full building inspection', '$0.5k', 'Code Enforcement staff time'],
]
const BY_CAT = [['pothole', 1840], ['streetlight', 1210], ['trash', 980], ['snow', 760], ['noise', 690], ['sidewalk', 610], ['graffiti', 540], ['dumping', 470], ['flood', 420], ['tree', 310], ['heat', 260], ['rodent', 220]]

function RepeatPage() {
  return (
    <div className="page wide">
      <Head title="Insights" sub="Places that keep coming back, and what a lasting fix would cost." tabs={TABS} />
      <div className="demo-mark">Demo data · illustrative figures</div>
      <div className="kpis" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <div className="card kpi"><div className="l"><Landmark size={14} />Requests this year</div><div className="v"><Num value={6840} /></div><div className="d">across 19 kinds of problems</div></div>
        <div className="card kpi"><div className="l">Median days to fix</div><div className="v"><Num value={2.9} decimals={1} /></div><div className="d good">4.6 before the pilot</div></div>
        <div className="card kpi agentk"><div className="l"><Sparkles size={14} />Duplicate reports</div><div className="v"><Num value={41} />%</div><div className="d">merged by the AI, not by staff</div></div>
        <div className="card kpi agentk"><div className="l">Staff hours saved</div><div className="v"><Num value={1240} /></div><div className="d">since August · illustrative</div></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1.5fr) minmax(0, 1fr)', alignItems: 'start' }}>
        <div className="card">
          <div className="cardhead"><AgentMark size="sm" /><h3>Places that keep coming back</h3><span className="sub">with the AI's suggested lasting fix</span></div>
          {HOT.map(([c, where, dist, n, note, fix, cost, vs], i) => (
            <div key={where} className="hotrow rowin" style={{ animationDelay: `${i * 45}ms` }}>
              <CatIcon c={c} size={38} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row" style={{ gap: 8 }}><b>{where}</b><span className="tiny muted"><MapPin size={11} style={{ verticalAlign: -1 }} /> {dist}</span></div>
                <p className="small dim" style={{ marginTop: 3 }}>{note}</p>
                <div className="fixsug"><Sparkles size={12} /><b>{fix}</b><span className="mono">{cost}</span><span className="tiny muted">{vs}</span></div>
              </div>
              <div style={{ textAlign: 'right' }}><b className="mono" style={{ fontSize: 22, color: "var(--staff)" }}>{n}×</b><div className="tiny muted">this year</div></div>
            </div>
          ))}
        </div>
        <div className="card">
          <div className="cardhead"><h3>What residents report most</h3><span className="sub">this year</span></div>
          <div style={{ padding: '10px 18px 16px' }}>
            {BY_CAT.map(([c, n]) => (
              <div key={c} className="row" style={{ gap: 10, padding: '5px 0' }}>
                <CatIcon c={c} size={22} />
                <span className="small" style={{ width: 130 }}>{CATEGORIES[c].label}</span>
                <span className="hbar" style={{ flex: 1 }}><i style={{ width: `${(n / 1840) * 100}%`, background: 'var(--tx2)' }} /></span>
                <span className="small mono" style={{ width: 46, textAlign: 'right', fontWeight: 650 }}>{n.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
