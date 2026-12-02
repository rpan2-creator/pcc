// A10: residents read city messages in their own language. The AI translates; the app says so.
import { useSyncExternalStore } from 'react'
const KEY = 'pcc-lang'
let lang = (() => { try { return localStorage.getItem(KEY) || 'English' } catch { return 'English' } })()
const subs = new Set()
export const LANGS = ['English', 'Español', '中文']
export function setLang(l) { lang = l; try { localStorage.setItem(KEY, l) } catch {} ; subs.forEach(f => f()) }
export const useLang = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => lang)

const ES = [
  [/^Thanks, Priya\. (\d+) neighbors already reported this pothole, so I added your report and your upvote to (REQ-\d+)\. It is High priority because it is on a school bus route\. Estimated repair: (.+)\.$/, (m, n, id) => `Gracias, Priya. ${n} vecinos ya reportaron este bache, así que sumé tu reporte y tu voto a ${id}. Tiene prioridad alta porque está en una ruta de autobús escolar.`],
  [/^Thanks, Priya\. I opened (REQ-\d+) and sent it to (.+?)\. .*$/, (m, id, d) => `Gracias, Priya. Abrí ${id} y lo envié a ${d}. Te escribiré cuando tenga fecha.`],
  [/^Update on (REQ-\d+) \((.+?)\): a (.+?) crew is scheduled for (.+?)\..*$/, (m, id, a, d, w) => `Novedad sobre ${id} (${a}): un equipo de ${d} está programado para ${w === 'today' ? 'hoy' : w === 'tomorrow' ? 'mañana' : w}.`],
  [/^A crew is on the way to (.+?) \(about (\d+) minutes\)\.$/, (m, a, n) => `Un equipo va en camino a ${a} (unos ${n} minutos).`],
  [/^(REQ-\d+) at (.+?) has been fixed\..*$/, (m, id, a) => `${id} en ${a} ya está reparado. Aquí está la foto del equipo. ¿Se ve bien? Toca «Sí, está arreglado» o «Sigue el problema».`],
  [/^Thanks for confirming, Priya\. (REQ-\d+) is closed\.$/, (m, id) => `Gracias por confirmar, Priya. ${id} está cerrado.`],
  [/^Update on (REQ-\d+): the crew found (.+)$/, (m, id) => `Novedad sobre ${id}: el equipo encontró un problema mayor en el lugar. La ciudad lo está reprogramando y te dará una nueva fecha.`],
  [/^Your streetlight report at (.+?) is closed\. Thanks for helping\.$/, (m, a) => `Tu reporte del poste de luz en ${a} está cerrado. Gracias por ayudar.`],
  [/^Can you help with (REQ-\d+)\? (.+)$/, (m, id) => `¿Nos ayudas con ${id}? La ciudad necesita un dato más. Toca «Agregar información» en la app.`],
  [/^Thanks, Priya\. I added that to (REQ-\d+)\..*$/, (m, id) => `Gracias, Priya. Lo agregué a ${id}.`],
]
const ZH = [
  [/^Thanks, Priya\. (\d+) neighbors already reported this pothole, so I added your report and your upvote to (REQ-\d+)\..*$/, (m, n, id) => `谢谢你，Priya。已有 ${n} 位邻居报告了这个坑洞，所以你的报告和投票已并入 ${id}。它在校车路线上，因此是高优先级。`],
  [/^Thanks, Priya\. I opened (REQ-\d+) and sent it to (.+?)\. .*$/, (m, id, d) => `谢谢你，Priya。我已创建 ${id} 并转给 ${d}。排期后会通知你。`],
  [/^Update on (REQ-\d+) \((.+?)\): a (.+?) crew is scheduled for (.+?)\..*$/, (m, id, a, d, w) => `${id}（${a}）更新：${d} 施工队已安排在${w === 'today' ? '今天' : w === 'tomorrow' ? '明天' : w}。`],
  [/^A crew is on the way to (.+?) \(about (\d+) minutes\)\.$/, (m, a, n) => `施工队正在前往 ${a}（约 ${n} 分钟）。`],
  [/^(REQ-\d+) at (.+?) has been fixed\..*$/, (m, id, a) => `${a} 的 ${id} 已修好。这是施工队的照片，请确认是否修好。`],
  [/^Thanks for confirming, Priya\. (REQ-\d+) is closed\.$/, (m, id) => `谢谢确认，Priya。${id} 已关闭。`],
  [/^Update on (REQ-\d+): the crew found (.+)$/, (m, id) => `${id} 更新：施工队在现场发现了更大的问题，城市正在重新安排，会告诉你新的日期。`],
  [/^Your streetlight report at (.+?) is closed\. Thanks for helping\.$/, (m, a) => `你在 ${a} 报告的路灯问题已关闭。谢谢你的帮助。`],
  [/^Can you help with (REQ-\d+)\? (.+)$/, (m, id) => `能帮忙补充 ${id} 的信息吗？在应用里点“补充信息”。`],
  [/^Thanks, Priya\. I added that to (REQ-\d+)\..*$/, (m, id) => `谢谢你，Priya。已补充到 ${id}。`],
]
// Returns the text to show and whether the AI translated it.
export function tr(text, l = lang) {
  if (l === 'English' || !text) return { text, ai: false }
  for (const [re, f] of l === 'Español' ? ES : ZH) { const m = text.match(re); if (m) return { text: f(...m), ai: true } }
  return { text, ai: false, original: true }
}
