import { useEffect, useRef, useState } from 'react'
import { History, Database, SlidersHorizontal, Undo2, Users, Lock, ArrowUp, ArrowDown, Minus, X } from 'lucide-react'
import { useStore, priorityOf, setWeight, commitWeights, setRule, FACTOR_LABEL } from '../../store.js'
import { CATEGORIES, districtName } from '../../data/city.js'
import { useMe, can, why, openDrawer } from '../../session.js'
import { AgentMark, FeedIcon, CatIcon, Priority } from '../../components/ui.jsx'
import { UndoConfirm, Act } from '../../components/Shell.jsx'
import { useSearch } from '../../router.jsx'
import { dayTime } from '../../format.js'
import DataPage from '../Data.jsx'
import Head from './Head.jsx'

const TABS = [['/ops/agent', 'Activity log', History], ['/ops/agent/data', 'Data sources', Database], ['/ops/agent/rules', 'Rules', SlidersHorizontal]]
const KIND_LABEL = { merge: 'Merges', route: 'Routing', notify: 'Messages to residents', nudge: 'Reminders' }

export default function Agent({ sub }) {
  const s = useStore()
  if (sub === 'data') return <DataPage s={s} head={<Head title="AI & data" sub="Eight sources feed the AI. Not all of it is clean, so every record is checked before it counts." tabs={TABS} />} />
  if (sub === 'rules') return <Rules s={s} />
  return <Log s={s} />
}

function Log({ s }) {
  const m = useMe()
  const search = useSearch()
  const [who, setWho] = useState('all')
  const [kind, setKind] = useState(() => new URLSearchParams(location.search).get('f') || '')
  useEffect(() => { setKind(new URLSearchParams(search).get('f') || '') }, [search])
  const [confirm, setConfirm] = useState(null)
  const rows = s.audit
    .filter(a => who === 'all' || (who === 'agent' ? a.actor === 'agent' : who === 'me' ? a.actor === m.name : a.actor !== 'agent'))
    .filter(a => !kind || a.kind === kind)
  return (
    <div className="page wide">
      <Head title="AI & data" sub="Every action by the AI and by people, with the reason. Anything that changed a request can be undone." tabs={TABS}
        actions={<div className="seg">{[['all', 'Everyone'], ['agent', 'AI'], ['people', 'People'], ['me', 'Me']].map(([k, l]) => <button key={k} className={who === k ? 'on' : ''} onClick={() => setWho(k)}>{l}</button>)}</div>} />
      {kind && <div className="fchips" style={{ marginBottom: 12 }}><button className="fchip on" onClick={() => setKind('')}>{KIND_LABEL[kind] || kind}<X size={12} /></button></div>}
      <div className="card">
        <table className="table">
          <thead><tr><th style={{ width: 110 }}>When</th><th style={{ width: 170 }}>Who</th><th style={{ width: '40%' }}>What happened</th><th>Why</th><th style={{ width: 100 }} /></tr></thead>
          <tbody>
            {rows.slice(0, 150).map((a, i) => {
              const undoable = !a.undone && (a.before || a.split || a.unroute)
              return (
                <tr key={a.id} className="rowin" style={{ opacity: a.undone ? .5 : 1, animationDelay: `${Math.min(i, 15) * 18}ms` }}>
                  <td className="tiny muted">{dayTime(a.at)}</td>
                  <td className="small">{a.actor === 'agent' ? <span className="row" style={{ gap: 7 }}><AgentMark size="sm" />AI</span> : <span className="row" style={{ gap: 7, fontWeight: 600 }}><span className="who-i"><Users size={11} /></span>{a.actor}</span>}</td>
                  <td className="small" style={{ fontWeight: 550, textDecoration: a.undone ? 'line-through' : 'none' }}>
                    <span className="row" style={{ gap: 7 }}><span style={{ color: 'var(--tx3)' }}><FeedIcon kind={a.kind} size={13} /></span>{a.reqId ? <button className="link" onClick={() => openDrawer(a.reqId)}>{a.text}</button> : a.text}</span>
                    {a.tool && <span className="toolchip" style={{ marginTop: 5 }}>{a.tool}</span>}
                  </td>
                  <td className="small muted">{a.why}</td>
                  <td>{a.undone ? <span className="pill">Undone</span> : undoable ? <span className={`act ${can('undo', m) ? '' : 'locked'}`} data-tip={why('undo', m) || undefined}><button className="btn sm" disabled={!can('undo', m)} onClick={() => setConfirm(a)}><Undo2 size={13} />Undo</button></span> : null}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!rows.length && <div className="empty">No actions match this filter.</div>}
      </div>
      {confirm && <UndoConfirm entry={confirm} onClose={() => setConfirm(null)} />}
    </div>
  )
}

const HELP = { safety: 'How dangerous it is, plus schools and hospitals nearby', community: 'Votes and number of reports from residents', age: 'Time open compared with the target for that type', resources: 'Whether the department has crews free', equity: 'Boost for districts that waited longer than the city median' }
function Rules({ s }) {
  const m = useMe()
  const ed = can('rules', m)
  const w = s.rules.weights
  const base = useRef(null)
  const ranked = s.requests.filter(q => ['new', 'accepted'].includes(q.status)).map(q => ({ q, p: priorityOf(q, s) })).sort((a, b) => b.p.score - a.p.score)
  if (!base.current) base.current = ranked.map(x => x.q.id)
  const [dirty, setDirty] = useState(false)
  const totalW = Object.values(w).reduce((a, b) => a + b, 0) || 1
  return (
    <div className="page wide">
      <Head title="AI & data" sub="How the AI ranks work and when it must ask a person. Drag a slider, watch the order change, then apply." tabs={TABS}
        actions={<><Act need="rules" onClick={() => { Object.entries({ safety: 35, community: 15, age: 20, resources: 15, equity: 15 }).forEach(([k, v]) => setWeight(k, v)); setDirty(true) }}>Restore defaults</Act><Act need="rules" className="btn primary" disabled={!dirty} onClick={() => { commitWeights(base.current.slice(0, 5), m.name); base.current = ranked.map(x => x.q.id); setDirty(false) }}>Apply to the city</Act></>} />
      {!ed && <div className="callout" style={{ marginBottom: 14 }}><Lock size={15} style={{ flex: 'none' }} />{why('rules', m)} You can see the rules the AI follows.</div>}
      <div className="grid" style={{ gridTemplateColumns: 'minmax(300px, .85fr) minmax(0, 1.15fr)', alignItems: 'start' }}>
        <div className="grid">
          <div className="card pad">
            <h3 style={{ fontSize: 14.5, marginBottom: 4 }}>What matters most</h3>
            <p className="small muted" style={{ marginBottom: 16 }}>Each factor's share of the 0–100 priority score.</p>
            {Object.keys(w).map(k => (
              <div key={k} style={{ marginBottom: 18 }}>
                <div className="row small"><b>{FACTOR_LABEL[k]}</b><span className="spacer" /><span className="mono" style={{ fontWeight: 750 }}>{Math.round((w[k] / totalW) * 100)}%</span></div>
                <div className="tiny muted" style={{ margin: '2px 0 8px' }}>{HELP[k]}</div>
                <input type="range" min="0" max="60" value={w[k]} disabled={!ed} onChange={e => { setWeight(k, +e.target.value); setDirty(true) }} aria-label={FACTOR_LABEL[k]} />
              </div>
            ))}
          </div>
          <div className="card pad">
            <h3 style={{ fontSize: 14.5, marginBottom: 16 }}>When the AI must ask a person</h3>
            <div style={{ marginBottom: 20 }}>
              <div className="row small"><b>AI acts alone above</b><span className="spacer" /><span className="mono" style={{ fontWeight: 750 }}>{s.rules.threshold}% sure</span></div>
              <div className="tiny muted" style={{ margin: '2px 0 8px' }}>Below this, the request goes to Inbox → Needs a decision.</div>
              <input type="range" min="60" max="98" value={s.rules.threshold} disabled={!ed} onChange={e => setRule('threshold', +e.target.value)} aria-label="Confidence threshold" />
            </div>
            <div>
              <div className="row small"><b>Fairness gap between districts</b><span className="spacer" /><span className="mono" style={{ fontWeight: 750 }}>{s.rules.equityGap.toFixed(1)} days</span></div>
              <div className="tiny muted" style={{ margin: '2px 0 8px' }}>A district waiting this much longer than average gets a priority boost.</div>
              <input type="range" min="0.5" max="3" step="0.1" value={s.rules.equityGap} disabled={!ed} onChange={e => setRule('equityGap', +e.target.value)} aria-label="Equity gap" />
            </div>
          </div>
        </div>
        <div className="card">
          <div className="cardhead"><AgentMark size="sm" /><h3>Live preview: next 12 jobs to assign</h3></div>
          <table className="table">
            <thead><tr><th style={{ width: 54 }}>Rank</th><th>Problem</th><th>Priority</th><th style={{ width: 70 }}>Moved</th></tr></thead>
            <tbody>
              {ranked.slice(0, 12).map(({ q, p }, i) => {
                const d = base.current.indexOf(q.id) - i
                return (
                  <tr key={q.id} className="click" style={{ transition: 'background .4s', background: d ? 'rgba(var(--ink), .04)' : undefined }} onClick={() => openDrawer(q.id)}>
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
