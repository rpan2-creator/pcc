import { useEffect, useMemo, useRef, useState } from 'react'
import { Database, CheckCircle2, ChevronDown, Clock3, Snowflake, ArrowRight, Undo2, AlertTriangle, Check } from 'lucide-react'
import { useStore, isOpen } from '../../store.js'
import { addressOnStreet } from '../../data/city.js'
import MapView from '../../components/MapView.jsx'
import { SavedToday, TaskStream } from '../../components/AgentWork.jsx'
import { crewPos } from '../../crews.js'
import { useMe, useScope, useInbox, openDrawer, INBOX_KINDS, DEPT_NAME, can, why } from '../../session.js'
import { Photo, Priority, AgentMark, FeedIcon } from '../../components/ui.jsx'
import { itemText } from '../../components/Drawer.jsx'
import { UndoConfirm, CorrectForm } from '../../components/Shell.jsx'
import { Link, useSearch } from '../../router.jsx'
import { ago, time, day } from '../../format.js'
import Head from './Head.jsx'

const KIND_ICON = { decide: 'Needs a decision', accept: 'To accept', book: 'To assign', blocked: 'Blocked', overdue: 'Overdue', approve: 'To approve' }

export default function Inbox() {
  const s = useStore()
  const m = useMe()
  const scope = useScope()
  const items = useInbox(s)
  const [tab, setTab] = useState(() => { const t = new URLSearchParams(location.search).get('tab'); return INBOX_KINDS.some(k => k[0] === t) ? t : 'all' })
  const search = useSearch()
  useEffect(() => { const t = new URLSearchParams(search).get('tab'); if (t && INBOX_KINDS.some(k => k[0] === t)) setTab(t) }, [search])

  // cards that were just handled slide out instead of vanishing
  const prev = useRef(items)
  const [ghosts, setGhosts] = useState([])
  const sig = items.map(i => i.id).join()
  useEffect(() => {
    const gone = prev.current.map((it, ix) => ({ it, ix })).filter(({ it }) => !items.some(x => x.id === it.id))
    if (gone.length) { setGhosts(g => [...g, ...gone]); setTimeout(() => setGhosts(g => g.filter(x => !gone.includes(x))), 560) }
    prev.current = items
  }, [sig])
  const display = [...items]
  ghosts.forEach(g => display.splice(Math.min(g.ix, display.length), 0, { ...g.it, ghost: true }))
  const shown = display.filter(it => tab === 'all' || it.kind === tab)
  const ids = items.filter(it => tab === 'all' || it.kind === tab).map(it => it.id)
  const count = k => items.filter(it => k === 'all' || it.kind === k).length

  const since7 = s.audit.filter(a => a.actor === 'agent' && a.at >= Date.parse('2026-12-07T06:00:00-05:00'))
  const hour = new Date(s.now).getHours()
  const [hover, setHover] = useState(null)
  const nums = Object.fromEntries(items.filter(it => it.q).map((it, i) => [it.id, i + 1]))
  return (
    <div className="page inbox wide">
      <Head title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${m.first}`} sub={`${day(s.now)} ${time(s.now)} · ${scope === 'all' ? 'Citywide' : DEPT_NAME(m.dept)} · ${items.length ? `${items.length} thing${items.length === 1 ? '' : 's'} need${items.length === 1 ? 's' : ''} a person` : 'nothing needs a person'}`}
        actions={<Link to="/ops/agent/data" className="btn"><Database size={15} />Data sources</Link>} />
      <div className="ib-grid">
        <div className="ib-left">
          <div className="card hl brief3">
            <SavedToday s={s} />
            <div className="b3-now"><span className="b3-l"><AgentMark size="sm" busy />Working on now</span><TaskStream max={2} /></div>
          </div>

          <div className="seg inboxtabs" role="tablist">
            {INBOX_KINDS.map(([k, l]) => { const n = count(k); return <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{n > 0 && <span className={`n k-${k}`}>{n}</span>}</button> })}
          </div>

          <div className="icards">
            {shown.map((it, i) => <Card key={it.id + (it.ghost ? '-g' : '')} it={it} s={s} i={i} ids={ids} n={nums[it.id]} hover={hover === it.id} setHover={setHover} />)}
            {!shown.length && (
              <div className="card empty big">
                <CheckCircle2 size={28} color="var(--green)" />
                <b>{tab === 'all' ? 'No to-dos.' : `Nothing ${KIND_ICON[tab].toLowerCase()}.`}</b>
                <span>The AI is handling the rest of the requests.</span>
                <Link to="/ops/requests" className="btn">See all requests<ArrowRight size={14} /></Link>
              </div>
            )}
          </div>

          <AutoHandled s={s} entries={since7} />
        </div>
        <CityNow s={s} items={items} nums={nums} hover={hover} setHover={setHover} />
      </div>
    </div>
  )
}

// MP1: the city right now, next to the to-dos. Numbers match the cards; trucks are crews;
// new reports drop in and get pulled into the request they belong to.
function CityNow({ s, items, nums, hover, setHover }) {
  const pins = items.filter(it => it.q).map(it => it.q)
  const bg = useMemo(() => s.requests.filter(q => isOpen(q) && q.category !== 'snow' && !nums[q.id]).slice(0, 260), [s.requests, nums])
  const crews = useMemo(() => s.crews.map(c => ({ ...crewPos(c, s), id: c.id, name: c.name })).filter(c => c.state !== 'idle'), [s.requests, s.crews])
  const flashes = (s.tasks || []).filter(t => ['merge', 'route'].includes(t.kind)).map(t => {
    const q = t.reqId && s.requests.find(r => r.id === t.reqId)
    const p = q || (t.street && addressOnStreet(t.street, 0.5))
    return p && { key: t.id, kind: t.kind, x: p.x, y: p.y }
  }).filter(Boolean)
  const openN = s.requests.filter(isOpen).length
  return (
    <div className="ib-map">
      <div className="card ib-mapcard">
        <div className="cardhead"><span className="live-dot" /><h3>The city right now</h3><span className="sub">{openN} open · {s.crews.length} crews out</span></div>
        <div style={{ padding: 8 }}>
          <MapView requests={pins} stops={nums} forcePins bg={bg} crews={crews} flashes={flashes} hoverId={hover} onHover={setHover} now={s.now} height="calc(100vh - 318px)" legend onSelect={id => openDrawer(id, { action: true, list: items.map(x => x.id) })} total={openN} />
        </div>
        <div className="ib-maplegend"><span><b className="nb">1</b>Your to-dos</span><span><i className="dt" />Other open requests</span><span><i className="tk" />Crews</span><span><i className="rp" />New reports</span></div>
      </div>
    </div>
  )
}

function Card({ it, s, i, ids, n, hover, setHover }) {
  const t = itemText(it, s)
  const q = it.q
  const open = action => () => openDrawer(it.id, { action, list: ids })
  return (
    <div className={`icard k-${it.kind} ${it.ghost ? 'leaving' : ''} ${hover ? 'hov' : ''}`} style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }} onClick={open(false)} onMouseEnter={() => setHover(it.id)} onMouseLeave={() => setHover(null)} data-inbox={it.id} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && open(false)()}>
      <div className="ic-ph">
        {q ? <Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 64, height: 64, aspectRatio: '1', borderRadius: 16, flex: 'none' }} />
          : <span className="ic-snow"><Snowflake size={24} /></span>}
        {n && <span className="ic-num">{n}</span>}
      </div>
      <div className="ic-t">
        <div className="ic-top"><span className={`kind k-${it.kind}`}>{KIND_ICON[it.kind]}</span><b>{t.title}</b></div>
        <span className={`ic-who ${t.warn ? 'warn' : ''}`}>{t.warn ? <AlertTriangle size={12} /> : <Clock3 size={12} />}{t.who}</span>
        <span className="ic-ai"><AgentMark size="sm" />{t.ai}</span>
        <div className="ic-prep"><span>Ready from the AI</span>{t.prep.map(x => <em key={x}><Check size={10} strokeWidth={3.2} />{x}</em>)}</div>
      </div>
      <div className="ic-side">
        {q && <Priority p={it.p} showScore={false} />}
        <button className="btn primary ic-go" onClick={e => { e.stopPropagation(); open(true)() }}>{t.action}<ArrowRight size={14} /></button>
      </div>
    </div>
  )
}

function AutoHandled({ s, entries }) {
  const m = useMe()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [fix, setFix] = useState(null)
  const list = entries.filter(a => ['merge', 'route', 'priority', 'notify', 'nudge'].includes(a.kind))
  return (
    <div className={`card autoh ${open ? 'open' : ''}`}>
      <button className="ah-h" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        <AgentMark size="sm" /><b>Handled by the AI</b><span className="tiny muted">{list.length} actions today, each with a reason. Any of them can be undone.</span>
        <span className="spacer" /><ChevronDown size={16} className="chev" />
      </button>
      {open && (
        <div className="ah-list">
          {list.map(a => {
            const undoable = !a.undone && (a.before || a.split || a.unroute)
            return (<div key={a.id}>
              <div className={`ah-it ${a.undone ? 'undone' : ''}`}>
                <span className="ic"><FeedIcon kind={a.kind} /></span>
                <div style={{ flex: 1, minWidth: 0 }}><b>{a.text}</b><span>{a.why}</span></div>
                <time>{time(a.at)}</time>
                {a.reqId && <button className="btn sm ghost" onClick={() => openDrawer(a.reqId)}>Open</button>}
                {undoable && <span className={`act ${can('undo', m) ? '' : 'locked'}`} data-tip={why('undo', m) || undefined}><button className="btn sm" disabled={!can('undo', m)} onClick={() => setConfirm(a)}><Undo2 size={13} />Undo</button></span>}
                {!a.undone && can('undo', m) && <button className="btn sm ghost" onClick={() => setFix(fix === a.id ? null : a.id)}>Correct</button>}
                {a.undone && <span className="pill">Undone</span>}
              </div>
              {fix === a.id && <div style={{ padding: '0 18px 10px 54px' }}><CorrectForm entry={a} onDone={() => setFix(null)} /></div>}
            </div>)
          })}
          <Link to="/ops/agent" className="dw-full" style={{ padding: '12px 18px' }}>Full activity log<ArrowRight size={13} /></Link>
        </div>
      )}
      {confirm && <UndoConfirm entry={confirm} onClose={() => setConfirm(null)} />}
    </div>
  )
}
