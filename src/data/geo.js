// Geometry for the interactive map of Riverton (fictional). Everything is generated
// from the street plan in city.js, so pins, streets and snow routes always line up.
import { RIVER, STREETS, BRIDGES, PARKS, DISTRICTS } from './city.js'

const LAT0 = 41.20, LON0 = -78.40 // arbitrary anchor; no real map data is used
const M = 4.2 // metres per plan unit
const KLAT = M / 111320, KLON = M / (111320 * Math.cos((LAT0 * Math.PI) / 180))
export const toLL = (x, y) => [+(LON0 + (x - 500) * KLON).toFixed(6), +(LAT0 - (y - 310) * KLAT).toFixed(6)]
export const fromLL = ([lon, lat]) => [500 + (lon - LON0) / KLON, 310 - (lat - LAT0) / KLAT]
export const CITY_BOUNDS = [toLL(-10, 640), toLL(1010, -20)]

const RIVER_HALF = 18, BANK = 27
export function riverAt(x) {
  const cx = Math.max(0, Math.min(1000, x))
  for (let i = 0; i < RIVER.length - 1; i++) {
    const [x1, y1] = RIVER[i], [x2, y2] = RIVER[i + 1]
    if (cx >= x1 && cx <= x2) {
      const base = y1 + ((cx - x1) / (x2 - x1)) * (y2 - y1)
      const ext = x < 0 ? (x / 180) * 22 : x > 1000 ? ((x - 1000) / 140) * 12 : 0
      return base + ext + Math.sin(x / 70) * 3
    }
  }
  return RIVER[RIVER.length - 1][1]
}
const inWater = (x, y, pad = 0) => Math.abs(y - riverAt(x)) < RIVER_HALF + pad

function rng(seed) { let a = seed >>> 0; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296 } }
const poly = pts => ({ type: 'Polygon', coordinates: [[...pts, pts[0]].map(p => toLL(p[0], p[1]))] })
const line = pts => ({ type: 'LineString', coordinates: pts.map(p => toLL(p[0], p[1])) })
const feat = (geometry, properties = {}) => ({ type: 'Feature', geometry, properties })
const fc = features => ({ type: 'FeatureCollection', features })

function densify(pts, step = 4) {
  const out = []
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1]
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / step))
    for (let k = 0; k < n; k++) out.push([x1 + ((x2 - x1) * k) / n, y1 + ((y2 - y1) * k) / n])
  }
  out.push(pts[pts.length - 1])
  return out
}
// split a polyline wherever it runs through the river (unless it is a bridge)
function clipWater(pts, bridge) {
  if (bridge) return [pts]
  const parts = []; let cur = []
  for (const p of densify(pts)) {
    if (inWater(p[0], p[1], 6)) { if (cur.length > 1) parts.push(cur); cur = [] } else cur.push(p)
  }
  if (cur.length > 1) parts.push(cur)
  return parts
}
const parsePts = s => s.split(' ').map(p => p.split(',').map(Number))
function inPoly([x, y], pts) {
  let c = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

export const GRID_X = [-60, 0, 60, 120, 190, 262, 330, 402, 470, 540, 615, 690, 760, 830, 885, 940, 1000, 1060]
export const GRID_Y = [-60, 0, 40, 78, 115, 150, 188, 224, 262, 300, 340, 380, 430, 468, 505, 540, 575, 620, 680]
const BRIDGE_STREETS = new Set(['oak', 'washington', 'college'])

function build() {
  const r = rng(20261130)
  // water + banks
  const top = [], bot = [], btop = [], bbot = []
  for (let x = -300; x <= 1300; x += 10) {
    const y = riverAt(x)
    top.push([x, y - RIVER_HALF]); bot.unshift([x, y + RIVER_HALF])
    btop.push([x, y - BANK]); bbot.unshift([x, y + BANK])
  }
  const water = fc([feat(poly([...top, ...bot]))])
  const banks = fc([feat(poly([...btop, ...bbot]))])
  const parkPolys = PARKS.map(p => ({ name: p.name, pts: parsePts(p.pts) }))
  const parks = fc(parkPolys.map(p => feat(poly(p.pts), { name: p.name })))

  // roads
  const majorIds = new Set()
  const major = []
  for (const s of STREETS) {
    majorIds.add(s.id)
    for (const part of clipWater(s.pts, BRIDGE_STREETS.has(s.id))) major.push(feat(line(part), { id: s.id, kind: s.kind, name: s.name }))
  }
  const near = (v, arr) => arr.some(a => Math.abs(a - v) < 6)
  const vx = STREETS.filter(s => s.pts[0][0] === s.pts[1][0]).map(s => s.pts[0][0])
  const hy = STREETS.filter(s => Math.abs(s.pts[0][1] - s.pts[s.pts.length - 1][1]) < 20).map(s => s.pts[0][1])
  const minor = []
  for (const x of GRID_X) if (!near(x, vx)) for (const part of clipWater([[x, -120], [x, 740]], false)) minor.push(feat(line(part), { kind: 'minor' }))
  for (const y of GRID_Y) if (!near(y, hy)) for (const part of clipWater([[-140, y], [1140, y]], false)) minor.push(feat(line(part), { kind: 'minor' }))
  // alleys inside bigger blocks
  for (let i = 1; i < GRID_X.length - 2; i++) {
    const mx = (GRID_X[i] + GRID_X[i + 1]) / 2
    if (GRID_X[i + 1] - GRID_X[i] > 64) for (const part of clipWater([[mx, -60], [mx, 680]], false)) minor.push(feat(line(part), { kind: 'alley' }))
  }
  const bridges = fc(BRIDGES.map(x => { const y = riverAt(x); return feat(poly([[x - 8, y - BANK - 2], [x + 8, y - BANK - 2], [x + 8, y + BANK + 2], [x - 8, y + BANK + 2]])) }))

  // blocks and buildings
  const blocks = [], buildings = [], plazas = []
  const downtown = DISTRICTS.find(d => d.id === 'downtown')
  for (let i = 0; i < GRID_X.length - 1; i++) for (let j = 0; j < GRID_Y.length - 1; j++) {
    const x0 = GRID_X[i] + 5, x1 = GRID_X[i + 1] - 5, y0 = GRID_Y[j] + 5, y1 = GRID_Y[j + 1] - 5
    if (x1 - x0 < 12 || y1 - y0 < 10) continue
    const corners = [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, (y0 + y1) / 2]]
    if (corners.some(([x, y]) => inWater(x, y, BANK - RIVER_HALF + 4))) continue
    const c = [(x0 + x1) / 2, (y0 + y1) / 2]
    const park = parkPolys.some(p => inPoly(c, p.pts))
    blocks.push(feat(poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), { park }))
    if (park) continue
    const north = c[1] < riverAt(c[0])
    const isDowntown = north && c[0] > downtown.x0 && c[0] < downtown.x1 && c[1] > 120
    const outskirts = c[0] < 0 || c[0] > 1000 || c[1] < 0 || c[1] > 620
    // split around alley
    const cols = []
    const mid = (GRID_X[i] + GRID_X[i + 1]) / 2
    if (GRID_X[i + 1] - GRID_X[i] > 64) cols.push([x0, mid - 4], [mid + 4, x1]); else cols.push([x0, x1])
    if (r() < 0.08 && !isDowntown) { plazas.push(feat(poly([[x0 + 2, y0 + 2], [x1 - 2, y0 + 2], [x1 - 2, y1 - 2], [x0 + 2, y1 - 2]]))); continue }
    for (const [cx0, cx1] of cols) {
      const w = cx1 - cx0, h = y1 - y0
      const rows = h > 30 ? 2 : 1
      const lotW = isDowntown ? 16 + r() * 14 : 9 + r() * 7
      const n = Math.max(1, Math.round(w / lotW))
      for (let row = 0; row < rows; row++) {
        const ry0 = y0 + (row * h) / rows, ry1 = y0 + ((row + 1) * h) / rows
        for (let k = 0; k < n; k++) {
          if (r() < (outskirts ? 0.35 : 0.1)) continue
          const lx0 = cx0 + (k * w) / n + 0.8, lx1 = cx0 + ((k + 1) * w) / n - 0.8
          const depth = (ry1 - ry0) * (isDowntown ? 0.92 : 0.55 + r() * 0.35)
          const by0 = row === 0 ? ry0 + 0.8 : ry1 - depth, by1 = row === 0 ? ry0 + depth : ry1 - 0.8
          let hgt
          if (isDowntown) hgt = 16 + Math.pow(r(), 2.2) * 150
          else if (north && c[0] > 660) hgt = 9 + r() * 26
          else hgt = 5 + r() * (outskirts ? 7 : 13)
          buildings.push(feat(poly([[lx0, by0], [lx1, by0], [lx1, by1], [lx0, by1]]), { h: Math.round(hgt), t: +r().toFixed(2) }))
        }
      }
    }
  }
  // street-name anchors (one or two per major street)
  const labels = []
  for (const s of STREETS) {
    const [a, b] = [s.pts[0], s.pts[s.pts.length - 1]]
    const vertical = Math.abs(b[0] - a[0]) < Math.abs(b[1] - a[1])
    for (const t of vertical ? [0.22, 0.78] : [0.3, 0.75]) {
      const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
      if (!inWater(p[0], p[1], 14)) labels.push({ id: s.id + t, name: s.name, ll: toLL(p[0] + (vertical ? 0 : 0), p[1]), rot: vertical ? 90 : Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI })
    }
  }
  return {
    water, banks, parks, bridges,
    major: fc(major), minor: fc(minor),
    blocks: fc(blocks), plazas: fc(plazas), buildings: fc(buildings),
    labels,
  }
}

let cache
export const cityGeo = () => (cache ||= build())

// Snow plan routes as lines, matched to the street plan
export function routeLines(plan, now) {
  if (!plan) return fc([])
  const out = []
  for (const r of plan.routes) {
    const s = STREETS.find(s => s.id === r.street)
    if (!s) continue
    const hrs = (r.end - now) / 3600e3
    for (const part of clipWater(s.pts, BRIDGE_STREETS.has(s.id))) out.push(feat(line(part), { street: r.street, band: r.end <= now ? 'done' : hrs <= 2 ? 'soon' : hrs <= 5 ? 'mid' : 'late' }))
  }
  return fc(out)
}
