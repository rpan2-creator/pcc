import { submitReport, assign, crewEnRoute, crewCheckIn, crewClose, confirmFix, getState, clearRun, runCommand } from './store.js'
import { navigate } from './router.jsx'
import { openDrawer, closeDrawer, me, setPalette } from './session.js'

const wait = ms => new Promise(r => setTimeout(r, ms))

export const PRIYA_REPORT = { category: 'pothole', street: 'murray', t: 0.36, text: 'Huge pothole on Murray Ave near the bus stop. My tire hit it this morning and kids walk around it to get to school.' }
const q41 = () => getState().requests.find(x => x.id === 'REQ-2041')

// Flow A from the outline: one pothole, from report to confirmed fix, across all three apps.
// target: the control the presenter should press; it pulses while the step is open.
export const GUIDE = [
  { app: 'res', who: 'Priya', path: '/resident/report', target: '.screen .lbtn.primary, .screen .btn.primary', title: 'Priya reports a pothole',
    text: 'A photo and one sentence. The AI reads it, finds 11 earlier reports of the same pothole, and adds hers as a vote instead of a new ticket.', actionLabel: 'Send it for me',
    action: async () => { const r = await submitReport(PRIYA_REPORT); await wait(2200); clearRun(); if (r) navigate(`/resident/issue/${r.reqId}`) } },
  { app: 'ai', who: 'no one had to sort it', path: '/ops', target: '[data-inbox="REQ-2041"]', title: 'It lands in the staff inbox, already sorted',
    text: 'Merged, routed to Public Works and ranked high because of the school bus stop. The AI activity panel on the right shows each step, with the reason and an undo.' },
  { app: 'staff', who: 'Dana', path: '/ops', target: '[data-inbox="REQ-2041"] .ic-go', title: 'Dana clicks the one button on the card',
    text: '“Accept & assign” opens the request on the right, at exactly this step. Nothing else on the page asks for attention.', actionLabel: 'Open it for me',
    action: async () => openDrawer('REQ-2041', { action: true }) },
  { app: 'staff', who: 'Dana', path: '/ops', before: () => openDrawer('REQ-2041', { action: true }), target: '.drawer .dw-go .btn.primary', title: 'Confirm: the crew and the residents hear at once',
    text: 'The AI already picked the free crew and a day. One click books it, puts the job in the crew app and texts every resident who reported it.', actionLabel: 'Confirm for me',
    action: async () => { const q = q41(); if (['new', 'accepted'].includes(q.status)) { const s = getState(); const c = s.crews.find(x => x.dept === 'publicworks' && x.status === 'available') || s.crews.find(x => x.dept === 'publicworks'); assign('REQ-2041', c.id, 1, me().name) } closeDrawer() } },
  { app: 'ai', who: 'Dana asks, the AI does it', path: '/ops', before: () => setTimeout(() => setPalette(true, 'Send an update to everyone who reported on Murray Ave'), 400), target: '.palette .pv-go .btn.primary', title: 'Dana tells the AI to do a task',
    text: 'Not a chat: she types one instruction. The AI shows its plan, who it touches and whether it can be undone. She confirms; it ticks off each step and logs it.', actionLabel: 'Run it for me',
    action: async () => { setPalette(true, 'Send an update to everyone who reported on Murray Ave'); await wait(900); const b = document.querySelector('.palette .pv-go .btn.primary'); if (b) b.click(); else runCommand('murray', me().name); await wait(3600); setPalette(false) } },
  { app: 'crew', who: 'Tom', path: '/crew', target: '.screen .nextjob .lbtn, .screen .nextjob .btn', title: 'Next morning it is on Tom\'s route',
    text: 'Stops are ordered by risk and distance. “Start route” tells residents a crew is on the way.', actionLabel: 'Start the route',
    action: async () => { const q = q41(); if (q.status === 'scheduled' && !q.enRoute) crewEnRoute('REQ-2041', 12); navigate('/crew/job/REQ-2041') } },
  { app: 'crew', who: 'Tom', path: '/crew/job/REQ-2041', target: '.screen .lbtn.primary, .screen .btn.primary', title: 'On site: check in, safety, fix, photo',
    text: 'Safety checks unlock the fix. He closes it with an after photo. If something blocks the fix, “Can\'t finish” sends it back to the inbox.', actionLabel: 'Do all five steps',
    action: async () => { let q = q41(); if (q.status === 'scheduled') { crewCheckIn('REQ-2041'); await wait(500) } q = q41(); if (q.status === 'in_progress') crewClose('REQ-2041', 'Cut out the damaged area, filled and compacted hot asphalt.') } },
  { app: 'res', who: 'Priya', path: '/resident/issue/REQ-2041', target: '.screen .lbtn.primary, .screen .btn.primary', title: 'Priya confirms the fix',
    text: 'She sees the before and after photos. Only her “It\'s fixed” closes the request.', actionLabel: 'Tap “It\'s fixed”',
    action: async () => { if (q41().status === 'resolved') confirmFix('REQ-2041', true) } },
  { app: 'staff', who: 'Dana', path: '/ops/requests/REQ-2041', target: '.wf', title: 'One record, three apps, loop closed',
    text: 'All seven steps are lit. The timeline shows who did what in each app. Every action, by the AI or a person, can be undone from AI oversight.' },
]
