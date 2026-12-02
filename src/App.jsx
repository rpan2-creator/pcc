import { usePath, navigate } from './router.jsx'

// Old links from before the console was one platform keep working.
function legacy(path) {
  const [, area, sub, id] = path.split('/')
  if (area === 'dept') return sub === 'request' && id ? `/ops/requests/${id}` : sub === 'winter' ? '/ops/crews/snow' : sub === 'crews' ? '/ops/crews/fleet' : sub === 'map' ? '/ops/requests?view=map' : '/ops/requests?view=board'
  if (area === 'council') return sub === 'requests' && id ? `/ops/requests/${id}` : sub === 'patterns' ? '/ops/insights/repeat' : '/ops/insights'
  if (area === 'systems') return '/ops/settings/integrations'
  if (area === 'ops') return { decisions: '/ops?tab=decide', map: '/ops/requests?view=map', health: '/ops/insights', data: '/ops/agent/data', history: '/ops/agent' }[sub] || null
  return null
}
import Landing from './pages/Landing.jsx'
import Staff from './pages/Staff.jsx'
import Resident from './pages/Resident.jsx'
import Credits from './pages/Credits.jsx'
import Crew from './pages/Crew.jsx'
import { Toasts, Guided } from './components/Shell.jsx'

import { useEffect } from 'react'
import './theme.js'
import Backdrop from './components/Backdrop.jsx'

export default function App() {
  useEffect(() => {
    // pointer-driven light: the spotlight edge on the card under the cursor (M1) and a slight
    // parallax for every card's specular sheen (G3)
    let gr = 0
    const move = e => {
      const el = e.target.closest?.('.spot, .card, .icard, .crewcard, .hpc, .lcard'); if (el) { const r = el.getBoundingClientRect(); el.style.setProperty('--mx', `${e.clientX - r.left}px`); el.style.setProperty('--my', `${e.clientY - r.top}px`) }
      cancelAnimationFrame(gr); gr = requestAnimationFrame(() => { const d = document.documentElement.style; d.setProperty('--gx', (e.clientX / innerWidth - .5).toFixed(3)); d.setProperty('--gy', (e.clientY / innerHeight - .5).toFixed(3)) })
    }
    const down = e => {
      const b = e.target.closest?.('.btn, .lbtn'); if (!b) return
      const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height)
      const sp = document.createElement('span'); sp.className = 'ripple'
      sp.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`
      b.appendChild(sp); setTimeout(() => sp.remove(), 650)
    }
    // segmented controls: one indicator that slides to the selected option
    const place = () => document.querySelectorAll('.seg').forEach(seg => {
      const on = seg.querySelector(':scope > button.on'); if (!on) { seg.classList.remove('slid'); return }
      const x = on.offsetLeft + 'px', w = on.offsetWidth + 'px'
      if (seg.style.getPropertyValue('--sx') !== x || seg.style.getPropertyValue('--sw') !== w) { seg.style.setProperty('--sx', x); seg.style.setProperty('--sw', w) }
      if (!seg.classList.contains('slid')) requestAnimationFrame(() => seg.classList.add('slid'))
    })
    let raf = 0
    const mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place) })
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
    addEventListener('resize', place); place()
    addEventListener('pointermove', move); addEventListener('pointerdown', down)
    return () => { mo.disconnect(); removeEventListener('resize', place); removeEventListener('pointermove', move); removeEventListener('pointerdown', down) }
  }, [])

  const path = usePath()
  const to = legacy(path)
  useEffect(() => { if (to) navigate(to, { replace: true }) }, [to])
  const [, area, sub, id] = path.split('/')
  useEffect(() => { document.querySelector('.main')?.scrollTo?.(0, 0); if (!area) window.scrollTo(0, 0) }, [path])
  let page
  if (to) page = null
  else if (area === 'ops') page = <Staff sub={sub} id={id} />
  else if (area === 'resident') page = <Resident sub={sub} id={id} />
  else if (area === 'credits') page = <Credits />
  else if (area === 'crew') page = <Crew sub={sub} id={id} />
  else page = <Landing />
  return <><Backdrop />{page}<Toasts /><Guided /></>
}

