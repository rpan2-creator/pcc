// The AI at work, made visible (A1–A3): a live strip of the small tasks it is doing right now,
// and what that added up to today.
import { useEffect } from 'react'
import { Check, Layers, Route, BellRing, Hourglass, Truck, Square, Pause, Play } from 'lucide-react'
import { useStore, agentTick, savedHours, stopTask, pauseAI } from '../store.js'
import { useMe, can } from '../session.js'
import { openDrawer } from '../session.js'
import { AgentMark, Num } from './ui.jsx'
import { Link } from '../router.jsx'

// Runs while a staff page is open: every 6–10 s the AI picks up one small task.
export function useAgentTicker(on = true) {
  useEffect(() => {
    if (!on) return
    let t
    const loop = first => { t = setTimeout(() => { if (document.visibilityState === 'visible') agentTick(); loop() }, first ? 2500 : 6000 + Math.random() * 4000) }
    loop(true)
    return () => clearTimeout(t)
  }, [on])
}

const KIND_ICON = { merge: Layers, route: Route, notify: BellRing, nudge: Hourglass, dispatch: Truck }
export function TaskStream({ max = 3, empty = true }) {
  const tasks = useStore(s => s.tasks || [])
  const running = useStore(s => s.running)
  const paused = useStore(s => s.aiPaused)
  const m = useMe()
  const list = tasks.slice(-max)
  if (paused) return <div className="tasks"><div className="task paused"><Pause size={14} /><div className="tk-t"><span>The AI is paused</span><small>by {paused.by} · new work waits for a person</small></div>{can('rules', m) || can('undo', m) ? <button className="tk-stop on" onClick={() => pauseAI(false, m.name)}><Play size={12} />Resume</button> : null}</div></div>
  return (
    <div className="tasks">
      {running && !running.finished && (
        <div className="task run">
          <AgentMark size="sm" busy />
          <div className="tk-t"><span>Handling a new resident report</span><b>{running.steps.filter(x => x.done).length} of {running.steps.length} steps</b></div>
          <i className="tk-bar" style={{ '--p': running.steps.filter(x => x.done).length / running.steps.length }} />
        </div>
      )}
      {list.map(t => {
        const I = KIND_ICON[t.kind] || Layers
        return (
          <button key={t.id} className={`task ${t.stopped ? 'stopped' : t.done ? 'done' : 'run'}`} onClick={() => t.reqId && openDrawer(t.reqId)} title={t.steps[Math.min(t.p, t.steps.length - 1)]}>
            <span className="tk-ic">{t.done ? <Check size={12} strokeWidth={3} /> : <I size={13} />}</span>
            <div className="tk-t"><span>{t.verb} <b>{t.obj}</b></span><small>{t.done ? 'Done · in the log with the reason' : t.steps[Math.min(t.p, t.steps.length - 1)] + '…'}</small></div>
            <i className="tk-bar" style={{ '--p': (t.p + (t.done ? 0 : 0.5)) / 3 }} />
            {!t.done && !t.stopped && can('undo', m) && <span className="tk-stop" role="button" tabIndex={0} title="Stop this task" onClick={e => { e.stopPropagation(); stopTask(t.id, m.name) }}><Square size={10} fill="currentColor" />Stop</span>}
            {t.stopped && <span className="tk-stop off">Stopped</span>}
          </button>
        )
      })}
      {empty && !list.length && !running && <div className="task idle"><AgentMark size="sm" /><div className="tk-t"><span>Watching new reports</span><small>The next task starts in a few seconds</small></div></div>}
    </div>
  )
}

// A2 + X4: what the AI did today, with the time window and how it is counted.
export function SavedToday({ s }) {
  const h = savedHours(s.stats)
  const total = s.stats.merged + s.stats.routed
  return (
    <div className="saved">
      <div className="sv-l">
        <b>Today the AI handled <Num value={total} /> reports and saved you about <span className="sv-h"><Num value={h} decimals={1} /> hours</span></b>
        <small>Since 6:00 AM · reports merged or routed without a person · hours estimated from how long each task took by hand</small>
      </div>
      <div className="sv-n">
        {[[Layers, s.stats.merged, 'duplicates merged', 'merge'], [Route, s.stats.routed, 'reports routed', 'route'], [BellRing, s.stats.notified, 'residents updated', 'notify'], [Hourglass, s.stats.nudges, 'late jobs chased', 'nudge']].map(([I, n, l, f]) => (
          <Link key={f} to={`/ops/agent?f=${f}`}><I size={14} /><b><Num value={n} /></b><span>{l}</span></Link>
        ))}
      </div>
    </div>
  )
}
