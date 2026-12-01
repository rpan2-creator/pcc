import { useEffect, useRef, useState } from 'react'
import { HardHat, Building2, Smartphone, ArrowRight, Play, Check, Camera, Sparkles, Layers, Route, Wrench, BellRing, Landmark, ShieldCheck, Undo2, Scale, HeartPulse, Users } from 'lucide-react'
import { Logo, ThemeToggle, PhoneQR } from '../components/Shell.jsx'
import { useStore, healthOf, reset, setGuided } from '../store.js'
import { CATEGORIES, DOMAINS } from '../data/city.js'
import { VORTEX } from '../data/photos.js'
import { CatIcon, HealthRing, healthColor, Num } from '../components/ui.jsx'
import { Link, navigate } from '../router.jsx'
import { GUIDE } from '../guide.js'

const N = 46
function Vortex() {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const cards = [...el.children]
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const items = cards.map((c, i) => ({ c, a: (i / cards.length) * Math.PI * 2 * 3.1, z: (i / cards.length), r: 0.75 + ((i * 37) % 10) / 22 }))
    let mx = 0, my = 0, tx = 0, ty = 0, raf, t0 = performance.now()
    const onMove = e => { tx = (e.clientX / innerWidth - 0.5); ty = (e.clientY / innerHeight - 0.5) }
    addEventListener('mousemove', onMove)
    const frame = now => {
      const t = (now - t0) / 1000
      mx += (tx - mx) * 0.05; my += (ty - my) * 0.05
      const W = innerWidth, H = innerHeight
      const spin = t * 0.06
      items.forEach(it => {
        let z = (it.z + (reduce ? 0 : t * 0.035)) % 1           // 0 far -> 1 near
        const depth = -1600 + z * 1900                          // translateZ
        const ang = it.a + spin
        const rad = (0.2 + z * 0.62) * Math.max(W, H) * 0.62 * it.r
        const x = Math.cos(ang) * rad - mx * 120 * z
        const y = Math.sin(ang) * rad * 0.62 - my * 90 * z
        const op = z < 0.12 ? z / 0.12 : z > 0.9 ? (1 - z) / 0.1 : 1
        it.c.style.transform = `translate3d(${x}px, ${y}px, ${depth}px) rotateZ(${Math.sin(ang) * 6}deg)`
        it.c.style.opacity = (op * (0.35 + z * 0.65)).toFixed(3)
        it.c.style.zIndex = Math.round(z * 100)
      })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); removeEventListener('mousemove', onMove) }
  }, [])
  const pics = Array.from({ length: N }, (_, i) => VORTEX[(i * 7) % VORTEX.length])
  return (
    <div className="vortex" ref={ref} aria-hidden="true">
      {pics.map((p, i) => (
        <div key={i} className="vx-card" style={i % 3 === 0 ? { width: 150, height: 150, margin: '-75px 0 0 -75px' } : null}>
          <img src={p.src} alt="" referrerPolicy="no-referrer" loading={i < 20 ? 'eager' : 'lazy'} onError={e => { e.currentTarget.style.display = 'none' }} />
          {CATEGORIES[p.cat] && <span>{CATEGORIES[p.cat].label}</span>}
        </div>
      ))}
    </div>
  )
}

function useReveal() {
  useEffect(() => {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: 0.14 })
    document.querySelectorAll('.reveal').forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [])
}

const PIPE = [
  ['res', Camera, 'Report', 'Photo + one sentence', 'Resident'],
  ['ai', Layers, 'Sort & merge', 'Duplicates become votes', 'AI'],
  ['ai', Route, 'Route & rank', 'Right team, right order', 'AI'],
  ['staff', Wrench, 'Fix', 'Crew closes with a photo', 'Staff + crew'],
  ['ai', BellRing, 'Keep everyone told', 'Real dates, auto follow-up', 'AI'],
  ['res', Check, 'Confirm', 'Resident checks the fix', 'Resident'],
]

export default function Landing() {
  const s = useStore()
  const h = healthOf(s)
  const [scrolled, setScrolled] = useState(false)
  useReveal()
  useEffect(() => {
    const f = () => setScrolled(scrollY > 40)
    addEventListener('scroll', f); return () => removeEventListener('scroll', f)
  }, [])
  const demo = () => { reset(); setTimeout(() => { setGuided(0); navigate(GUIDE[0].path) }, 50) }
  return (
    <div className="landing">
      <nav className={`lnav ${scrolled ? 'scrolled' : ''}`}>
        <Link to="/" className="row" style={{ gap: 10 }}><Logo size={30} /><b style={{ fontSize: 16, letterSpacing: '-.01em' }}>PCC</b><span className="tiny muted" style={{ marginLeft: 2 }}>Public Complaint Coordinator</span></Link>
        <span className="spacer" />
        <a href="#why" className="btn ghost sm">Why</a>
        <a href="#how" className="btn ghost sm">How it works</a>
        <a href="#problems" className="btn ghost sm">What it covers</a>
        <a href="#health" className="btn ghost sm">City health</a>
        <ThemeToggle />
        <Link to="/resident" className="btn sm"><Smartphone size={14} />Resident app</Link>
        <Link to="/crew" className="btn sm"><HardHat size={14} />Crew app</Link>
        <Link to="/ops" className="btn sm primary"><Building2 size={14} />Staff console</Link>
      </nav>

      <header className="hero">
        <Vortex />
        <div className="hero-glow" />
        <div className="hero-fade" />
        <div className="hero-center">
          <span className="hero-tag"><b>AI agent</b>for city services · Pittsburgh concept</span>
          <h1 style={{ marginTop: 22 }}>Every city problem.<br /><span className="glow">One coordinator.</span></h1>
          <p>An AI coordinator between residents, city staff and field crews.</p>
          <div className="hero-portals">
            {[
              ['/ops', 'staff', Building2, 'Staff console', 'One inbox for every city employee', 'Open the console', '/shots/staff.jpg'],
              ['/resident', 'res', Smartphone, 'Resident app', 'Report it, then watch it get fixed', 'Open the app', '/shots/resident.webp'],
              ['/crew', 'crew', HardHat, 'Crew app', 'Today\'s route, fixed with a photo', 'Open the app', '/shots/crew.webp'],
            ].map(([to, k, I, t, line, cta, img]) => (
              <Link key={to} to={to} className={`hpc ${k} spot`}>
                <span className={`hpc-img ${k === 'staff' ? 'wide' : 'tall'}`}><img src={img} alt="" loading="lazy" /></span>
                <span className="hpc-t"><span className="pi"><I size={18} /></span><span><b>{t}</b><small>{line}</small></span></span>
                <span className="btn sm hpc-go">{cta}<ArrowRight size={13} /></span>
              </Link>
            ))}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 18, justifyContent: 'center' }}>
            <button className="btn ghost" style={{ color: 'var(--tx2)' }} onClick={demo}><Play size={14} />Play the guided demo</button>
          </div>
        </div>
        <div className="scrollhint"><i />Scroll</div>
      </header>

      <section className="lsec reveal" id="who">
        <h2>Three apps. One loop.</h2>
        <div className="showcase" onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--rx', ((e.clientY - r.top) / r.height - .5).toFixed(3)); e.currentTarget.style.setProperty('--ry', ((e.clientX - r.left) / r.width - .5).toFixed(3)) }} onMouseLeave={e => { e.currentTarget.style.setProperty('--rx', 0); e.currentTarget.style.setProperty('--ry', 0) }}>
          <Link to="/ops" className="sc-browser"><div className="sc-bar"><i /><i /><i /><span>pcc · staff console</span></div><img src="/shots/staff.jpg" alt="Staff console overview with live city map" /></Link>
          <Link to="/resident" className="sc-phone left"><img src="/shots/resident.webp" alt="Resident app home with nearby problems" /></Link>
          <Link to="/crew" className="sc-phone right"><img src="/shots/crew.webp" alt="Crew app with today's jobs" /></Link>
        </div>
        <div className="lqr"><PhoneQR path="/resident" label="Resident app on your phone" /><PhoneQR path="/crew" label="Crew app on your phone" /></div>
        <div className="who3 slim">
          {[
            [Smartphone, 'Residents', 'Report, vote, confirm', '/resident'],
            [Building2, 'City staff', 'Decide, assign, oversee', '/ops'],
            [HardHat, 'Field crews', 'Check in, fix, photo', '/crew'],
          ].map(([I, t, p, to]) => (
            <Link key={t} to={to} className="card whocard spot lift"><span className="wi"><I size={20} /></span><span><b>{t}</b><small>{p}</small></span><ArrowRight size={16} className="go" /></Link>
          ))}
        </div>
      </section>

      <section className="lsec reveal" id="why">
        <h2>Cities are drowning in reports</h2>
        <div className="stats3">
          <a className="card stat spot lift" href="https://www.nyc.gov/assets/operations/downloads/pdf/pmmr2024/311.pdf" target="_blank" rel="noreferrer"><b>3.4M+</b><span>service requests completed a year</span><small>New York City 311</small></a>
          <a className="card stat spot lift" href="https://abc7chicago.com/society/i-team-dial-3-1-1/8125616/" target="_blank" rel="noreferrer"><b>~1M</b><span>311 complaints in one year, 9% still open</span><small>Chicago, 2019–20</small></a>
          <a className="card stat spot lift" href="https://engage.pittsburghpa.gov/neighborhood-services-hub" target="_blank" rel="noreferrer"><b>100K+</b><span>service requests a year, handled by a small team</span><small>Pittsburgh 311</small></a>
        </div>
        <p className="lead" style={{ marginTop: 18 }}>Reports arrive by phone, app, web, email and social media, and the loop back to residents breaks. Chicago's Inspector General recommended clearer public information on request status in a 2026 audit.</p>
      </section>

      <section className="lsec reveal" id="how">
        <h2>From report to confirmed fix</h2>
        <div className="pipeline">
          <div className="pipe-line"><i /></div>
          {PIPE.map(([k, I, t, p, who], i) => (
            <div key={t} className={`pst ${k}`} style={{ transitionDelay: `${i * 80}ms` }}>
              <div className="pic"><I size={28} /></div>
              <b>{t}</b><p>{p}</p>
              <span className={`who w-${k}`}>{who}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="lsec reveal" id="problems">
        <h2>Not just potholes and snow</h2>
        <p className="lead">{Object.keys(CATEGORIES).length} problem types · 7 service areas · 6 departments</p>
        <div className="domains">
          {Object.entries(DOMAINS).map(([k, d]) => (
            <div key={k} className="card dom spot lift">
              <div className="dh"><b>{d.label}</b></div>
              <div className="cats">{Object.entries(CATEGORIES).filter(([, c]) => c.domain === k).map(([ck, c]) => <span key={ck}><CatIcon c={ck} size={22} />{c.label}</span>)}</div>
            </div>
          ))}
          <div className="card dom" style={{ background: 'linear-gradient(135deg, var(--mintbg), transparent)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <Sparkles size={20} />
            <b style={{ fontSize: 15, marginTop: 10 }}>Something else?</b>
            <p className="small dim" style={{ marginTop: 4 }}>Just describe it. The AI sorts it.</p>
          </div>
        </div>
      </section>

      <section className="lsec reveal" id="health">
        <h2>City health, live</h2>
        <div className="card healthband spot">
          <div style={{ display: 'grid', placeItems: 'center' }}><HealthRing value={h.index} size={220} stroke={14} label="City health index" sub="live from the demo" /></div>
          <div>
            {h.domains.map(d => (
              <div key={d.key} className="row" style={{ gap: 12, padding: '7px 0' }}>
                <span className="small" style={{ width: 190, fontWeight: 600 }}>{d.label}</span>
                <span className="hbar" style={{ flex: 1, height: 8 }}><i style={{ width: `${d.score}%`, background: healthColor(d.score) }} /></span>
                <b className="mono" style={{ width: 30, textAlign: 'right' }}><Num value={d.score} /></b>
                <span className="tiny muted" style={{ width: 80, textAlign: 'right' }}>{d.open} open</span>
              </div>
            ))}
            <Link to="/ops/insights" className="btn" style={{ marginTop: 16 }}><HeartPulse size={15} />See the full City Health dashboard</Link>
          </div>
        </div>
      </section>

      <section className="lsec reveal">
        <h2>People stay in charge</h2>
        <div className="principles">
          {[
            [ShieldCheck, 'Stops when unsure', 'A person decides'],
            [Users, 'Big changes need approval', 'Managers sign off'],
            [Undo2, 'Everything can be undone', 'One click back'],
            [Scale, 'Fairness is a setting', 'The city sets it'],
            [Sparkles, 'Explains every ranking', 'Five clear factors'],
            [Building2, 'Works with existing systems', '311, work orders, GIS'],
          ].map(([I, t, p]) => <div key={t} className="card spot lift prin"><span className="pi2"><I size={20} /></span><b>{t}</b><p>{p}</p></div>)}
        </div>
      </section>

      <section className="lsec reveal" style={{ textAlign: 'center' }}>
        <h2>See it work</h2>
        <p className="lead" style={{ margin: '14px auto 0' }}>One pothole, from a phone to a crew and back.</p>
        <div className="row" style={{ gap: 10, justifyContent: 'center', marginTop: 26 }}>
          <button className="btn primary lg" onClick={demo}><Play size={16} />Play the guided demo</button>
          <Link to="/ops" className="btn lg">Explore on your own</Link>
        </div>
      </section>

      <footer className="lfoot">
        <span>PCC · Public Complaint Coordinator · a design concept. Set in Pittsburgh, PA as a concept. Not affiliated with the City of Pittsburgh. Requests and people are simulated. Map data © OpenStreetMap contributors.</span>
        <span className="spacer" />
        <Link to="/ops/settings/integrations" className="link">Integrations</Link>
        <Link to="/credits" className="link">Photo credits</Link>
      </footer>
    </div>
  )
}
