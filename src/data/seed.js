import { STREETS, CATEGORIES, addressOnStreet } from './city.js'

export const START = Date.parse('2026-12-07T09:12:00-05:00')
const H = 3600e3, D = 24 * H

function rng(seed) {
  let a = seed
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FIRST = ['Anya', 'Marcus', 'Elena', 'Tom', 'Aisha', 'Daniel', 'Grace', 'Luis', 'Nora', 'Sam', 'Wei', 'Fatima', 'Owen', 'Hannah', 'Jamal', 'Rosa', 'Ken', 'Maya', 'Ibrahim', 'Claire', 'Diego', 'Lena', 'Victor', 'Amara', 'Ben', 'Yuki', 'Tariq', 'Zoe', 'Paul', 'Ines', 'Kofi', 'Mei', 'Arjun', 'Sofia']
const LAST = ['Shah', 'Okafor', 'Novak', 'Brennan', 'Haddad', 'Kim', 'Alvarez', 'Murphy', 'Chen', 'Patel', 'Silva', 'Becker', 'Nguyen', 'Rossi', 'Adeyemi', 'Lund', 'Morales', 'Weber', 'Costa', 'Doyle']

export const TEXTS = {
  pothole: ['Deep pothole in the right lane, cars swerving around it', 'Pothole getting bigger after the rain', 'Big hole near the crosswalk, hit it on my bike'],
  sidewalk: ['Sidewalk slab lifted, tripping hazard', 'Cracked sidewalk near the bus stop', 'Uneven pavement, hard with a wheelchair'],
  sign: ['Stop sign knocked over at the corner', 'Street sign bent and facing the wrong way', 'Speed limit sign missing since last week'],
  signal: ['Traffic light stuck on red', 'Signal dark at the intersection, dangerous'],
  streetlight: ['Streetlight out, very dark at night', 'Light keeps flickering on and off', 'Two lights out on this block'],
  vehicle: ['Car with flat tires parked here for three weeks', 'Abandoned van, windows broken', 'Same car has not moved in a month, no plates'],
  leak: ['Water bubbling up from the street', 'Water running down the gutter for hours'],
  flood: ['Storm drain blocked, water pooling across the road', 'Street floods every time it rains'],
  sewer: ['Strong sewer smell from the manhole', 'Sewage coming up in the basement after rain'],
  trash: ['Trash not picked up on Monday', 'Recycling skipped again this week', 'Bags left out since last week'],
  dumping: ['Someone dumped a mattress and old furniture in the alley', 'Pile of construction debris left on the sidewalk', 'Tires dumped behind the playground'],
  graffiti: ['Graffiti on the underpass wall', 'Tags sprayed on the bus shelter', 'New graffiti on the park sign'],
  tree: ['Large branch down across the sidewalk', 'Tree fell after the wind, blocking part of the road', 'Branch hanging over the bike lane'],
  park: ['Playground swing chain broken', 'Bench in the park is smashed', 'Water fountain at the park not working'],
  building: ['Vacant house with doors open, kids going inside', 'Building facade cracking, bricks falling', 'Boarded house, people sleeping inside in the cold'],
  heat: ['No heat in our apartment for two days, landlord not answering', 'Radiators cold, baby at home'],
  noise: ['Loud construction before 7 AM every day', 'Party music until 3 AM on weeknights'],
  rodent: ['Rats running around the dumpsters behind the restaurant', 'Seeing rats in the alley every evening'],
  snow: ['Street still not plowed, cars stuck', 'Snow piled up, buses cannot get through', 'Side street completely blocked by snow'],
}

export function makeSeed() {
  const r = rng(20261207)
  const pick = a => a[Math.floor(r() * a.length)]
  const now = START
  const requests = []
  const reports = []
  let reqN = 1900, rptN = 8800
  const HERO_IDS = new Set(['REQ-1877', 'REQ-1964', 'REQ-2033', 'REQ-2041', 'REQ-2050', 'REQ-2056', 'REQ-2058', 'REQ-2060', 'REQ-2062', 'REQ-2064', 'REQ-2066'])
  const nextReq = () => { let id; do { id = `REQ-${reqN++}` } while (HERO_IDS.has(id)); return id }
  const residents = []
  for (let i = 0; i < 34; i++) residents.push({ id: `res-${i}`, name: `${FIRST[i]} ${LAST[(i * 7) % LAST.length]}` })

  const catWeights = [['pothole', 18], ['streetlight', 12], ['trash', 11], ['graffiti', 8], ['sidewalk', 7], ['dumping', 7], ['tree', 6], ['flood', 6], ['vehicle', 5], ['rodent', 4], ['noise', 5], ['park', 4], ['sign', 4], ['building', 3], ['heat', 2], ['sewer', 2], ['leak', 2], ['signal', 2]]
  const totalW = catWeights.reduce((s, c) => s + c[1], 0)
  const pickCat = () => { let x = r() * totalW; for (const [k, w] of catWeights) { if ((x -= w) < 0) return k } return 'pothole' }
  const statuses = ['new', 'new', 'accepted', 'scheduled', 'scheduled', 'in_progress', 'accepted']

  for (let i = 0; i < 150; i++) {
    const cat = pickCat()
    const street = pick(STREETS)
    const A = addressOnStreet(street.id, r())
    const nReports = r() < 0.55 ? 1 : 1 + Math.floor(r() * r() * 9)
    const age = Math.min((0.1 + r() * r() * 11) * D, CATEGORIES[cat].target * (r() < 0.2 ? 1.8 : 0.8) * D)
    const id = nextReq()
    const ids = []
    for (let k = 0; k < nReports; k++) {
      const res = pick(residents)
      const rid = `RPT-${rptN++}`
      ids.push(rid)
      reports.push({ id: rid, reqId: id, residentId: res.id, residentName: res.name, text: pick(TEXTS[cat]), channel: r() < 0.7 ? 'App' : r() < 0.7 ? 'Phone (311)' : r() < 0.6 ? 'Web' : 'Paper mail', at: now - age + k * (age / (nReports + 1)) })
    }
    requests.push({
      id, category: cat, dept: CATEGORIES[cat].dept, street: street.id,
      address: A.address, x: Math.round(A.x), y: Math.round(A.y), district: A.district,
      status: pick(statuses), reports: ids, upvotes: Math.floor(nReports * (1 + r() * 3) + r() * 4), downvotes: r() < 0.15 ? 1 + Math.floor(r() * 3) : 0,
      createdAt: now - age, confidence: 0.84 + r() * 0.15, flags: [], timeline: [], override: null,
    })
    // work that is already late is booked: the AI reminded the department days ago and they scheduled it
    const last = requests[requests.length - 1]
    if (age > CATEGORIES[cat].target * D && ['new', 'accepted'].includes(last.status)) { last.status = 'scheduled'; last.scheduledFor = now + (0.3 + r() * 1.5) * D }
  }

  // closed history, so the health numbers have something to stand on
  for (let i = 0; i < 40; i++) {
    const cat = pickCat()
    const street = pick(STREETS)
    const A = addressOnStreet(street.id, r())
    const id = nextReq()
    const rid = `RPT-${rptN++}`
    const res = pick(residents)
    const age = (2 + r() * 12) * D
    reports.push({ id: rid, reqId: id, residentId: res.id, residentName: res.name, text: pick(TEXTS[cat]), channel: 'App', at: now - age })
    requests.push({ id, category: cat, dept: CATEGORIES[cat].dept, street: street.id, address: A.address, x: Math.round(A.x), y: Math.round(A.y), district: A.district, status: 'closed', reports: [rid], upvotes: 1 + Math.floor(r() * 6), downvotes: 0, createdAt: now - age, closedAt: now - age + CATEGORIES[cat].target * (0.4 + r() * 0.8) * D, confidence: 0.93, flags: [], timeline: [], override: null })
  }

  const hero = (o) => {
    const id = o.id
    const ids = []
    ;(o.reps || []).forEach((t, k) => {
      const res = residents[(k * 5 + id.split('').reduce((a, c) => a + c.charCodeAt(0), 0)) % residents.length]
      const rid = `RPT-${rptN++}`
      ids.push(rid)
      reports.push({ id: rid, reqId: id, residentId: res.id, residentName: res.name, text: t, channel: k % 3 === 2 ? 'Phone (311)' : 'App', at: o.createdAt + k * Math.min(5 * H, (now - o.createdAt) / Math.max(1, (o.reps || []).length)) })
    })
    const A = addressOnStreet(o.street, o.t)
    const req = { flags: [], timeline: [], override: null, confidence: 0.93, upvotes: 0, downvotes: 0, address: A.address, ...o, x: Math.round(A.x), y: Math.round(A.y), district: A.district, reports: ids, dept: CATEGORIES[o.category].dept }
    delete req.reps; delete req.t
    requests.push(req)
    return req
  }

  hero({ id: 'REQ-2041', category: 'pothole', street: 'murray', t: 0.3, address: '1900 Murray Ave', status: 'new', upvotes: 22, createdAt: now - 4 * D - 3 * H,
    nearby: 'a school bus stop', confidence: 0.97,
    reps: ['Deep pothole in front of 1900 Murray, right by the school bus stop', 'Pothole on Murray near the bus stop, kids walk around it into the road', 'Huge hole outside 1900 Murray Ave', 'Murray Ave pothole getting worse, water inside it now', 'Big pothole Murray Ave by the bus stop', 'Same pothole as last week on Murray, still there'] })
  hero({ id: 'REQ-1877', category: 'tree', street: 'shady', t: 0.58, address: '2282 Shady Ave', status: 'accepted', upvotes: 9, createdAt: now - 1.6 * D,
    reps: ['Large branch down across the sidewalk on Shady Ave', 'Tree limb blocking half the sidewalk, people walking in the street'] })
  hero({ id: 'REQ-2050', category: 'signal', street: 'baum', t: 0.8, address: 'Baum Blvd & S Negley Ave', status: 'in_progress', upvotes: 31, createdAt: now - 5 * H, nearby: 'the UPMC Shadyside hospital corridor',
    reps: ['Traffic signal dark at Baum and Negley', 'Signal out by UPMC Shadyside, police directing traffic', 'Lights not working at Baum/Negley'] })
  hero({ id: 'REQ-2062', category: 'leak', street: 'liberty', t: 0.44, address: '4753 Liberty Ave', status: 'scheduled', upvotes: 14, createdAt: now - 20 * H, scheduledFor: now + 4 * H, crew: 'C-W1',
    reps: ['Water bubbling up from the street on Liberty Ave', 'Gutter running with clean water for hours'] })
  hero({ id: 'REQ-2064', category: 'heat', street: 'atwood', t: 0.68, address: '370 Atwood St, Apt 3B', status: 'new', upvotes: 4, createdAt: now - 9 * H,
    reps: ['No heat in our apartment for two days, landlord not answering', 'Same building, no heat on the 2nd floor either'] })
  hero({ id: 'REQ-2066', category: 'dumping', street: 'carson', t: 0.3, address: 'Alley behind 1312 E Carson St', status: 'new', upvotes: 7, createdAt: now - 26 * H,
    reps: ['Someone dumped a mattress and old furniture in the alley', 'Mattress and couch still in the alley, blocking the garage'] })

  // the agent was unsure about these, so a person decides
  const review = [
    hero({ id: 'REQ-2056', category: 'flood', street: 'greenfield', t: 0.24, address: '538 Greenfield Ave', status: 'review', upvotes: 3, createdAt: now - 7 * H, confidence: 0.62,
      reps: ['Big branch fell into the storm drain, water backing up onto the road'] }),
    hero({ id: 'REQ-2058', category: 'streetlight', street: 'centre', t: 0.4, address: 'Centre Ave & N Craig St', status: 'review', upvotes: 5, createdAt: now - 3 * H, confidence: 0.71,
      reps: ['The light at Centre and Craig keeps flashing, not sure if it is the street light or the signal'] }),
    hero({ id: 'REQ-2060', category: 'graffiti', street: 'smallman', t: 0.41, address: 'Smallman St under the 16th Street Bridge', status: 'review', upvotes: 2, createdAt: now - 2 * H, confidence: 0.74,
      reps: ['Spray paint on the wall under the 16th Street Bridge'] }),
  ]
  review[0].reviewKind = 'route'; review[0].guess = 'water'; review[0].alt = 'parks'
  review[0].reviewNote = 'The report mentions a fallen branch (Parks) and a blocked drain (Water & Sewer). Both teams could own it.'
  review[1].reviewKind = 'category'; review[1].guess = 'streetlight'; review[1].alt = 'signal'
  review[1].reviewNote = 'A flashing light at an intersection could be a streetlight or a traffic signal. A signal fault would be urgent.'
  review[2].reviewKind = 'merge'; review[2].guess = 'REQ-2033'; review[2].alt = 'new'
  review[2].reviewNote = 'It looks like REQ-2033 (graffiti 60 m away), but the photos show different walls.'
  const g = requests.find(q => q.category === 'graffiti' && q.status !== 'closed' && q.status !== 'review')
  if (g) { const old = g.id; g.id = 'REQ-2033'; g.street = 'smallman'; const A = addressOnStreet('smallman', 0.54); g.address = A.address; g.x = Math.round(A.x); g.y = Math.round(A.y); g.district = A.district; reports.forEach(p => { if (p.reqId === old) p.reqId = 'REQ-2033' }) }

  const priya = { id: 'res-priya', name: 'Priya Shah', district: 'squirrelhill', address: '1923 Murray Ave' }
  const priyaOld = hero({ id: 'REQ-1964', category: 'streetlight', street: 'murray', t: 0.58, address: '2001 Murray Ave', status: 'closed', upvotes: 6, createdAt: now - 12 * D, reps: ['Streetlight out in front of 2001 Murray'] })
  const pr = reports.find(p => p.reqId === 'REQ-1964'); pr.residentId = priya.id; pr.residentName = priya.name
  priyaOld.closedAt = now - 9 * D

  const crews = [
    ['C-PW1', 'publicworks', 'Public Works crew 1', 'R. Alvarez', 'assigned'], ['C-PW2', 'publicworks', 'Public Works crew 2', 'T. Brennan', 'available'],
    ['C-PW3', 'publicworks', 'Public Works crew 3', 'K. Osei', 'assigned'], ['C-PW4', 'publicworks', 'Public Works crew 4', 'M. Duarte', 'available'],
    ['C-T1', 'transport', 'Signals team', 'J. Park', 'assigned', 'REQ-2050'], ['C-T2', 'transport', 'Lighting and signs team', 'S. Iyer', 'available'],
    ['C-W1', 'water', 'Water crew 1', 'A. Nakamura', 'assigned', 'REQ-2062'], ['C-W2', 'water', 'Sewer crew', 'B. Kowal', 'available'],
    ['C-S1', 'sanitation', 'Bulk pickup truck', 'E. Fischer', 'available'], ['C-S2', 'sanitation', 'Graffiti removal', 'H. Lindqvist', 'assigned'],
    ['C-P1', 'parks', 'Forestry crew', 'L. Grant', 'assigned'], ['C-P2', 'parks', 'Parks maintenance', 'D. Moreau', 'available'],
    ['C-C1', 'code', 'Housing inspector', 'N. Farah', 'available'], ['C-C2', 'code', 'Building inspector', 'O. Lindgren', 'assigned'],
  ].map(([id, dept, name, lead, status, on]) => ({ id, dept, name, lead, status, on }))
  // booked work belongs to a crew, so each crew's app has today's jobs
  { const byDept = {}; crews.forEach(c => (byDept[c.dept] ||= []).push(c)); let k = 0
    requests.filter(q => ['scheduled', 'in_progress'].includes(q.status) && !q.crew).sort((a, b) => (a.scheduledFor || 0) - (b.scheduledFor || 0))
      .forEach(q => { const cs = byDept[q.dept]; if (cs) q.crew = cs[k++ % cs.length].id })
    // a crew is on site at one place at a time
    const seen = new Set()
    requests.filter(q => q.status === 'in_progress' && q.crew).sort((a, b) => (b.id === 'REQ-2050') - (a.id === 'REQ-2050')).forEach(q => { if (seen.has(q.crew) || q.crew === 'C-PW2') q.status = 'scheduled'; else seen.add(q.crew) }) }

  // crew 2 closed a few jobs yesterday, and dispatch has notes about today's route
  requests.filter(q => q.status === 'closed' && q.dept === 'publicworks').slice(0, 4).forEach((q, i) => {
    q.crew = 'C-PW2'; q.resolvedAt = now - (16 + i * 3) * H; q.closedAt = q.resolvedAt + 5 * H; q.afterPhoto = true
    q.fixNote = ['Cut out and filled with hot asphalt, compacted.', 'Ground down the lifted slab edge.', 'Cold patch, will be resurfaced in spring.', 'Filled and sealed the edges.'][i]
  })
  const pw2 = requests.filter(q => q.crew === 'C-PW2' && ['scheduled', 'in_progress'].includes(q.status))
  const dispatch = pw2.slice(0, 3).map((q, i) => ({
    id: `F-9${i}`, at: now - (40 + i * 35) * 60e3, kind: i === 1 ? 'priority' : 'schedule', actor: i === 1 ? 'agent' : 'Marcus Lee', reqId: q.id, tool: i === 1 ? null : 'Work order system',
    text: i === 0 ? `Marcus Lee added ${q.address} to Public Works crew 2's route` : i === 1 ? `Moved ${q.address} up your route: ${q.reports.length} residents waiting` : `Marcus Lee: bring cold patch for ${q.address}, hot mix plant opens late`,
    why: i === 1 ? 'More reports came in overnight.' : 'Dispatch note from Public Works.',
  }))

  const plows = Array.from({ length: 8 }, (_, i) => ({ id: `P-0${i + 1}`, driver: ['G. Ruiz', 'F. Byrne', 'N. Petrov', 'O. Mensah', 'C. Holt', 'V. Sato', 'Y. Amari', 'W. Dunn'][i], status: 'ready' }))

  const feed = [
    ['08:58', 'merge', 'Merged 3 reports into REQ-2050 (traffic signal out)', 'Same intersection, reported within 40 minutes, matching descriptions.', 'REQ-2050', '311 intake'],
    ['08:47', 'route', 'Sent REQ-2064 (no heat in rental) to Code Enforcement as urgent', 'No heat in December is a health risk. Target: 1 day.', 'REQ-2064', 'Work order system'],
    ['08:41', 'route', 'Sent REQ-2062 (water main leak) to Water & Sewer', 'Water & Sewer owns mains. Crew 1 has capacity today.', 'REQ-2062', 'Work order system'],
    ['08:40', 'notify', 'Told 2 residents on Liberty Ave a crew is coming today', 'Everyone who reported or follows a request gets an update when it changes.', 'REQ-2062', 'SMS / email'],
    ['08:22', 'review', 'Asked Dana to decide REQ-2056: Parks or Water & Sewer?', 'Confidence 62% is below the 80% threshold.', 'REQ-2056', null],
    ['08:05', 'merge', 'Merged a new report into REQ-2041 (pothole, 1900 Murray Ave)', 'Within 12 m of the existing request, same type, photo match 0.91.', 'REQ-2041', '311 intake'],
    ['07:48', 'priority', 'Raised REQ-2041 to High priority', 'School bus route, 22 upvotes, 4 days open.', 'REQ-2041', null],
    ['07:30', 'nudge', 'Reminded Sanitation about REQ-1931 (due tomorrow)', 'Due within 24 hours and not yet scheduled.', null, 'Work order system'],
    ['07:02', 'sync', 'Synced 41 work orders and 14 crew statuses', 'Scheduled sync with the work order system and fleet tracker.', null, 'Fleet tracker'],
  ].map(([t, kind, text, why, reqId, tool], i) => ({ id: `F-${100 + i}`, at: Date.parse(`2026-12-07T${t}:00-05:00`), kind, text, why, reqId, tool, actor: 'agent' }))
  // the AI's own merges and routings can be undone by a person
  const r2050 = requests.find(q => q.id === 'REQ-2050'), r2041 = requests.find(q => q.id === 'REQ-2041')
  feed[0].split = { reqId: 'REQ-2050', reports: r2050.reports.slice(1) }
  feed[5].split = { reqId: 'REQ-2041', reports: r2041.reports.slice(-1) }
  feed[1].unroute = 'REQ-2064'; feed[2].unroute = 'REQ-2062'

  return {
    version: 9, now, requests, reports, residents: [...residents, priya], priya: priya.id, crews, plows,
    feed, audit: [...dispatch.map(f => ({ ...f, id: 'A' + f.id.slice(1) })), ...feed.map(f => ({ ...f, id: 'A' + f.id.slice(1) }))].sort((a, b) => b.at - a.at), proposals: [], toasts: [],
    rules: { weights: { safety: 35, community: 15, age: 20, resources: 15, equity: 15 }, threshold: 80, equityGap: 1.0, autoMerge: true, autoNotify: true,
      auto: { merge: true, route: true, notify: true, nudge: true, dispatch: false },
      version: 14, effective: now - 3 * D + 2 * H, approvedBy: 'Alicia Gomez',
      history: [
        { v: 14, at: now - 3 * D + 2 * H, by: 'Alicia Gomez', what: 'Raised the equity weight from 10 to 15' },
        { v: 13, at: now - 17 * D, by: 'Alicia Gomez', what: 'Confidence threshold 75% → 80% after the October review' },
        { v: 12, at: now - 41 * D, by: 'Luis Ortega', what: 'Added the crew availability factor' },
      ] },
    tasks: [], ratings: [], tickN: 0,
    storm: null, stats: { merged: 38, routed: 52, nudges: 6, notified: 71 },
    following: ['REQ-2041'], upvoted: [], downvoted: [], seq: 3000, running: null, guided: null,
    inbox: [{ id: 'M-1', at: now - 9 * D, reqId: 'REQ-1964', text: 'Your streetlight report at 2001 Murray Ave is closed. Thanks for helping.' }],
  }
}
