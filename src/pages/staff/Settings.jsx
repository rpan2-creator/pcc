import { useState } from 'react'
import { Users, Plug, Bell, Lock, Check, Info } from 'lucide-react'
import { DEPARTMENTS } from '../../data/city.js'
import { useMe, can, why, ROLE_NAME, ROLE_HELP, PEOPLE, DEPT_NAME } from '../../session.js'
import { requestChange } from '../../store.js'
import { Send } from 'lucide-react'
import Systems from '../Systems.jsx'
import Head from './Head.jsx'

const TABS = [['/ops/settings', 'Departments & people', Users], ['/ops/settings/integrations', 'Integrations', Plug], ['/ops/settings/notifications', 'Notifications', Bell]]

const STAFF = [
  ['Dana Reyes', 'ops', 'handler'], ['Marcus Lee', 'publicworks', 'admin'], ['James Ortiz', 'council', 'viewer'],
  ['Alicia Gomez', 'ops', 'admin'], ['Ben Okafor', 'publicworks', 'handler'], ['Hannah Wu', 'transport', 'handler'], ['Luis Ortega', 'water', 'admin'],
  ['Grace Kim', 'sanitation', 'handler'], ['Tariq Hassan', 'parks', 'handler'], ['Erin Walsh', 'code', 'admin'], ['Sam Patel', 'ops', 'viewer'],
]

export default function Settings({ sub }) {
  if (sub === 'integrations') return <Systems head={<Head title="Settings" sub="Nothing is replaced. PCC reads and writes where staff already work." tabs={TABS} />} />
  if (sub === 'notifications') return <Notifications />
  return <People />
}

function People() {
  const m = useMe()
  const ed = can('people', m)
  const [roles, setRoles] = useState(() => Object.fromEntries(STAFF.map(([n, , r]) => [n, r])))
  const [dept, setDept] = useState('all')
  const list = STAFF.filter(x => dept === 'all' || x[1] === dept)
  const depts = ['ops', ...Object.keys(DEPARTMENTS), 'council']
  return (
    <div className="page wide">
      <Head title="Settings" sub="Everyone signs in to the same console. Department sets what they see by default; role sets what they can change." tabs={TABS} />
      {!ed && <div className="callout" style={{ marginBottom: 14 }}><Lock size={15} style={{ flex: 'none' }} /><span style={{ flex: 1 }}>You can see who has which role. Only admins change roles.</span><button className="btn sm" onClick={() => requestChange('change a role', m.name, 'an admin')}><Send size={13} />Request a change</button></div>}
      <div className="grid rolegrid">
        {['viewer', 'handler', 'admin'].map(r => (
          <div key={r} className={`card pad rolecard ${m.role === r ? 'hl' : ''}`}>
            <div className="row" style={{ gap: 8 }}><b>{ROLE_NAME[r]}</b>{m.role === r && <span className="pill agent">You</span>}<span className="spacer" /><span className="tiny muted">{Object.values(roles).filter(x => x === r).length} people</span></div>
            <p className="small dim" style={{ marginTop: 6, lineHeight: 1.5 }}>{ROLE_HELP[r]}</p>
          </div>
        ))}
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <div className="cardhead"><Users size={15} /><h3>People</h3><span className="right"><label className="rsel"><span>Department</span><select value={dept} onChange={e => setDept(e.target.value)}><option value="all">All</option>{depts.map(d => <option key={d} value={d}>{DEPT_NAME(d)}</option>)}</select></label></span></div>
        <table className="table">
          <thead><tr><th>Name</th><th>Department</th><th>Default view</th><th style={{ width: 260 }}>Role</th></tr></thead>
          <tbody>
            {list.map(([n, d]) => (
              <tr key={n}>
                <td className="small"><span className="row" style={{ gap: 9 }}><span className="avatar me">{n.split(' ').map(x => x[0]).join('')}</span><b style={{ fontWeight: 600 }}>{n}</b>{n === m.name && <span className="pill">You</span>}</span></td>
                <td className="small dim">{DEPT_NAME(d)}</td>
                <td className="small dim">{d === 'ops' || d === 'council' ? 'Citywide' : 'My department'}</td>
                <td>{ed && n !== m.name ? <div className="seg sm">{['viewer', 'handler', 'admin'].map(r => <button key={r} className={roles[n] === r ? 'on' : ''} onClick={() => setRoles(x => ({ ...x, [n]: r }))}>{ROLE_NAME[r]}</button>)}</div> : <span className={`rolechip r-${roles[n]}`}>{ROLE_NAME[roles[n]]}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

const EVENTS = [
  ['decide', 'The AI needs a decision', 'Below the confidence threshold'],
  ['blocked', 'A crew cannot finish a job', 'Flagged from the crew app'],
  ['overdue', 'A promise to residents is about to run out', '4 hours before the deadline'],
  ['approve', 'A plan needs approval', 'Admins only'],
  ['digest', 'Daily summary of what the AI did', 'Every morning at 7 AM'],
]
function Notifications() {
  const m = useMe()
  const [on, setOn] = useState({ decide: { bell: true, email: false, sms: false }, blocked: { bell: true, email: true, sms: false }, overdue: { bell: true, email: true, sms: true }, approve: { bell: true, email: true, sms: false }, digest: { bell: false, email: true, sms: false } })
  const flip = (k, c) => setOn(x => ({ ...x, [k]: { ...x[k], [c]: !x[k][c] } }))
  return (
    <div className="page wide">
      <Head title="Settings" sub={`What reaches ${m.first} outside the inbox. Everything else the AI only records in the activity panel.`} tabs={TABS} />
      <div className="callout" style={{ marginBottom: 14 }}><Info size={15} style={{ flex: 'none' }} />Residents are messaged when their report is received, when the city needs more information, when it is scheduled, when a crew is on the way, when it is fixed, if the date changes, and if it is transferred, cancelled or cannot be fixed (with the reason). Crews are only notified about new jobs, changes to their jobs and dispatch messages.</div>
      <div className="card">
        <table className="table">
          <thead><tr><th>When</th><th style={{ width: 110, textAlign: 'center' }}>Bell</th><th style={{ width: 110, textAlign: 'center' }}>Email</th><th style={{ width: 110, textAlign: 'center' }}>Text</th></tr></thead>
          <tbody>
            {EVENTS.map(([k, l, sub]) => (
              <tr key={k}>
                <td><b className="small">{l}</b><div className="tiny muted">{sub}</div></td>
                {['bell', 'email', 'sms'].map(c => <td key={c} style={{ textAlign: 'center' }}><button className={`toggle ${on[k][c] ? 'on' : ''}`} aria-pressed={on[k][c]} aria-label={`${l} by ${c}`} onClick={() => flip(k, c)}><i /></button></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
