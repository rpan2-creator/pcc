import { useEffect, useMemo, useRef, useState, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Plus, Minus, LocateFixed, Maximize2, Minimize2, Box, Square, Navigation2, X, Cross, School, Landmark, Flame, ArrowRight } from 'lucide-react'
import { useTheme } from '../theme.js'
import { CATEGORIES, STREETS, DISTRICTS, districtName, toLL } from '../data/city.js'
import { priorityOf, getState } from '../store.js'
import { CAT_ICON, Photo } from './ui.jsx'
import { ago } from '../format.js'

// Real basemap: OpenStreetMap vector tiles served by OpenFreeMap (no key), styled here so the
// ground stays quiet and incidents carry the colour (Citizen), with a soft 3D city (Bump).
const OFM = 'https://tiles.openfreemap.org'
// For offline recording only: a local copy of the same tiles (never shipped with the site).
const LOCAL = typeof window !== 'undefined' && window.PCC_TILES
const FONT_R = ['Noto Sans Regular'], FONT_B = ['Noto Sans Bold']
const PAL = {
  dark: {
    bg: '#16181c', land: '#191b20', park: '#16231d', wood: '#15201b', water: '#0b1520', waterLine: '#13263b',
    minor: '#2b3038', street: '#333943', major: '#3f4652', motor: '#4d5563', casing: '#121418', rail: '#2a2e35',
    b0: '#1e2127', b1: '#2a2e36', label: '#8f96a1', labelMajor: '#b9bec7', halo: '#16181c', place: '#d5d9df', placeSub: '#7f8691',
    boundary: '#3a3f4a', poi: '#9aa1ab', light: 0.35,
  },
  light: {
    bg: '#eef0f3', land: '#f2f3f5', park: '#d6eadb', wood: '#cfe5d4', water: '#b7d5f0', waterLine: '#9cc4e8',
    minor: '#ffffff', street: '#ffffff', major: '#ffffff', motor: '#fff4d6', casing: '#d4d9e0', rail: '#d6dae1',
    b0: '#e1e5eb', b1: '#f4f5f7', label: '#5f6672', labelMajor: '#3c434e', halo: '#ffffff', place: '#2f3640', placeSub: '#6f7682',
    boundary: '#b9c0ca', poi: '#6f7682', light: 0.5,
  },
}
// line width in metres, converted to pixels per zoom (Pittsburgh latitude)
const K = 1 / (156543 * Math.cos((40.44 * Math.PI) / 180))
const mw = (m, minPx = 0.6) => ['interpolate', ['exponential', 2], ['zoom'], 8, Math.max(minPx * 0.4, m * K * 256), 12, Math.max(minPx, m * K * 4096), 20, m * K * 1048576]
const roads = (P, casing) => {
  const W = { motorway: 26, trunk: 22, primary: 20, secondary: 16, tertiary: 14, minor: 10, service: 6 }
  const color = c => ({ motorway: P.motor, trunk: P.motor, primary: P.major, secondary: P.major, tertiary: P.street, minor: P.minor, service: P.minor })[c]
  return Object.entries(W).map(([cls, w]) => ({
    id: `road-${cls}${casing ? '-case' : ''}`, type: 'line', source: 'omt', 'source-layer': 'transportation',
    minzoom: { motorway: 5, trunk: 6, primary: 8, secondary: 9, tertiary: 11, minor: 12.5, service: 14.5 }[cls],
    filter: ['all', ['==', ['get', 'class'], cls], ['!=', ['get', 'brunnel'], 'tunnel']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: casing
      ? { 'line-color': P.casing, 'line-width': mw(w + 4, cls === 'minor' ? 0.8 : 1.4) }
      : { 'line-color': color(cls), 'line-width': mw(w, { motorway: 1.6, trunk: 1.4, primary: 1.2, secondary: 1, tertiary: 0.8 }[cls] || 0.6) },
  }))
}

function buildStyle(P, light) {
  const empty = { type: 'FeatureCollection', features: [] }
  return {
    version: 8,
    glyphs: LOCAL ? `${LOCAL}/fonts/{fontstack}/{range}.pbf` : `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      omt: LOCAL ? { type: 'vector', tiles: [`${LOCAL}/vt/{z}/{x}/{y}.pbf`], minzoom: 0, maxzoom: 14, attribution: '© OpenStreetMap contributors · OpenFreeMap' } : { type: 'vector', url: `${OFM}/planet`, attribution: '© OpenStreetMap contributors · OpenFreeMap' },
      routes: { type: 'geojson', data: empty },
      hoods: { type: 'geojson', data: { type: 'FeatureCollection', features: DISTRICTS.map(d => ({ type: 'Feature', properties: { name: d.name }, geometry: { type: 'Point', coordinates: d.ll } })) } },
      path: { type: 'geojson', data: empty },
      reqs: { type: 'geojson', data: empty, cluster: true, clusterRadius: 46, clusterMaxZoom: 12, clusterProperties: { high: ['+', ['case', ['==', ['get', 'level'], 'high'], 1, 0]] } },
      bg: { type: 'geojson', data: empty },
      paths: { type: 'geojson', data: empty },
      spokes: { type: 'geojson', data: empty },
      heat: { type: 'geojson', data: empty },
      hoodfill: { type: 'geojson', data: empty },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': P.land } },
      { id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['match', ['get', 'class'], ['residential', 'suburb', 'neighbourhood'], true, false], paint: { 'fill-color': P.bg, 'fill-opacity': 0.6 } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': P.park } },
      { id: 'wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['match', ['get', 'class'], ['wood', 'grass'], true, false], paint: { 'fill-color': P.wood, 'fill-opacity': 0.7 } },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': P.water } },
      { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 10, paint: { 'line-color': P.water, 'line-width': mw(8) } },
      { id: 'boundary-state', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['==', ['get', 'admin_level'], 4], paint: { 'line-color': P.boundary, 'line-width': 1.4, 'line-dasharray': [3, 2] } },
      { id: 'boundary-county', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 7, filter: ['==', ['get', 'admin_level'], 6], paint: { 'line-color': P.boundary, 'line-width': 0.8, 'line-dasharray': [2, 2], 'line-opacity': 0.7 } },
      { id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 12, filter: ['match', ['get', 'class'], ['rail', 'transit'], true, false], paint: { 'line-color': P.rail, 'line-width': 1.2, 'line-dasharray': [3, 2] } },
      ...(light ? roads(P, true) : []),
      ...roads(P, false),
      { id: 'hood-fill', type: 'circle', source: 'hoodfill', paint: { 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, 14, 12, 46, 14, 170], 'circle-color': ['get', 'color'], 'circle-opacity': ['case', ['get', 'on'], 0.8, 0.5], 'circle-blur': 0.35, 'circle-stroke-width': ['case', ['get', 'on'], 2, 0], 'circle-stroke-color': '#fff' } },
      { id: 'heat', type: 'heatmap', source: 'heat', layout: { visibility: 'none' }, paint: { 'heatmap-weight': ['get', 'w'], 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 18, 14, 40], 'heatmap-intensity': 0.9, 'heatmap-opacity': 0.75, 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', 0.2, 'rgba(157,185,195,.45)', 0.45, 'rgba(234,172,101,.7)', 0.75, 'rgba(219,104,81,.85)', 1, 'rgba(255,90,78,.95)'] } },
      { id: 'route-glow', type: 'line', source: 'routes', paint: { 'line-color': ['match', ['get', 'band'], 'done', '#8E8E93', 'soon', '#30D158', 'mid', '#FF9F0A', '#FF453A'], 'line-width': mw(42, 6), 'line-opacity': 0.25, 'line-blur': 5 }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'route', type: 'line', source: 'routes', paint: { 'line-color': ['match', ['get', 'band'], 'done', '#8E8E93', 'soon', '#30D158', 'mid', '#FF9F0A', '#FF453A'], 'line-width': mw(9, 2.4) }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'paths', type: 'line', source: 'paths', paint: { 'line-color': ['case', ['get', 'blocked'], '#E5484D', '#F5B871'], 'line-width': ['case', ['get', 'on'], 3.2, 1.2], 'line-opacity': ['case', ['get', 'on'], 0.95, 0.16] }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'path-glow', type: 'line', source: 'path', paint: { 'line-color': '#F5B871', 'line-width': 10, 'line-opacity': 0.22, 'line-blur': 4 }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'path', type: 'line', source: 'path', paint: { 'line-color': light ? '#C98A3A' : '#F5B871', 'line-width': 3.2, 'line-dasharray': [1.6, 1.1] }, layout: { 'line-cap': 'round', 'line-join': 'round' } },
      { id: 'spokes', type: 'line', source: 'spokes', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#9DB9C3', 'line-width': 1.4, 'line-opacity': 0.8, 'line-dasharray': [2, 1.5] } },
      { id: 'spoke-dots', type: 'circle', source: 'spokes', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 4.2, 'circle-color': '#9DB9C3', 'circle-stroke-color': light ? '#fff' : '#16181c', 'circle-stroke-width': 1.5 } },
      { id: 'bg-dots', type: 'circle', source: 'bg', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, 2.4, 15, 4.5], 'circle-color': ['match', ['get', 'level'], 'high', '#F07A62', 'medium', '#E8B47A', light ? '#8B938C' : '#7f8781'], 'circle-opacity': 0.8, 'circle-stroke-color': light ? '#fff' : '#121418', 'circle-stroke-width': 1 } },
      {
        id: 'buildings', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 13.5, filter: ['!', ['has', 'hide_3d']],
        paint: {
          'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, P.b0, 120, P.b1],
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 14.5, 0.9],
        },
      },
      { id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name', layout: { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': FONT_R, 'text-size': 12, 'symbol-placement': 'line', 'text-letter-spacing': 0.1 }, paint: { 'text-color': P.waterLine, 'text-halo-color': P.halo, 'text-halo-width': 1 } },
      { id: 'waterway-name', type: 'symbol', source: 'omt', 'source-layer': 'waterway', minzoom: 11, filter: ['==', ['get', 'class'], 'river'], layout: { 'text-field': ['get', 'name'], 'text-font': FONT_R, 'text-size': 12, 'symbol-placement': 'line', 'text-letter-spacing': 0.12 }, paint: { 'text-color': P.waterLine, 'text-halo-color': P.halo, 'text-halo-width': 1 } },
      { id: 'road-label', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13, filter: ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'minor', 'trunk'], true, false],
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT_R, 'text-size': ['interpolate', ['linear'], ['zoom'], 14, 10, 18, 13], 'symbol-placement': 'line', 'text-max-angle': 30, 'symbol-spacing': 320 },
        paint: { 'text-color': ['match', ['get', 'class'], ['primary', 'secondary', 'trunk'], P.labelMajor, P.label], 'text-halo-color': P.halo, 'text-halo-width': 1.4 } },
      { id: 'poi-dot', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 15, filter: ['match', ['get', 'class'], ['hospital', 'school', 'college', 'town_hall', 'fire_station', 'police', 'library'], true, false], paint: { 'circle-radius': 3.5, 'circle-color': ['match', ['get', 'class'], 'hospital', '#FF6B6B', ['school', 'college', 'library'], '#5AA9FF', '#B0B6C0'], 'circle-stroke-color': P.halo, 'circle-stroke-width': 1.2 } },
      { id: 'poi-label', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 15, filter: ['match', ['get', 'class'], ['hospital', 'school', 'college', 'town_hall', 'fire_station', 'police', 'library'], true, false],
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT_R, 'text-size': 11, 'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-max-width': 9 }, paint: { 'text-color': P.poi, 'text-halo-color': P.halo, 'text-halo-width': 1.2 } },
      { id: 'place-hood', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 14.2, maxzoom: 16, filter: ['match', ['get', 'class'], ['suburb', 'neighbourhood', 'quarter'], true, false],
        layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': FONT_B, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9.5, 15, 12], 'text-letter-spacing': 0.14, 'text-max-width': 8, 'text-padding': 6 },
        paint: { 'text-color': P.placeSub, 'text-halo-color': P.halo, 'text-halo-width': 1.2 } },
      { id: 'hood-label', type: 'symbol', source: 'hoods', minzoom: 11, maxzoom: 14.2, layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': FONT_B, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 9.5, 14, 12.5], 'text-letter-spacing': 0.16, 'text-max-width': 8 }, paint: { 'text-color': P.placeSub, 'text-halo-color': P.halo, 'text-halo-width': 1.4, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0.7, 13.6, 1, 14.2, 0] } },
      { id: 'hood-val', type: 'symbol', source: 'hoodfill', layout: { 'text-field': ['get', 'label'], 'text-font': FONT_B, 'text-size': 11.5, 'text-allow-overlap': false }, paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,.55)', 'text-halo-width': 1.2 } },
      { id: 'place-town', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 7.5, maxzoom: 13, filter: ['match', ['get', 'class'], ['town', 'village'], true, false],
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT_R, 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 10, 12, 13] }, paint: { 'text-color': P.placeSub, 'text-halo-color': P.halo, 'text-halo-width': 1.2 } },
      { id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 12, filter: ['==', ['get', 'class'], 'city'],
        layout: { 'text-field': ['get', 'name'], 'text-font': FONT_B, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 10, 17] }, paint: { 'text-color': P.place, 'text-halo-color': P.halo, 'text-halo-width': 1.5 } },
      { id: 'place-state', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 8, filter: ['==', ['get', 'class'], 'state'],
        layout: { 'text-field': ['upcase', ['get', 'name']], 'text-font': FONT_B, 'text-size': 13, 'text-letter-spacing': 0.3 }, paint: { 'text-color': P.placeSub, 'text-halo-color': P.halo, 'text-halo-width': 1.2 } },
      // request clusters when zoomed out to the region (pins take over from zoom 12.5)
      { id: 'cluster', type: 'circle', source: 'reqs', maxzoom: 12.6, filter: ['has', 'point_count'],
        paint: { 'circle-radius': ['interpolate', ['linear'], ['get', 'point_count'], 2, 15, 40, 24, 160, 34], 'circle-color': ['case', ['>', ['get', 'high'], 0], 'rgba(255,69,58,0.88)', 'rgba(255,159,10,0.88)'], 'circle-stroke-color': light ? '#ffffff' : 'rgba(255,255,255,0.75)', 'circle-stroke-width': 2, 'circle-blur': 0.05 } },
      { id: 'cluster-halo', type: 'circle', source: 'reqs', maxzoom: 12.6, filter: ['has', 'point_count'],
        paint: { 'circle-radius': ['interpolate', ['linear'], ['get', 'point_count'], 2, 24, 40, 36, 160, 50], 'circle-color': ['case', ['>', ['get', 'high'], 0], 'rgba(255,69,58,0.16)', 'rgba(255,159,10,0.14)'] } },
      { id: 'cluster-n', type: 'symbol', source: 'reqs', maxzoom: 12.6, filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT_B, 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#ffffff' } },
      { id: 'single', type: 'circle', source: 'reqs', maxzoom: 12.6, filter: ['!', ['has', 'point_count']], paint: { 'circle-radius': 5, 'circle-color': ['match', ['get', 'level'], 'high', '#FF453A', 'medium', '#FF9F0A', '#9AA0AA'], 'circle-stroke-color': light ? '#fff' : '#16181c', 'circle-stroke-width': 1.5 } },
    ],
    light: { anchor: 'viewport', color: '#ffffff', intensity: P.light, position: [1.3, 210, 30] },
  }
}

// snow plan → coloured street lines (real street geometry)
function routeLines(plan, now) {
  if (!plan) return { type: 'FeatureCollection', features: [] }
  const out = []
  for (const r of plan.routes) {
    const st = STREETS.find(s => s.id === r.street); if (!st) continue
    const hrs = (r.end - now) / 36e5
    for (const part of st.ll) out.push({ type: 'Feature', properties: { street: r.street, band: r.end <= now ? 'done' : hrs <= 2 ? 'soon' : hrs <= 5 ? 'mid' : 'late' }, geometry: { type: 'LineString', coordinates: part } })
  }
  return { type: 'FeatureCollection', features: out }
}
const PA_BOUNDS = [[-81.2, 39.4], [-74.4, 42.6]]
const boundsOf = reqs => {
  const pts = reqs.map(q => toLL(q.x, q.y)); if (!pts.length) return [[-80.03, 40.40], [-79.89, 40.49]]
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]
}

const iconCache = {}
const TRUCK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>'
const iconSvg = c => (iconCache[c] ||= renderToStaticMarkup(createElement(CAT_ICON[c] || Navigation2, { size: 14, strokeWidth: 2.2 })))

export default function MapView({
  requests = [], selected, onSelect, snow, now, height = 460, theme: themeProp, home, legend = true,
  labels = true, total, path, stops, forcePins = false, initial = 'city', compact = false, tags = true, interactive = true, onPick,
  bg, paths, spokes, crews, hazards, pois, truck, flashes, hoverId, onHover, layers, hoods, onHood, heat, legendExtra, focusZoom = 16.2, controls = true, onCenter, centerPin = false,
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
  const tipRef = useRef(setTip); tipRef.current = id => { setTip(id); onHover?.(id) }
  const hoodRef = useRef(onHood); hoodRef.current = onHood
  const centerRef = useRef(onCenter); centerRef.current = onCenter
  const counts = useRef(null)

  // Small maps show the same view as the full-size map, just scaled down:
  // every halving of the width is one zoom level less.
  const ks = useRef(0)
  const fitCity = (animate = true) => {
    const m = map.current; if (!m) return
    const k = ks.current
    if (initial === 'home' && home) m.flyTo({ center: toLL(home.x, home.y), zoom: 15.7 + k, pitch: tilt ? 50 : 0, bearing: tilt ? -18 : 0, duration: animate ? 900 : 0 })
    else if (initial === 'focus' && requests[0]) m.flyTo({ center: toLL(requests[0].x, requests[0].y), zoom: focusZoom + k, pitch: 45, bearing: -15, duration: animate ? 900 : 0 })
    else m.fitBounds(boundsOf(requests), { padding: compact ? 20 : 48, maxZoom: 15, pitch: tilt ? 45 : 0, bearing: 0, duration: animate ? 900 : 0 })
  }

  // create map once per theme
  useEffect(() => {
    const light = theme === 'light'
    const P = PAL[light ? 'light' : 'dark']
    ks.current = !compact ? 0 : Math.max(-2, Math.min(0, Math.log2((box.current.clientWidth || 1000) / 1000)))
    const m = new maplibregl.Map({
      container: box.current, style: buildStyle(P, light), attributionControl: false,
      bounds: boundsOf(requests), fitBoundsOptions: { padding: compact ? 20 : 48, maxZoom: 15 },
      minZoom: 6, maxZoom: 19, maxPitch: 65, dragRotate: interactive, interactive,
      maxBounds: PA_BOUNDS, fadeDuration: 0,
    })
    map.current = m
    m.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')
    m.scrollZoom.setWheelZoomRate(1 / 160)
    m.on('load', () => { if (compact || forcePins) for (const l of ['cluster', 'cluster-halo', 'cluster-n', 'single']) m.setLayoutProperty(l, 'visibility', 'none'); setReady(true); fitCity(false); setZoom(m.getZoom()) })
    m.on('zoomend', () => setZoom(m.getZoom()))
    m.on('moveend', () => { const c = m.getCenter(); centerRef.current?.([c.lng, c.lat]) })
    if (centerPin) { m.on('dragstart', () => wrap.current?.classList.add('dragging')); m.on('dragend', () => wrap.current?.classList.remove('dragging')) }
    m.on('zoom', () => setZoom(m.getZoom()))
    m.on('rotate', () => setBearing(m.getBearing()))
    m.on('pitchend', () => setTilt(m.getPitch() > 10))
    m.on('click', () => pickRef.current(null))
    // clicking a cluster zooms into it
    m.on('click', 'cluster', async e => { const f = e.features[0]; const z = await m.getSource('reqs').getClusterExpansionZoom(f.properties.cluster_id); m.easeTo({ center: f.geometry.coordinates, zoom: Math.max(z, 12.8), duration: 600 }) })
    m.on('click', 'single', e => m.easeTo({ center: e.features[0].geometry.coordinates, zoom: 14.5, duration: 600 }))
    m.on('click', 'hood-fill', e => hoodRef.current?.(e.features[0].properties.id))
    for (const l of ['cluster', 'single', 'hood-fill']) { m.on('mouseenter', l, () => { m.getCanvas().style.cursor = 'pointer' }); m.on('mouseleave', l, () => { m.getCanvas().style.cursor = '' }) }
    const add = (el, ll, opts = {}) => extras.current.push(new maplibregl.Marker({ element: el, ...opts }).setLngLat(ll).addTo(m))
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
      const prevN = counts.current?.get(q.id)
      const fx = counts.current && prevN === undefined ? ' drop' : prevN !== undefined && n > prevN ? ' absorb' : ''
      const cls = `mv-pin lv-${p.level}${done ? ' done' : ''}${(pick || selected) === q.id ? ' sel' : ''}${hoverId === q.id ? ' hov' : ''}${topIds.has(q.id) ? ' tagged' : ''}${q.flags?.includes('blocked') && !done ? ' blocked' : ''}${stops?.[q.id] ? ' numbered' : ''}`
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
      if (fx) { el.classList.add(fx.trim()); setTimeout(() => el.classList.remove(fx.trim()), 1600) }
      el.setAttribute('aria-label', `${CATEGORIES[q.category].label}, ${q.address}`)
      const html = `<span class="halo"></span><span class="core">${done ? '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : iconSvg(q.category)}</span>${stops?.[q.id] ? `<span class="n stop">${stops[q.id]}</span>` : n > 2 ? `<span class="n">${n}</span>` : ''}${q.flags?.includes('blocked') && !done ? '<span class="bang">!</span>' : ''}${topIds.has(q.id) ? `<span class="tag">${CATEGORIES[q.category].label} · ${n}</span>` : ''}`
      if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html }
    })
    for (const [id, mk] of markers.current) if (!seen.has(id)) { mk.remove(); markers.current.delete(id) }
    if (ready) counts.current = new Map(ranked.map(({ q }) => [q.id, q.reports.length]))
  }, [ranked, pick, selected, ready, theme, snow, stops, hoverId])

  // cluster source mirrors the pins for region zooms
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    m.getSource('reqs')?.setData({ type: 'FeatureCollection', features: ranked.filter(x => !['resolved', 'closed'].includes(x.q.status)).map(({ q, p }) => ({ type: 'Feature', properties: { id: q.id, level: p.level }, geometry: { type: 'Point', coordinates: toLL(q.x, q.y) } })) })
  }, [ranked, ready])

  // a crew's route: stops joined in order
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    m.getSource('path')?.setData(path && path.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: path.map(p => toLL(p.x, p.y)) } } : { type: 'FeatureCollection', features: [] })
  }, [path, ready])

  // snow routes
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    m.getSource('routes')?.setData(routeLines(snow, now))
  }, [snow, now, ready])

  // background dots: every other open request, small (MP1)
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    m.getSource('bg')?.setData({ type: 'FeatureCollection', features: (bg || []).map(q => ({ type: 'Feature', properties: { level: priorityOf(q, s).level }, geometry: { type: 'Point', coordinates: toLL(q.x, q.y) } })) })
  }, [bg, ready])
  // every crew's route, the chosen one bright (MP4)
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    m.getSource('paths')?.setData({ type: 'FeatureCollection', features: (paths || []).filter(p => p.pts.length > 1).map(p => ({ type: 'Feature', properties: { on: !!p.on, blocked: !!p.blocked }, geometry: { type: 'LineString', coordinates: p.pts.map(x => toLL(x.x, x.y)) } })) })
  }, [paths, ready])
  // merged reports around one request, joined to it (MP2)
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    const f = []
    if (spokes) spokes.pts.forEach(p => { f.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [toLL(p.x, p.y), toLL(spokes.center.x, spokes.center.y)] } }); f.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: toLL(p.x, p.y) } }) })
    m.getSource('spokes')?.setData({ type: 'FeatureCollection', features: f })
  }, [spokes, ready])
  // neighbourhood bubbles (MP5)
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    m.getSource('hoodfill')?.setData({ type: 'FeatureCollection', features: (hoods || []).map(h => ({ type: 'Feature', properties: { id: h.id, color: h.color, label: h.label, on: !!h.on }, geometry: { type: 'Point', coordinates: h.ll } })) })
  }, [hoods, ready])
  // layer switches (MP3)
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    const L = layers || {}
    m.getSource('heat')?.setData({ type: 'FeatureCollection', features: (heat || []).map(q => ({ type: 'Feature', properties: { w: Math.min(1, q.reports.length / 6) }, geometry: { type: 'Point', coordinates: toLL(q.x, q.y) } })) })
    m.setLayoutProperty('heat', 'visibility', L.heat ? 'visible' : 'none')
    for (const l of ['poi-dot', 'poi-label']) m.setLayerZoomRange(l, L.pois ? 11.5 : 15, 24)
    for (const l of ['route', 'route-glow']) m.setLayoutProperty(l, 'visibility', L.snow === false ? 'none' : 'visible')
  }, [layers, heat, ready])
  // DOM markers that are not requests: crews, hazards, places, a moving truck, brief "new report" drops
  const others = useRef([])
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    others.current.forEach(mk => mk.remove()); others.current = []
    const add = (html, cls, x, y, title) => { const el = document.createElement('div'); el.className = cls; el.innerHTML = html; if (title) el.title = title; others.current.push(new maplibregl.Marker({ element: el }).setLngLat(toLL(x, y)).addTo(m)) }
    ;(crews || []).forEach(c => add(`<span class="tr">${TRUCK}</span>${c.label ? `<span class="trl">${c.label}</span>` : ''}`, `mv-truck ${c.on ? 'on' : ''} ${c.state || ''}`, c.x, c.y, c.name))
    ;(hazards || []).forEach(h => add(`<span class="hz">!</span><span class="hzl">${h.label}</span>`, `mv-haz ${h.kind || ''}`, h.x, h.y))
    ;(pois || []).forEach(p => add(`<span class="pi">${p.kind === 'hospital' ? '+' : p.kind === 'bus' ? 'B' : 'S'}</span><span class="pl">${p.label}</span>`, `mv-poi ${p.kind || ''}`, p.x, p.y))
    if (truck) add(`<span class="tr">${TRUCK}</span><span class="trl">${truck.label}</span>`, 'mv-truck live on', truck.x, truck.y)
  }, [crews, hazards, pois, truck, ready, theme])
  const seenFlash = useRef(new Set())
  useEffect(() => {
    const m = map.current; if (!m || !ready) return
    ;(flashes || []).forEach(f => {
      if (seenFlash.current.has(f.key)) return; seenFlash.current.add(f.key)
      const el = document.createElement('div'); el.className = `mv-flash ${f.kind}`; el.innerHTML = '<i></i><b></b>'
      const mk = new maplibregl.Marker({ element: el }).setLngLat(toLL(f.x, f.y)).addTo(m)
      setTimeout(() => mk.remove(), 2600)
    })
  }, [flashes, ready])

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
  const zc = forcePins ? (ez < 15.5 ? 'z-mid' : 'z-near') : !compact && ez < 12.6 ? 'z-region' : ez < 13.6 ? 'z-far' : ez < 15.5 ? 'z-mid' : ez < 16.6 ? 'z-near' : 'z-close'
  const openCount = ranked.filter(x => !['resolved', 'closed'].includes(x.q.status)).length

  return (
    <div ref={wrap} className={`mapview ${theme === 'light' ? 'light' : 'dark'} ${zc} ${full ? 'is-full' : ''} ${compact ? 'compact' : ''}`} style={{ height: full ? undefined : height }}>
      <div ref={box} className="mv-canvas" />
      {centerPin && <div className="mv-centerpin" aria-hidden="true"><b /><i /></div>}
      {!snow && !compact && !hoods && <div className="mv-live"><i />Live · {total ?? openCount} open{total > openCount ? ` · top ${openCount} shown` : ''}</div>}
      {interactive && controls && (
        <div className="mv-ctrl">
          <div className="grp">
            <button onClick={() => map.current?.zoomIn()} aria-label="Zoom in" title="Zoom in"><Plus size={17} /></button>
            <button onClick={() => map.current?.zoomOut()} aria-label="Zoom out" title="Zoom out"><Minus size={17} /></button>
          </div>
          <div className="grp">
            <button onClick={() => fitCity()} aria-label={home ? 'Back to my location' : 'Recenter'} title={home ? 'Back to my location' : 'Back to Pittsburgh'}><LocateFixed size={16} /></button>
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
            : <><span><i className="lv-high" />High</span><span><i className="lv-medium" />Medium</span><span><i className="lv-low" />Low</span>{crews && <span><i className="lg-truck" />Crew</span>}{spokes && <span><i className="lg-rep" />Resident report</span>}{legendExtra}<span className="hint">Circle with a number = requests nearby · small badge = reports merged</span></>}
        </div>
      )}
    </div>
  )
}
