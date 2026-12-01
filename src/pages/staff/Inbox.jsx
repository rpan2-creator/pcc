import { useEffect, useRef, useState } from 'react'
import { Map as MapIcon, Database, Layers, Route, BellRing, Hourglass, CheckCircle2, ChevronDown, Users, Clock3, Snowflake, ArrowRight, Undo2 } from 'lucide-react'
import { useStore } from '../../store.js'
import { CATEGORIES, districtName } from '../../data/city.js'
import { useMe, useScope, useInbox, openDrawer, INBOX_KINDS, DEPT_NAME, can, why } from '../../session.js'
import { Photo, Priority, AgentMark, FeedIcon, Num } from '../../components/ui.jsx'
import { itemText } from '../../components/Drawer.jsx'
import { UndoConfirm } from '../../components/Shell.jsx'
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

  const since7 = s.audit.filter(a => a.actor === 'agent' && a.at >= Date.parse('2026-12-07T07:00:00-05:00'))
  const handled = s.stats.merged + s.stats.routed
  const hour = new Date(s.now).getHours()
  return (
    <div className="page inbox">
      <Head title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${m.first}`} sub={`${day(s.now)} ${time(s.now)} · ${scope === 'all' ? 'Citywide' : DEPT_NAME(m.dept)}`}
        actions={<><Link to="/ops/requests?view=map" className="btn"><MapIcon size={15} />Map</Link><Link to="/ops/agent/data" className="btn"><Database size={15} />Data sources</Link></>} />

      <div className="card hl brief2">
        <AgentMark busy={!!s.running} />
        <div className="b2-t">
          <b>The AI has handled <Num value={handled} /> requests since 7 AM. {items.length ? <>{items.length} need{items.length === 1 ? 's' : ''} you.</> : 'Nothing needs you.'}</b>
          <div className="b2-n">
            {[[Layers, s.stats.merged, 'duplicates merged', 'merge'], [Route, s.stats.routed, 'routed', 'route'], [BellRing, s.stats.notified, 'residents told', 'notify'], [Hourglass, s.stats.nudges, 'late jobs chased', 'nudge']].map(([I, n, l, f]) => (
              <Link key={f} to={`/ops/agent?f=${f}`}><I size={14} /><b><Num value={n} /></b><span>{l}</span></Link>
            ))}
          </div>
        </div>
      </div>

      <div className="seg inboxtabs" role="tablist">
        {INBOX_KINDS.map(([k, l]) => { const n = count(k); return <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}{n > 0 && <span className={`n k-${k}`}>{n}</span>}</button> })}
      </div>

      <div className="icards">
        {shown.map((it, i) => <Card key={it.id + (it.ghost ? '-g' : '')} it={it} s={s} i={i} ids={ids} />)}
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
  )
}

function Card({ it, s, i, ids }) {
  const t = itemText(it, s)
  const q = it.q
  const open = action => () => openDrawer(it.id, { action, list: ids })
  return (
    <div className={`icard k-${it.kind} ${it.ghost ? 'leaving' : ''}`} style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }} onClick={open(false)} data-inbox={it.id} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && open(false)()}>
      {q ? <Photo c={q.category} seed={q.id.charCodeAt(6)} style={{ width: 56, height: 56, aspectRatio: '1', borderRadius: 14, flex: 'none' }} />
        : <span className="ic-snow"><Snowflake size={24} /></span>}
      <div className="ic-t">
        <b>{t.title}</b>
        <span className="ic-why">{t.why}</span>
        <div className="ic-chips">
          <span className={`kind k-${it.kind}`}>{KIND_ICON[it.kind]}</span>
          {q && <Priority p={it.p} showScore={false} />}
          {q && <span className="chip mini"><Clock3 size={11} />open {ago(q.createdAt, s.now).replace(' ago', '')}</span>}
          {q && <span className="chip mini"><Users size={11} />{q.reports.length}</span>}
          {q && <span className="chip mini">{districtName(q.district)}</span>}
        </div>
      </div>
      <button className="btn primary ic-go" onClick={e => { e.stopPropagation(); open(true)() }}>{t.action}<ArrowRight size={14} /></button>
    </div>
  )
}

function AutoHandled({ s, entries }) {
  const m = useMe()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(null)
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
            return (
              <div key={a.id} className={`ah-it ${a.undone ? 'undone' : ''}`}>
                <span className="ic"><FeedIcon kind={a.kind} /></span>
                <div style={{ flex: 1, minWidth: 0 }}><b>{a.text}</b><span>{a.why}</span></div>
                <time>{time(a.at)}</time>
                {a.reqId && <button className="btn sm ghost" onClick={() => openDrawer(a.reqId)}>Open</button>}
                {undoable && <span className={`act ${can('undo', m) ? '' : 'locked'}`} data-tip={why('undo', m) || undefined}><button className="btn sm" disabled={!can('undo', m)} onClick={() => setConfirm(a)}><Undo2 size={13} />Undo</button></span>}
                {a.undone && <span className="pill">Undone</span>}
              </div>
            )
          })}
          <Link to="/ops/agent" className="dw-full" style={{ padding: '12px 18px' }}>Full activity log<ArrowRight size={13} /></Link>
        </div>
      )}
      {confirm && <UndoConfirm entry={confirm} onClose={() => setConfirm(null)} />}
    </div>
  )
}
