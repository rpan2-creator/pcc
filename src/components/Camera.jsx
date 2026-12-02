// R1–R4 (and W8): a camera that looks and behaves like the phone's own. A real street photo
// fills the screen and sways a little in the hand; the AI draws a box around what it sees;
// the shutter flashes and the shot flies up into the next screen.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Zap, ZapOff, RefreshCw } from 'lucide-react'
import { photoFor, EXTRA } from '../data/photos.js'
import { AgentMark } from './ui.jsx'

export function shotSrc(cat = 'pothole', after = false) {
  if (after) return (EXTRA.fix?.[cat] || EXTRA.crew).src
  return (photoFor(cat, 2) || photoFor('pothole', 2)).src
}

export default function Camera({ cat = 'pothole', label = 'Pothole', after = false, onShot, onClose, onLibrary, onSkip }) {
  const [host, setHost] = useState(null)
  const [flash, setFlash] = useState('auto')
  const [zoom, setZoom] = useState(1)
  const [seen, setSeen] = useState(false)
  const [focus, setFocus] = useState({ x: 50, y: 46, k: 0 })
  const [snap, setSnap] = useState(false)
  const ref = useRef(null)
  useEffect(() => { setHost(document.querySelector('.phone .screen')) }, [])
  useEffect(() => { const t = setTimeout(() => setSeen(true), 1500); return () => clearTimeout(t) }, [])
  const tap = e => { const r = ref.current.getBoundingClientRect(); setFocus({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100, k: focus.k + 1 }) }
  const shoot = () => { if (snap) return; setSnap(true); setTimeout(() => onShot?.(), 820) }
  const src = shotSrc(cat, after)
  if (!host) return null
  return createPortal(
    <div className={`cam ${snap ? 'snap' : ''}`} role="dialog" aria-label="Camera">
      <div className="cam-view" ref={ref} onClick={tap}>
        <img className="cam-img" src={src} alt="" style={{ '--z': zoom }} referrerPolicy="no-referrer" />
        <span key={focus.k} className="cam-focus" style={{ left: `${focus.x}%`, top: `${focus.y}%` }} />
        {seen && !snap && (
          <div className="cam-box"><span className="cam-tag"><AgentMark size="sm" />{label}{after ? '' : ' · 96%'}</span></div>
        )}
        <div className="cam-grid" />
      </div>
      <div className="cam-top">
        <button className="cam-ic" onClick={onClose} aria-label="Close camera"><X size={20} /></button>
        <span className="cam-mode">{after ? 'After photo' : 'Report a problem'}</span>
        <button className={`cam-ic ${flash === 'on' ? 'on' : ''}`} onClick={() => setFlash(f => f === 'auto' ? 'on' : f === 'on' ? 'off' : 'auto')} aria-label={`Flash ${flash}`}>{flash === 'off' ? <ZapOff size={18} /> : <Zap size={18} />}<small>{flash === 'auto' ? 'A' : ''}</small></button>
      </div>
      <div className="cam-bottom">
        <div className={`cam-hint ${seen ? 'ok' : ''}`}>{seen ? <><AgentMark size="sm" />{after ? 'Repair in frame. Take the photo.' : `${label} found. Take the photo.`}</> : <><span className="cam-scan" />Looking for the problem…</>}</div>
        <div className="cam-zoom">{[1, 2].map(z => <button key={z} className={zoom === z ? 'on' : ''} onClick={() => setZoom(z)}>{z === 1 ? '1×' : '2'}</button>)}</div>
        <div className="cam-row">
          <button className="cam-lib" onClick={onLibrary || shoot} aria-label="Choose from your photos"><img src={photoFor(cat, 0)?.src || src} alt="" referrerPolicy="no-referrer" /></button>
          <button className="cam-shutter" onClick={shoot} aria-label="Take photo"><i /></button>
          <button className="cam-ic flip" aria-label="Switch camera"><RefreshCw size={18} /></button>
        </div>
        <span className="cam-label">PHOTO</span>
        {onSkip && <button className="cam-skip" onClick={onSkip}>No photo? Describe it instead</button>}
      </div>
      {snap && <><div className="cam-flash" /><img className="cam-fly" src={src} alt="" referrerPolicy="no-referrer" /></>}
    </div>, host)
}

// R4/A8: the shot at the top of the next screen with the AI's box and three checks ticking in.
export function ShotCheck({ cat = 'pothole', label = 'Pothole · about 60 cm', checks, after }) {
  const [n, setN] = useState(0)
  useEffect(() => { const ts = checks.map((_, i) => setTimeout(() => setN(i + 1), 450 + i * 480)); return () => ts.forEach(clearTimeout) }, [])
  return (
    <div className="shotcheck">
      <div className="sc-ph"><img src={shotSrc(cat, after)} alt="Your photo" referrerPolicy="no-referrer" /><div className="sc-box" /><span className="sc-lab"><AgentMark size="sm" />{label}</span></div>
      <div className="sc-checks">{checks.map((c, i) => <span key={c} className={i < n ? 'on' : ''}><i>{i < n ? '✓' : ''}</i>{c}</span>)}</div>
    </div>
  )
}
