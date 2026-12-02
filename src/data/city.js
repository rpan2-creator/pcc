
// PCC is set in Pittsburgh, PA. Street geometry and address points come from
// OpenStreetMap (see pgh-raw.js). Requests, residents and crews are demo data.
import { STREET_DATA, DISTRICT_CENTERS } from './pgh-raw.js'

export const CITY = { name: 'Pittsburgh', state: 'PA', center: [-79.965, 40.447] }

// plan units: 1 unit = 4.2 m, origin chosen so the city core sits around (500, 310)
const LAT0 = 40.445, LON0 = -79.96, M = 4.2
const KLAT = M / 111320, KLON = M / (111320 * Math.cos((LAT0 * Math.PI) / 180))
export const toLL = (x, y) => [+(LON0 + (x - 500) * KLON).toFixed(6), +(LAT0 - (y - 310) * KLAT).toFixed(6)]
export const fromLL = ([lon, lat]) => [500 + (lon - LON0) / KLON, 310 - (lat - LAT0) / KLAT]
const unpack = s => { const [a, b] = s.split(',').map(Number); return [(a - 8000000) / 1e5, (b + 4040000) / 1e5] }

const NAMES = { northside: 'North Side', downtown: 'Downtown', mtwash: 'Mount Washington', brookline: 'Brookline', strip: 'Strip District', hill: 'Hill District', southside: 'South Side', lawrenceville: 'Lawrenceville', oakland: 'Oakland', bloomfield: 'Bloomfield', highland: 'Highland Park', shadyside: 'Shadyside', greenfield: 'Greenfield', eastliberty: 'East Liberty', squirrelhill: 'Squirrel Hill', homewood: 'Homewood', pointbreeze: 'Point Breeze' }
export const DISTRICTS = DISTRICT_CENTERS.split(' ').map((e, i) => { const [id, c] = e.split(':'); const ll = unpack(c); const [x, y] = fromLL(ll); return { id, name: NAMES[id], n: i + 1, ll, x, y } })
export function districtAt(x, y) { let best = DISTRICTS[0], bd = Infinity; for (const d of DISTRICTS) { const dd = Math.hypot(d.x - x, d.y - y); if (dd < bd) { bd = dd; best = d } } return best.id }
export const districtName = id => DISTRICTS.find(d => d.id === id)?.name ?? id

const slug = n => n.toLowerCase().replace(/^(n|e) /, '').replace(/ (ave|st|blvd|rd)$/, '').replace(/[^a-z]+/g, '')
const KIND = { primary: 'emergency', secondary: 'arterial', tertiary: 'arterial', minor: 'residential' }
// kind: emergency | arterial | residential (plow priority)
export const STREETS = STREET_DATA.split('\n').map(line => {
  const [name, cls, parts, addrs] = line.split('|')
  const ll = parts.split(';').map(p => p.split(' ').map(unpack))
  const addresses = addrs.split(' ').map(a => { const [lx, ly, num, district] = a.split(','); const p = unpack(lx + ',' + ly); const [x, y] = fromLL(p); return { ll: p, x, y, num: +num, district } })
  let id = slug(name); if (id === 'brookline') id = 'brooklineblvd'
  const kind = ['forbes', 'fifth', 'penn', 'liberty', 'carson', 'baum'].includes(id) ? 'emergency' : ['centre', 'butler', 'murray', 'shady', 'negley'].includes(id) ? 'arterial' : KIND[cls]
  return { id, name, kind, ll, addresses }
})

// A real address on a street: t in [0, 1) picks one of its address points.
export function addressOnStreet(streetId, t) {
  const s = STREETS.find(s => s.id === streetId) || STREETS[0]
  const a = s.addresses[Math.min(s.addresses.length - 1, Math.floor(t * s.addresses.length))]
  return { x: a.x, y: a.y, num: a.num, district: a.district, address: `${a.num} ${s.name}`, street: s.id }
}
export function pointOnStreet(streetId, t) { const a = addressOnStreet(streetId, t); return [a.x, a.y] }
export const streetName = id => STREETS.find(s => s.id === id)?.name ?? id

export const DOMAINS = {
  streets: { label: 'Streets & sidewalks', color: 'var(--tx3)' },
  traffic: { label: 'Traffic & lighting', color: 'var(--tx3)' },
  water: { label: 'Water & drainage', color: 'var(--tx3)' },
  clean: { label: 'Trash & cleanliness', color: 'var(--tx3)' },
  parks: { label: 'Parks & trees', color: 'var(--tx3)' },
  housing: { label: 'Buildings & neighborhood', color: 'var(--tx3)' },
  winter: { label: 'Snow & ice', color: 'var(--tx3)' },
}

// target = days the city commits to (shown to residents as the service target)
export const CATEGORIES = {
  pothole: { label: 'Pothole', domain: 'streets', dept: 'publicworks', risk: 62, fix: 1.0, target: 5, color: '#F2875A' },
  sidewalk: { label: 'Broken sidewalk', domain: 'streets', dept: 'publicworks', risk: 44, fix: 2.0, target: 21, color: '#D9925F' },
  sign: { label: 'Damaged street sign', domain: 'streets', dept: 'transport', risk: 58, fix: 0.5, target: 3, color: '#E3A35B' },
  signal: { label: 'Traffic signal out', domain: 'traffic', dept: 'transport', risk: 95, fix: 0.3, target: 1, color: '#F25F4C' },
  streetlight: { label: 'Streetlight out', domain: 'traffic', dept: 'transport', risk: 52, fix: 1.0, target: 7, color: '#F1B83C' },
  vehicle: { label: 'Abandoned vehicle', domain: 'traffic', dept: 'transport', risk: 22, fix: 1.0, target: 10, color: '#C9A24A' },
  leak: { label: 'Water main leak', domain: 'water', dept: 'water', risk: 90, fix: 0.5, target: 1, color: '#3B9BE8' },
  flood: { label: 'Flooding or blocked drain', domain: 'water', dept: 'water', risk: 64, fix: 1.0, target: 2, color: '#4FB0D8' },
  sewer: { label: 'Sewer backup or odor', domain: 'water', dept: 'water', risk: 70, fix: 0.5, target: 1, color: '#3E86B8' },
  trash: { label: 'Missed trash pickup', domain: 'clean', dept: 'sanitation', risk: 24, fix: 0.5, target: 2, color: '#9CA36E' },
  dumping: { label: 'Illegal dumping', domain: 'clean', dept: 'sanitation', risk: 36, fix: 1.0, target: 5, color: '#8C9562' },
  graffiti: { label: 'Graffiti', domain: 'clean', dept: 'sanitation', risk: 14, fix: 1.0, target: 7, color: '#C77DA8' },
  tree: { label: 'Fallen tree or branch', domain: 'parks', dept: 'parks', risk: 70, fix: 1.0, target: 2, color: '#4CC38A' },
  park: { label: 'Damaged park equipment', domain: 'parks', dept: 'parks', risk: 40, fix: 2.0, target: 10, color: '#62B87E' },
  building: { label: 'Unsafe or vacant building', domain: 'housing', dept: 'code', risk: 66, fix: 2.0, target: 14, color: '#B08AE0' },
  heat: { label: 'No heat in rental', domain: 'housing', dept: 'code', risk: 85, fix: 0.5, target: 1, color: '#D47AD0' },
  noise: { label: 'Noise complaint', domain: 'housing', dept: 'code', risk: 18, fix: 0.3, target: 1, color: '#9B86D9' },
  rodent: { label: 'Rodents', domain: 'housing', dept: 'code', risk: 42, fix: 1.0, target: 10, color: '#8E7AB8' },
  snow: { label: 'Unplowed street', domain: 'winter', dept: 'publicworks', risk: 84, fix: 0.3, target: 1, color: '#7FB6EE' },
}

export const DEPARTMENTS = {
  publicworks: { name: 'Public Works', short: 'Public Works', crews: 4 },
  transport: { name: 'Transportation', short: 'Transportation', crews: 2 },
  water: { name: 'Water & Sewer', short: 'Water & Sewer', crews: 2 },
  sanitation: { name: 'Sanitation', short: 'Sanitation', crews: 2 },
  parks: { name: 'Parks & Forestry', short: 'Parks', crews: 2 },
  code: { name: 'Code Enforcement', short: 'Code Enforcement', crews: 2 },
}

// R5: the address nearest to a point on the map (for the draggable report pin)
export function nearestAddress(ll) {
  const [x, y] = fromLL(ll)
  let best = null, bd = 1e9
  for (const st of STREETS) st.addresses.forEach((a, i) => { const d = Math.hypot(a.x - x, a.y - y); if (d < bd) { bd = d; best = { street: st.id, t: (i + 0.5) / st.addresses.length, address: `${a.num} ${st.name}`, x: a.x, y: a.y, district: a.district, off: d * 4.2 } } })
  return best
}
