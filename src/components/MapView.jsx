import { useEffect, useMemo, useRef, useState, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Plus, Minus, LocateFixed, Maximize2, Minimize2, Box, Square, Navigation2, X, Cross, School, Landmark, Flame, ArrowRight } from 'lucide-react'
import { useTheme } from '../theme.js'
import { cityGeo, toLL, CITY_BOUNDS, routeLines } from '../data/geo.js'
import { CATEGORIES, LANDMARKS, DISTRICTS, districtName } from '../data/city.js'
import { priorityOf, getState } from '../store.js'
import { CAT_ICON, Photo } from './ui.jsx'
import { ago } from '../format.js'

// Base map palettes. Quiet ground so incidents carry the colour (Citizen), soft 3D city (Bump).
const PAL = {
  dark: {
    bg: '#1b1e23', block: '#121418', plaza: '#15181c', park: '#11201a', bank: '#15181c', water: '#0a1522', waterLine: '#13243a',
    minor: '#23272e', alley: '#1c1f24', res: '#2c3139', art: '#363c46', em: '#444b57', casing: '#15171b', bridge: '#2c3139',
    b0: '#1c1f25', b1: '#262a31', b2: '#383d47', light: 0.4,
  },
  light: {
    bg: '#f7f8fa', block: '#e5e8ed', plaza: '#eaedf1', park: '#cfe6d2', bank: '#e9edf2', water: '#b5d3f0', waterLine: '#9fc2e6',
    minor: '#ffffff', alley: '#f3f5f8', res: '#ffffff', art: '#ffffff', em: '#fff3d1', casing: '#d3d8e0', bridge: '#ffffff',
    b0: '#dbe0e8', b1: '#e8ebf0', b2: '#f8f9fb', light: 0.5,
  },
}
// pixels for a width in metres at zoom z (lat ~41)
const mw = m => ['interpolate', ['exponential', 2], ['zoom'], 10, (m * 1024) / 117000, 20, (m * 1048576) / 117000]
const mwk = (e, a, r) => ['interpolate', ['exponential', 2], ['zoom'], 10, ['match', ['get', 'kind'], 'emergency', (e * 1024) / 117000, 'arterial', (a * 1024) / 117000, (r * 1024) / 117000], 20, ['match', ['get', 'kind'], 'emergency', (e * 1048576) / 117000, 'arterial', (a * 1048576) / 117000, (r * 1048576) / 117000]]

function buildStyle(P) {
  const g = cityGeo()
  const src = data => ({ type: 'geojson', data })
  return {
    version: 8,
    sources: {
      blocks: src(g.blocks), plazas: src(g.plazas), parks: src(g.parks), banks: src(g.banks), water: src(g.water),
      minor: src(g.minor), major: src(g.major), bridges: src(g.bridges), buildings: src(g.buildings),
      routes: src({ type: 'FeatureCollection', features: [] }),
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': P.bg } },
      { id: 'blocks', type: 'fill', source: 'blocks', paint: { 'fill-color': ['case', ['get', 'park'], P.park, P.block] } },
      { id: 'plazas', type: 'fill', source: 'plazas', paint: { 'fill-color': P.plaza } },
      { id: 'parks', type: 'fill', source: 'parks', paint: { 'fill-color': P.park } },
      { id: 'banks', type: 'fill', source: 'banks', paint: { 'fill-color': P.bank } },
      { id: 'water', type: 'fill', source: 'water', paint: { 'fill-color': P.water } },
      { id: 'water-line', type: 'line', source: 'water', paint: { 'line-color': P.waterLine, 'line-width': 1.2 } },
      { id: 'alley', type: 'line', source: 'minor', filter: ['==', ['get', 'kind'], 'alley'], minzoom: 15, paint: { 'line-color': P.alley, 'line-width': mw(4) }, layout: { 'line-cap': 'round' } },
      { id: 'minor', type: 'line', source: 'minor', filter: ['==', ['get', 'kind'], 'minor'], paint: { 'line-color': P.minor, 'line-width': mw(9) }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'major-casing', type: 'line', source: 'major', paint: { 'line-color': P.casing, 'line-width': mwk(26, 20, 14) }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'major', type: 'line', source: 'major', paint: { 'line-color': ['match', ['get', 'kind'], 'emergency', P.em, 'arterial', P.art, P.res], 'line-width': mwk(22, 17, 12) }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'bridges', type: 'fill', source: 'bridges', paint: { 'fill-color': P.bridge } },
      { id: 'route-glow', type: 'line', source: 'routes', paint: { 'line-color': ['match', ['get', 'band'], 'done', '#8E8E93', 'soon', '#30D158', 'mid', '#FF9F0A', '#FF453A'], 'line-width': mw(46), 'line-opacity': 0.22, 'line-blur': 6 }, layout: { 'line-cap': 'round' } },
      { id: 'route', type: 'line', source: 'routes', paint: { 'line-color': ['match', ['get', 'band'], 'done', '#8E8E93', 'soon', '#30D158', 'mid', '#FF9F0A', '#FF453A'], 'line-width': mw(10), 'line-dasharray': [2, 1.2] }, layout: { 'line-cap': 'round' } },
      {
        id: 'buildings', type: 'fill-extrusion', source: 'buildings', minzoom: 11.5,
        paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['+', ['get', 'h'], ['*', ['get', 't'], 14]], 0, P.b0, 40, P.b1, 140, P.b2],
          'fill-extrusion-height': ['get', 'h'],
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 11.8, 0, 12.8, 0.92],
        },
      },
    ],
    light: { anchor: 'viewport', color: '#ffffff', intensity: P.light, position: [1.3, 210, 30] },
  }
}

const iconCache = {}
const iconSvg = c => (iconCache[c] ||= renderToStaticMarkup(createElement(CAT_ICON[c] || Navigation2, { size: 14, strokeWidth: 2.2 })))
const LM_ICON = { hospital: Cross, school: School, civic: Landmark, fire: Flame }

export default function MapView({
  requests = [], selected, onSelect, snow, now, height = 460, theme: themeProp, home, legend = true,
  labels = true, total, initial = 'city', compact = false, tags = true, interactive = true, onPick,
}) {
  const wrap = useRef(null), box = useRef(null), map = useRef(null)
  const markers = useRef(new Map()), extras = useRef([])
  const appTheme = useTheme()
  const theme = themeProp || appTheme
  const [ready, setReady] = useState(false)
  const [pick, setPick] = useState(null)
  const [tip, setTip] = useState(null)
  const [full, setFull] = useState(false)
  const [tilt, setTilt] = useState(initial === 'home')
  const [bearing, setBearing] = useState(0)
  const [zoom, setZoom] = useState(14)
  const s = getState()
  const ranked = useMemo(() => requests.map(q => ({ q, p: priorityOf(q, s) })), [requests, s])
  const pickRef = useRef(setPick); pickRef.current = id => { setPick(id); onPick?.(id) }
  const tipRef = useRef(setTip); tipRef.current = setTip

  // Small maps show the same view as the full-size map, just scaled down:
  // every halving of the width is one zoom level less.
  const ks = useRef(0)
  const fitCity = (animate = true) => {
    const m = map.current; if (!m) return
    const k = ks.current
    if (initial === 'home' && home) m.flyTo({ center: toLL(home.x, home.y), zoom: 15.7 + k, pitch: tilt ? 50 : 0, bearing: tilt ? -18 : 0, duration: animate ? 900 : 0 })
    else if (initial === 'focus' && requests[0]) m.flyTo({ center: toLL(requests[0].x, requests[0].y), zoom: 16.2 + k, pitch: 45, bearing: -15, duration: animate ? 900 : 0 })
    else m.fitBounds(CITY_BOUNDS, { padding: compact ? 10 : 24, pitch: tilt ? 45 : 0, bearing: 0, duration: animate ? 900 : 0 })
  }

  // create map once per theme
  useEffect(() => {
    const P = PAL[theme === 'light' ? 'light' : 'dark']
    ks.current = !compact ? 0 : Math.max(-2, Math.min(0, Math.log2((box.current.clientWidth || 1000) / 1000)))
    const m = new maplibregl.Map({
      container: box.current, style: buildStyle(P), attributionControl: false,
      bounds: CITY_BOUNDS, fitBoundsOptions: { padding: compact ? 10 : 24 },
      minZoom: 12.4 + ks.current, maxZoom: 19, maxPitch: 65, dragRotate: interactive, interactive,
      maxBounds: [[CITY_BOUNDS[0][0] - 0.03, CITY_BOUNDS[0][1] - 0.02], [CITY_BOUNDS[1][0] + 0.03, CITY_BOUNDS[1][1] + 0.02]],
      fadeDuration: 0,
    })
    map.current = m
    m.scrollZoom.setWheelZoomRate(1 / 300)
    m.on('load', () => { setReady(true); fitCity(false) })
    m.on('zoom', () => setZoom(m.getZoom()))
    m.on('rotate', () => setBearing(m.getBearing()))
    m.on('pitchend', () => setTilt(m.getPitch() > 10))
    m.on('click', () => pickRef.current(null))
    // static overlays: landmarks, street names, district names
    const add = (el, ll, opts = {}) => extras.current.push(new maplibregl.Marker({ element: el, ...opts }).setLngLat(ll).addTo(m))
    for (const l of LANDMARKS) {
      const el = document.createElement('div'); el.className = 'mv-lm'
      el.innerHTML = `<span class="i">${renderToStaticMarkup(createElement(LM_ICON[l.kind] || Landmark, { size: 12, strokeWidth: 2.4 }))}</span><span class="t">${l.name}</span>`
      add(el, toLL(l.x, l.y))
    }
    if (labels) {
      for (const lb of cityGeo().labels) {
        const el = document.createElement('div'); el.className = 'mv-street'; el.textContent = lb.name
        add(el, lb.ll, { rotation: lb.rot, rotationAlignment: 'map', pitchAlignment: 'map' })
      }
      for (const d of DISTRICTS) {
        const el = document.createElement('div'); el.className = 'mv-district'; el.textContent = d.name
        add(el, toLL(d.label[0], d.label[1] + (d.north ? 60 : -50)), { pitchAlignment: 'map', rotationAlignment: 'viewport' })
      }
    }
    if (home) {
      const el = document.createElement('div'); el.className = 'mv-home'; el.innerHTML = '<i></i><b></b>'
      add(el, toLL(home.x, home.y))
    }
    const ro = new ResizeObserver(() => m.resize()); ro.observe(box.current)
    return () => { ro.disconnect(); markers.current.forEach(mk => mk.remove()); markers.current.clear(); extras.current.forEach(mk => mk.remove()); extras.current = []; m.remove(); map.current = null; setReady(false) }
  }, [theme])

  // incident markers (diffed)
  useEffect(() => {
    const m = map.current; if (!m) return
    const seen = new Set()
    const topIds = tags && !snow ? new Set(ranked.filter(x => x.p.level === 'high' && !['resolved', 'closed'].includes(x.q.status)).sort((a, b) => b.p.score - a.p.score)
      .reduce((acc, x) => { if (acc.length < 4 && acc.every(y => Math.hypot(y.q.x - x.q.x, y.q.y - x.q.y) > 90)) acc.push(x); return acc }, []).map(x => x.q.id)) : new Set()
    ranked.forEach(({ q, p }, i) => {
      seen.add(q.id)
      const done = ['resolved', 'closed'].includes(q.status)
      const n = q.reports.length
      const cls = `mv-pin lv-${p.level}${done ? ' done' : ''}${(pick || selected) === q.id ? ' sel' : ''}${topIds.has(q.id) ? ' tagged' : ''}`
      let mk = markers.current.get(q.id)
      if (!mk) {
        const el = document.createElement('button'); el.type = 'button'
        el.style.setProperty('--d', `${Math.min(i, 80) * 8}ms`)
        el.addEventListener('click', e => { e.stopPropagation(); pickRef.current(el.dataset.id) })
        el.addEventListener('mouseenter', () => tipRef.current(el.dataset.id))
        el.addEventListener('mouseleave', () => tipRef.current(null))
        mk = new maplibregl.Marker({ element: el }).setLngLat(toLL(q.x, q.y)).addTo(m)
        markers.current.set(q.id, mk)
      }
      const el = mk.getElement()
      el.dataset.id = q.id
      el.className = `maplibregl-marker ${cls}`
      el.setAttribute('aria-label', `${CATEGORIES[q.category].label}, ${q.address}`)
      const html = `<span class="halo"></span><span class="core">${iconSvg(q.category)}</span>${n > 2 ? `<span class="n">${n}</span>` : ''}${topIds.has(q.id) ? `<span class="tag">${CATEGORIES[q.category].label} · ${n}</span>` : ''}`
      if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html }
    })
    for (const [id, mk] of markers.current) if (!seen.has(id)) { mk.remove(); markers.current.delete(id) }
  }, [ranked, pick, selected, ready, theme, snow])

  // snow routes
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    m.getSource('routes')?.setData(routeLines(snow, now))
  }, [snow, now, ready])

  // follow the selected request
  useEffect(() => {
    const m = map.current; if (!m || !ready || !selected) return
    const q = requests.find(r => r.id === selected)
    if (q && initial !== 'city') m.flyTo({ center: toLL(q.x, q.y), zoom: Math.max(m.getZoom(), 16 + ks.current), duration: 700 })
  }, [selected, ready])

  // fullscreen
  useEffect(() => {
    const f = () => { const on = document.fullscreenElement === wrap.current; setFull(on); setTimeout(() => map.current?.resize(), 60) }
    document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f)
  }, [])
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else if (wrap.current.requestFullscreen) wrap.current.requestFullscreen().catch(() => setFull(v => !v))
    else setFull(v => !v)
  }
  useEffect(() => { setTimeout(() => map.current?.resize(), 60) }, [full])

  const toggleTilt = () => {
    const m = map.current; if (!m) return
    const on = !tilt; setTilt(on)
    m.easeTo({ pitch: on ? 55 : 0, bearing: on ? -20 : 0, zoom: on ? Math.max(m.getZoom(), 15 + ks.current) : m.getZoom(), duration: 800 })
  }
  const card = ranked.find(x => x.q.id === pick)
  const tipQ = !card && tip && ranked.find(x => x.q.id === tip)
  const ez = zoom - ks.current
  const zc = ez < 13.5 ? 'z-far' : ez < 15.5 ? 'z-mid' : ez < 16.6 ? 'z-near' : 'z-close'
  const openCount = ranked.filter(x => !['resolved', 'closed'].includes(x.q.status)).length

  return (
    <div ref={wrap} className={`mapview ${theme === 'light' ? 'light' : 'dark'} ${zc} ${full ? 'is-full' : ''} ${compact ? 'compact' : ''}`} style={{ height: full ? undefined : height }}>
      <div ref={box} className="mv-canvas" />
      {!snow && !compact && <div className="mv-live"><i />Live · {total ?? openCount} open{total > openCount ? ` · top ${openCount} shown` : ''}</div>}
      {interactive && (
        <div className="mv-ctrl">
          <div className="grp">
            <button onClick={() => map.current?.zoomIn()} aria-label="Zoom in" title="Zoom in"><Plus size={17} /></button>
            <button onClick={() => map.current?.zoomOut()} aria-label="Zoom out" title="Zoom out"><Minus size={17} /></button>
          </div>
          <div className="grp">
            <button onClick={() => fitCity()} aria-label={home ? 'Back to my location' : 'Recenter'} title={home ? 'Back to my location' : 'Recenter on the city'}><LocateFixed size={16} /></button>
            <button onClick={toggleTilt} className={tilt ? 'on' : ''} aria-label="Toggle 3D" title={tilt ? '2D view' : '3D view'}>{tilt ? <Square size={15} /> : <Box size={16} />}</button>
            {!compact && <button onClick={toggleFull} aria-label="Full screen" title={full ? 'Exit full screen' : 'Full screen'}>{full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>}
          </div>
          {Math.abs(bearing) > 2 && <div className="grp"><button onClick={() => map.current?.easeTo({ bearing: 0, duration: 500 })} aria-label="Reset north" title="Reset north"><Navigation2 size={15} style={{ transform: `rotate(${-bearing}deg)`, transition: 'transform .1s' }} /></button></div>}
        </div>
      )}
      {tipQ && (
        <div className="mv-tip">
          <b>{CATEGORIES[tipQ.q.category].label}</b>
          <span>{tipQ.q.address} · {tipQ.q.reports.length} report{tipQ.q.reports.length === 1 ? '' : 's'}</span>
        </div>
      )}
      {card && (
        <div className="mv-card" key={card.q.id} onClick={e => e.stopPropagation()}>
          <div className="ph"><Photo c={card.q.category} seed={card.q.id.charCodeAt(6)} style={{ aspectRatio: '1', borderRadius: 12 }} /></div>
          <div className="bd">
            <div className="row" style={{ gap: 7 }}><i className={`lvl lv-${card.p.level}`} /><b>{CATEGORIES[card.q.category].label}</b></div>
            <div className="sub">{card.q.address} · {districtName(card.q.district)}</div>
            <div className="sub">{card.q.reports.length} report{card.q.reports.length === 1 ? '' : 's'} · {card.q.upvotes} votes · {ago(card.q.createdAt, s.now)}</div>
          </div>
          {onSelect && <button className="btn sm primary" onClick={() => onSelect(card.q.id)}>Open<ArrowRight size={13} /></button>}
          <button className="mv-x" onClick={() => setPick(null)} aria-label="Close"><X size={14} /></button>
        </div>
      )}
      {legend && !card && (
        <div className="mv-legend">
          {snow
            ? <><span><i style={{ background: '#30D158' }} />Within 2 h</span><span><i style={{ background: '#FF9F0A' }} />2–5 h</span><span><i style={{ background: '#FF453A' }} />Over 5 h</span></>
            : <><span><i className="lv-high" />High</span><span><i className="lv-medium" />Medium</span><span><i className="lv-low" />Low</span><span className="hint">Number = merged reports</span></>}
        </div>
      )}
    </div>
  )
}
