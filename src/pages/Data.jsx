import { useEffect, useState } from 'react'
import { Lock, Smartphone, Phone, Globe, Mail, MessagesSquare, Database, ScanText, Radio, ShieldCheck, Check, X, TriangleAlert, Sparkles, MapPin, Layers, Split, Clock3, EyeOff, Play, RotateCcw, ArrowRight, Filter } from 'lucide-react'
import { setDataRule, DATA_DEFAULTS } from '../store.js'
import { requestChange } from '../store.js'
import { AgentMark } from '../components/ui.jsx'
import { Link } from '../router.jsx'
import { useMe, can, why } from '../session.js'

// Where reports come from. Shares are illustrative for the concept.
export const SOURCES = [
  { k: 'app', icon: Smartphone, name: 'Resident app', share: 41, sample: 'Photo + GPS + one sentence', issue: 'Blurry or unrelated photos', q: 92 },
  { k: 'phone', icon: Phone, name: '311 phone calls', share: 22, sample: 'Call transcript', issue: 'Vague places ("by the grocery store")', q: 74 },
  { k: 'web', icon: Globe, name: '311 web form', share: 14, sample: 'Form + free text', issue: 'Wrong category picked', q: 81 },
  { k: 'social', icon: MessagesSquare, name: 'Public social posts', share: 6, sample: 'r/pittsburgh, public posts', issue: 'Jokes, old photos, no address', q: 48 },
  { k: 'email', icon: Mail, name: 'Email to council offices', share: 4, sample: 'Long emails, many issues', issue: 'Several problems in one email', q: 70 },
  { k: 'legacy', icon: Database, name: 'Legacy work orders', share: 0, sample: 'Nightly CSV export', issue: 'Stale statuses, cryptic codes', q: 58, note: 'status, not new reports' },
  { k: 'mail', icon: ScanText, name: 'Paper mail (scanned)', share: 1, sample: 'OCR of letters', issue: 'Handwriting, missing details', q: 63 },
  { k: 'sensors', icon: Radio, name: 'Sensors & fleet GPS', share: 12, sample: 'Streetlight faults, plow trackers', issue: 'Gaps when devices drop out', q: 88 },
]
const TRUST = [['act', 'Act alone'], ['check', 'Needs a check'], ['signal', 'Signal only']]

// One messy record from each hard source, and what the agent did with it.
const CASES = [
  {
    k: 'social', icon: MessagesSquare, label: 'Reddit post',
    raw: { head: 'r/pittsburgh · posted 2 h ago · 34 upvotes · 1 photo', body: 'Anyone else notice the crater on Murray near Forward? Ate my front tire lol. City\'s been "fixing" it for months 🙄' },
    steps: [
      { icon: Sparkles, t: 'Is it a city problem?', r: 'Yes: pothole (88% sure). The joke and sarcasm are ignored.', ok: true },
      { icon: MapPin, t: 'Where?', r: '"Murray near Forward" → Murray Ave & Forward Ave, Squirrel Hill (street-level only, no house number)', ok: true },
      { icon: Layers, t: 'Already known?', r: 'Matches REQ-2041, 180 m away, same type, 6 resident reports', ok: true },
      { icon: ShieldCheck, t: 'Can a social post act alone?', r: 'No. Social posts are a signal only: they can add weight, never open a request or dispatch a crew.', ok: 'warn' },
      { icon: EyeOff, t: 'Privacy', r: 'Username and photo are not stored. Only the place and the problem type are kept.', ok: true },
    ],
    out: { kind: 'ok', text: 'Added to REQ-2041 as a community signal (+1). Nobody was contacted.', link: '/ops/requests/REQ-2041' },
  },
  {
    k: 'phone', icon: Phone, label: '311 call',
    raw: { head: '311 call · 2 min 14 s · transcribed', body: 'Yeah hi, the light by the grocery store on, uh, Shady has been out like a week. It\'s real dark when I walk the dog.' },
    steps: [
      { icon: Sparkles, t: 'Is it a city problem?', r: 'Yes: streetlight out (93% sure)', ok: true },
      { icon: MapPin, t: 'Where?', r: 'Two places fit "grocery store on Shady": Shady Ave near Forward Ave and Shady Ave near Penn Ave. 64% sure.', ok: 'warn' },
      { icon: Clock3, t: 'How long?', r: '"Like a week" → reported out since about Nov 30', ok: true },
      { icon: ShieldCheck, t: 'Sure enough to act?', r: '64% is below your 80% bar, so the agent stops and asks a person.', ok: 'warn' },
    ],
    out: { kind: 'held', text: 'Held for staff with both places on a map. One click picks the right one.', link: '/ops?tab=decide' },
  },
  {
    k: 'legacy', icon: Database, label: 'Old work order',
    raw: { head: 'Work order export · row 88,213', mono: 'WO-88213 | PTHL | 1900 MURRAY AV | OPEN | 2023-03-02 | CREW: — | NOTE: "see 90117"' },
    steps: [
      { icon: Sparkles, t: 'Decode it', r: 'PTHL → pothole · "1900 MURRAY AV" → 1900 Murray Ave', ok: true },
      { icon: Clock3, t: 'Is the status believable?', r: 'Open for 1,010 days with no crew. Older than your 180-day cutoff, so it is marked stale, not trusted.', ok: 'warn' },
      { icon: Split, t: 'Linked records', r: 'WO-90117 at the same address was closed in June 2024. This one was never closed: a paperwork gap, not a live hole.', ok: true },
      { icon: Layers, t: 'What it tells us', r: 'Third pothole at this address in two years. Patching keeps failing here.', ok: true },
    ],
    out: { kind: 'ok', text: 'Asked Public Works to close WO-88213, and flagged 1900 Murray Ave as a repeat spot for the council.', link: '/ops/insights/repeat' },
  },
  {
    k: 'email', icon: Mail, label: 'Council email',
    raw: { head: 'To: district office · Subject: SEVERAL PROBLEMS!!', body: 'The sidewalk at 5813 Forbes is broken and my mom tripped. ALSO someone dumped a couch behind 380 Atwood. And the neighbor\'s dog barks all night. Call me 412-555-0148.' },
    steps: [
      { icon: Split, t: 'Split it', r: 'Three separate problems found in one email', ok: true },
      { icon: Check, t: '1 · Broken sidewalk, 5813 Forbes Ave', r: '→ Public Works. Injury mentioned, so safety risk goes up.', ok: true },
      { icon: Check, t: '2 · Dumped couch, behind 380 Atwood St', r: '→ Sanitation bulk pickup', ok: true },
      { icon: X, t: '3 · Barking dog', r: 'Not a city service request. The reply points to Animal Care & Control instead.', ok: 'no' },
      { icon: EyeOff, t: 'Privacy', r: 'Phone number removed from the public record, kept only for the reply.', ok: true },
    ],
    out: { kind: 'ok', text: 'Opened 2 requests, answered the third, and sent one reply that covers all three.', link: '/ops/requests' },
  },
]

export default function DataPage({ s, head }) {
  const m = useMe()
  const ed = can('data', m)
  const set = (k, v) => ed && setDataRule(k, v, m.name)
  const rules = s.rules.data || DATA_DEFAULTS
  const [ci, setCi] = useState(0)
  const [shown, setShown] = useState(99)
  const c = CASES[ci]
  useEffect(() => { setShown(0); const t = setInterval(() => setShown(n => { if (n >= c.steps.length) { clearInterval(t); return n } return n + 1 }), 650); return () => clearInterval(t) }, [ci])
  const replay = () => { setShown(0); let n = 0; const t = setInterval(() => { n++; setShown(n); if (n >= c.steps.length) clearInterval(t) }, 650) }

  return (
    <div className="page wide">
      {head}
      {!ed && <div className="callout" style={{ marginBottom: 14 }}><Lock size={15} style={{ flex: 'none' }} /><span style={{ flex: 1 }}>You can read every source and rule here. Only admins change them.</span><button className="btn sm" onClick={() => requestChange('change a data rule', m.name, 'an admin')}>Request a change</button></div>}
      <div className="funnel card">
        {[['1,284', 'records in', 'this week, all sources', Filter], ['296', 'duplicates merged', 'same place, same problem', Layers], ['41', 'held for staff', 'agent was unsure', TriangleAlert], ['35', 'set aside', 'spam, jokes, not a city service', X], ['912', 'became requests', 'with a place, a type and an owner', Check]].map(([n, l, sub, I], i) => (
          <div key={l} className={`fn ${i === 4 ? 'last' : ''}`}><I size={16} /><b>{n}</b><span>{l}</span><small>{sub}</small></div>
        ))}
      </div>

      <div className="srcgrid">
        {SOURCES.map(x => (
          <div key={x.k} className="card srccard spot lift">
            <div className="row" style={{ gap: 10 }}>
              <span className="srci"><x.icon size={18} /></span>
              <div style={{ flex: 1, minWidth: 0 }}><b>{x.name}</b><small>{x.sample}</small></div>
              <span className="share">{x.note ? '—' : `${x.share}%`}</span>
            </div>
            <div className="qbar"><i style={{ width: `${x.q}%`, background: x.q > 80 ? 'var(--green)' : x.q > 60 ? 'var(--amber)' : 'var(--red)' }} /></div>
            <div className="row tiny" style={{ justifyContent: 'space-between', marginTop: 6 }}><span className="muted">Clean on arrival</span><b>{x.q}%</b></div>
            <div className="srcissue"><TriangleAlert size={12} />{x.issue}</div>
            {ed ? <div className="seg sm trustseg" style={{ marginTop: 10 }}>
              {TRUST.map(([v, l]) => <button key={v} className={rules.trust[x.k] === v ? 'on' : ''} onClick={() => set(`trust.${x.k}`, v)}>{l}</button>)}
            </div> : <div className="trust-ro"><span>Trust</span><b>{TRUST.find(t => t[0] === rules.trust[x.k])?.[1]}</b></div>}
          </div>
        ))}
      </div>

      <div className="grid two-col" style={{ '--a': '1.5fr', marginTop: 14 }}>
        <div className="card">
          <div className="cardhead"><AgentMark size="sm" /><h3>Follow one messy record</h3><span className="right"><button className="btn sm ghost" onClick={replay}><Play size={13} />Replay</button></span></div>
          <div className="casetabs">{CASES.map((x, i) => <button key={x.k} className={ci === i ? 'on' : ''} onClick={() => setCi(i)}><x.icon size={14} />{x.label}</button>)}</div>
          <div className="case" key={ci}>
            <div className="raw">
              <div className="tiny muted" style={{ fontWeight: 650 }}>{c.raw.head}</div>
              {c.raw.mono ? <code>{c.raw.mono}</code> : <p>"{c.raw.body}"</p>}
            </div>
            <div className="csteps">
              {c.steps.map((st, i) => (
                <div key={i} className={`cstep ${i < shown ? 'in' : ''} ${st.ok === 'warn' ? 'warn' : st.ok === 'no' ? 'no' : ''}`}>
                  <span className="ci"><st.icon size={14} /></span>
                  <div><b>{st.t}</b><span>{st.r}</span></div>
                </div>
              ))}
            </div>
            <div className={`caseout ${c.out.kind} ${shown >= c.steps.length ? 'in' : ''}`}>
              {c.out.kind === 'held' ? <TriangleAlert size={16} /> : <Check size={16} />}
              <span style={{ flex: 1 }}>{c.out.text}</span>
              <Link to={c.out.link} className="btn sm">See it<ArrowRight size={13} /></Link>
            </div>
          </div>
        </div>

        <div className="grid">
          <div className="card pad">
            <h3 style={{ fontSize: 15 }}>Data rules</h3>
            <p className="tiny muted" style={{ margin: '4px 0 14px' }}>You set these. The agent follows them. Every change is logged.</p>
            <div className="rule">
              <div><b>Duplicate radius</b><small>Reports this close, same type, are merged</small></div>
              {ed ? <div className="seg sm">{[30, 60, 90].map(v => <button key={v} className={rules.matchRadius === v ? 'on' : ''} onClick={() => set('matchRadius', v)}>{v} m</button>)}</div> : <b className="rule-ro">{rules.matchRadius} m</b>}
            </div>
            <div className="rule">
              <div><b>Stale record cutoff</b><small>Old work orders past this are not trusted</small></div>
              {ed ? <div className="seg sm">{[90, 180, 365].map(v => <button key={v} className={rules.staleDays === v ? 'on' : ''} onClick={() => set('staleDays', v)}>{v} d</button>)}</div> : <b className="rule-ro">{rules.staleDays} days</b>}
            </div>
            <div className="rule">
              <div><b>Hide personal details</b><small>Names, phones and photos of people stay private</small></div>
              {ed ? <button className={`toggle ${rules.redact ? 'on' : ''}`} onClick={() => set('redact', !rules.redact)} aria-pressed={rules.redact}><i /></button> : <b className="rule-ro">{rules.redact ? 'On' : 'Off'}</b>}
            </div>
            <div className="rule">
              <div><b>Confidence bar</b><small>Below this, the agent asks a person</small></div>
              <Link to="/ops/settings" className="btn sm">{s.rules.threshold}%<ArrowRight size={13} /></Link>
            </div>
          </div>
          <div className="card pad">
            <h3 style={{ fontSize: 15 }}>Why social posts are "signal only"</h3>
            <div className="whylist">
              <div><X size={14} />Can be jokes, rumors or old photos</div>
              <div><X size={14} />Rarely include an exact address</div>
              <div><Check size={14} />Show what people care about, fast</div>
              <div><Check size={14} />Can raise priority of a confirmed request</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
