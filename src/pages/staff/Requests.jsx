import { useEffect, useMemo, useState } from 'react'
import { List, Map as MapIcon, KanbanSquare, Search, X, Users, ThumbsUp, Info, ArrowRight, Clock, HardHat, MapPin } from 'lucide-react'
import { useStore, priorityOf, etaOf, isOpen } from '../../store.js'
import { CATEGORIES, DEPARTMENTS, DISTRICTS, DOMAINS, districtName } from '../../data/city.js'
import { useSession, inScope, openDrawer, useScope, useMe, DEPT_NAME } from '../../session.js'
import { Photo, Priority, Status, CatIcon, WhyModal, Num, stateKey } from '../../components/ui.jsx'
import MapView from '../../components/MapView.jsx'
import { useSearch } from '../../router.jsx'
import { ago } from '../../format.js'
import Head from './Head.jsx'

const STATUS_TABS = [
  ['open', 'Open', q => q.status !== 'closed' && q.status !== 'resolved' && q.status !== 'merged'],
  ['new', 'To accept', q => q.status === 'new'],
  ['scheduled', 'Scheduled', q => ['accepted', 'scheduled'].includes(q.status)],
  ['in_progress', 'In progress', q => q.status === 'in_progress'],
  ['resolved', 'Awaiting resident', q => q.status === 'resolved'],
  ['closed', 'Closed', q => q.status === 'closed'],
]
const VIEWS = [['list', 'List', List], ['map', 'Map', MapIcon], ['board', 'Board', KanbanSquare]]
const setQS = (k, v) => { const u = new URLSearchParams(location.search); if (v && v !== 'list') u.set(k, v); else u.delete(k); history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u : '')) }

export default function Requests() {
  const s = useStore()
  const sess = useSession()
  const search = useSearch()
  const m = useMe(); const scope = useScope()
  const [view, setView] = useState(() => new URLSearchParams(location.search).get('view') || 'list')
  useEffect(() => { const v = new URLSearchParams(search).get('view'); if (v) setView(v) }, [search])
  const [st, setSt] = useState(() => new URLSearchParams(location.search).get('s') || 'open')
  const [f, setF] = useState({ q: '', domain: '', district: '', level: '' })
  const [why, setWhy] = useState(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))
  const base = useMemo(() => s.requests.filter(q => q.status !== 'merged' && inScope(q, sess))
    .filter(q => !f.domain || CATEGORIES[q.category].domain === f.domain)
    .filter(q => !f.district || q.district === f.district)
    .filter(q => !f.q || (q.id + ' ' + q.address + ' ' + CATEGORIES[q.category].label + ' ' + districtName(q.district)).toLowerCase().includes(f.q.toLowerCase()))
    .map(q => ({ q, p: priorityOf(q, s) }))
    .filter(x => !f.level || x.p.level === f.level), [s, sess, f])
  const tabFn = STATUS_TABS.find(t => t[0] === st)?.[2] || STATUS_TABS[0][2]
  const rows = base.filter(x => tabFn(x.q)).sort((a, b) => b.p.score - a.p.score)
  const chips = [
    f.domain && ['domain', DOMAINS[f.domain].label], f.district && ['district', districtName(f.district)], f.level && ['level', `${f.level[0].toUpperCase() + f.level.slice(1)} priority`], f.q && ['q', `“${f.q}”`],
  ].filter(Boolean)
  const openIt = id => openDrawer(id, { list: rows.slice(0, 120).map(x => x.q.id) })
  return (
    <div className={`page ${view === 'map' ? 'full' : 'wide'} requests v-${view}`}>
      <div className={view === 'map' ? 'rq-maphead' : ''}>
        <Head title="Requests" sub={scope === 'all' ? 'Every request in the city, ranked by the AI with your priority rules.' : `Only ${DEPT_NAME(m.dept)}. Switch to Citywide in the top bar to see everything.`}
          actions={<div className="seg views">{VIEWS.map(([k, l, I]) => <button key={k} className={view === k ? 'on' : ''} onClick={() => { setView(k); setQS('view', k) }}><I size={14} />{l}</button>)}</div>} />
        <div className="rfilters">
          {view !== 'board' && <div className="seg sttabs">{STATUS_TABS.map(([k, l, fn]) => <button key={k} className={st === k ? 'on' : ''} onClick={() => setSt(k)}>{l}<span className="n">{base.filter(x => fn(x.q)).length}</span></button>)}</div>}
          <div className="rrow">
            <div className="rsearch"><Search size={15} /><input placeholder="Search address, ID, type or neighborhood" value={f.q} onChange={e => set('q', e.target.value)} />{f.q && <button onClick={() => set('q', '')} aria-label="Clear search"><X size={13} /></button>}</div>
            <label className="rsel"><span>Type</span><select value={f.domain} onChange={e => set('domain', e.target.value)}><option value="">All</option>{Object.entries(DOMAINS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</select></label>
            <label className="rsel"><span>Neighborhood</span><select value={f.district} onChange={e => set('district', e.target.value)}><option value="">All</option>{[...DISTRICTS].sort((a, b) => a.name.localeCompare(b.name)).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
            <label className="rsel"><span>Priority</span><select value={f.level} onChange={e => set('level', e.target.value)}><option value="">All</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
            {chips.length > 0 && <div className="fchips">{chips.map(([k, l]) => <button key={k} className="fchip on" onClick={() => set(k, '')}>{l}<X size={12} /></button>)}<button className="btn sm ghost" onClick={() => setF({ q: '', domain: '', district: '', level: '' })}>Clear all</button></div>}
            <span className="spacer" /><span className="tiny muted"><Num value={view === 'board' ? base.filter(x => isOpen(x.q)).length : rows.length} /> shown</span>
          </div>
        </div>
      </div>
      {view === 'list' && <ListView rows={rows} s={s} onOpen={openIt} onWhy={setWhy} />}
      {view === 'map' && <MapScreen rows={rows} s={s} onOpen={openIt} />}
      {view === 'board' && <Board base={base} s={s} />}
      {why && <WhyModal q={why.q} p={why.p} onClose={() => setWhy(null)} />}
    </div>
  )
}

function ListView({ rows, s, onOpen, onWhy }) {
  return (
    <div className="card">
      <table className="table rtable">
        <thead><tr><th>Problem</th><th>Where</th><th>Owner</th><th>Priority</th><th>Signals</th><th>Status</th><th>Expected</th><th /></tr></thead>
        <tbody>
          {rows.slice(0, 120).map(({ q, p }, i) => (
            <tr key={q.id} className="click rowin" style={{ animationDelay: `${Math.min(i, 12) * 22}ms` }} onClick={() => onOpen(q.id)}>
              <td><div className="row" style={{ gap: 10 }}><Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 40, aspectRatio: '1', borderRadius: 10, flex: 'none' }} /><div><b className="small" style={{ fontWeight: 650 }}>{CATEGORIES[q.category].label}</b><div className="id">{q.id}</div></div></div></td>
              <td className="small">{q.address}<div className="tiny muted">{districtName(q.district)}</div></td>
              <td className="small dim">{DEPARTMENTS[q.dept].short}</td>
              <td><Priority p={p} /></td>
              <td className="small dim"><span className="sig" title="Reports"><Users size={12} />{q.reports.length}</span><span className="sig" title="Votes"><ThumbsUp size={12} />{q.upvotes}</span></td>
              <td><Status q={q} /></td>
              <td className="small dim">{q.status === 'closed' ? '—' : etaOf(q, s).text}</td>
              <td onClick={e => e.stopPropagation()}><button className="btn sm ghost rwhy" onClick={() => onWhy({ q, p })}><Info size={13} />Why</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <div className="empty">No requests match. Clear a filter or pick another status.</div>}
      {rows.length > 120 && <div className="tiny muted" style={{ padding: 14, textAlign: 'center' }}>Showing the top 120 by priority. Narrow the filters to see the rest.</div>}
    </div>
  )
}

function MapScreen({ rows, s, onOpen }) {
  const [sel, setSel] = useState(null)
  const q = rows.find(x => x.q.id === sel)?.q
  return (
    <div className="mapscreen">
      <div className="ms-list card">
        <div className="ms-items">
          {rows.slice(0, 100).map(({ q, p }, i) => (
            <button key={q.id} className={`ms-it ${sel === q.id ? 'on' : ''}`} style={{ animationDelay: `${Math.min(i, 14) * 25}ms` }} onClick={() => setSel(q.id)} onDoubleClick={() => onOpen(q.id)}>
              <CatIcon c={q.category} size={34} />
              <span className="bd"><b>{CATEGORIES[q.category].label}</b><span>{q.address} · {districtName(q.district)}</span><span><Status q={q} /></span></span>
              <span className="rt"><i className={`lvl lv-${p.level}`} /><span className="mono">{q.reports.length}<small> rep.</small></span><span className="tiny muted">{ago(q.createdAt, s.now)}</span></span>
            </button>
          ))}
          {!rows.length && <div className="empty small">Nothing matches these filters.</div>}
        </div>
      </div>
      <div className="ms-map">
        <MapView requests={rows.map(x => x.q)} selected={sel} onSelect={setSel} now={s.now} height="100%" />
        {q && (
          <div className="pincard" key={q.id}>
            <Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 64, height: 64, aspectRatio: '1', borderRadius: 14, flex: 'none' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}><b>{CATEGORIES[q.category].label}</b><Status q={q} /></div>
              <div className="tiny muted" style={{ marginTop: 3 }}><MapPin size={11} style={{ verticalAlign: -1 }} /> {q.address} · {districtName(q.district)} · {q.reports.length} reports</div>
            </div>
            <button className="btn primary" onClick={() => onOpen(q.id)}>Open<ArrowRight size={14} /></button>
            <button className="iconbtn" onClick={() => setSel(null)} aria-label="Close"><X size={15} /></button>
          </div>
        )}
      </div>
    </div>
  )
}

const COLS = [['new', 'To accept', 'From the AI, sorted and ranked'], ['accepted', 'Accepted', 'Needs a crew and a date'], ['scheduled', 'Scheduled', 'Crew and date set'], ['in_progress', 'In progress', 'Crew on site']]
function Board({ base, s }) {
  return (
    <div className="kanban">
      {COLS.map(([st, label, help]) => {
        const items = base.filter(x => x.q.status === st && x.q.category !== 'snow').sort((a, b) => b.p.score - a.p.score)
        const ids = items.map(x => x.q.id)
        return (
          <div key={st} className="kcol">
            <div className="kcol-h"><div className="row" style={{ gap: 7 }}><b>{label}</b><span className="n">{items.length}</span></div><small>{help}</small></div>
            {items.slice(0, 8).map(({ q, p }, i) => {
              const crew = s.crews.find(c => c.id === q.crew)
              return (
                <div key={q.id} className="kcard" style={{ animationDelay: `${i * 35}ms` }} onClick={() => openDrawer(q.id, { list: ids })}>
                  <div className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                    <Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 46, aspectRatio: '1', borderRadius: 10, flex: 'none' }} />
                    <div style={{ flex: 1, minWidth: 0 }}><b className="small" style={{ fontWeight: 650 }}>{CATEGORIES[q.category].label}</b><div className="tiny muted ell">{q.address} · {districtName(q.district)}</div></div>
                  </div>
                  <div className="row" style={{ gap: 6, marginTop: 9, flexWrap: 'wrap' }}>
                    <Priority p={p} showScore={false} />
                    <span className="chip mini"><Users size={11} />{q.reports.length}</span>
                    {stateKey(q) === 'blocked' && <span className="pill bad" style={{ height: 22 }}>Blocked</span>}
                    {q.flags.includes('reopened') && <span className="pill warn" style={{ height: 22 }}>Reopened</span>}
                  </div>
                  <div className="kc-foot" onClick={e => e.stopPropagation()}>
                    <span className="tiny muted ell"><Clock size={11} style={{ verticalAlign: -1 }} /> {etaOf(q, s).short}</span>
                    {st === 'new' && <button className="btn sm" onClick={() => openDrawer(q.id, { action: true, list: ids })}>Accept & assign</button>}
                    {st === 'accepted' && <button className="btn sm" onClick={() => openDrawer(q.id, { action: true, list: ids })}>Assign crew</button>}
                    {['scheduled', 'in_progress'].includes(st) && crew && <span className="tiny dim row ell" style={{ gap: 4 }}><HardHat size={12} />{crew.name}</span>}
                  </div>
                </div>
              )
            })}
            {items.length > 8 && <div className="tiny muted" style={{ padding: 8, textAlign: 'center' }}>+{items.length - 8} more, lower priority</div>}
            {!items.length && <div className="tiny muted" style={{ padding: '24px 8px', textAlign: 'center' }}>Nothing here</div>}
          </div>
        )
      })}
    </div>
  )
}
