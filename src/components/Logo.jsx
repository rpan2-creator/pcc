// The team mark: three slanted blocks (Civic Red, Crew Amber, Resident Blue) carrying
// P · C · C, each with a map pin. `mark` drops the letters for small sizes (favicon, 16–24 px).
export const BRAND = { red: '#DB6851', amber: '#EAAC65', blue: '#9DB9C3', ink: '#28352E', paper: '#F9F0E5' }

const SKEW = 'skewX(-11)'
const BLOCKS = [[30, BRAND.red], [100, BRAND.amber], [170, BRAND.blue]]
// pin under block i: head centre x, tip at y=118
const pinX = i => 56 + i * 70
const pin = cx => `M${cx} 118c-3.4-5.8-10.6-12-10.6-19.6a10.6 10.6 0 1 1 21.2 0c0 7.6-7.2 13.8-10.6 19.6z`

export default function Logo({ height = 30, mark = false, className = '', title = 'PCC' }) {
  const w = Math.round(height * (264 / 124))
  return (
    <svg className={`pcclogo ${mark ? 'mark' : ''} ${className}`} width={w} height={height} viewBox="0 0 264 124" role="img" aria-label={title}>
      {/* outer light hairline so the ink outline never melts into a dark background */}
      <g className="pl-halo" transform={SKEW}>{BLOCKS.map(([x]) => <rect key={x} x={x} y="10" width="86" height="86" rx="22" />)}</g>
      {/* ink silhouette */}
      <g className="pl-ink" transform={SKEW}>{BLOCKS.map(([x]) => <rect key={x} x={x} y="10" width="86" height="86" rx="22" />)}</g>
      {/* blocks, each rising on load */}
      {BLOCKS.map(([x, c], i) => (
        <g key={x} className={`pl-b b${i}`}>
          <rect x={x} y="10" width="86" height="86" rx="22" fill={c} transform={SKEW} />
          <rect x={x + 6} y="14" width="74" height="30" rx="15" fill="#fff" opacity=".16" transform={SKEW} />
          {!mark && <text x={73 + i * 70} y="76" textAnchor="middle" className="pl-l" transform={SKEW}>{i ? 'C' : 'P'}</text>}
        </g>
      ))}
      {[0, 1, 2].map(i => (
        <g key={i} className={`pl-pin p${i}`}>
          <path className="pl-halo-p" d={pin(pinX(i))} />
          <path d={pin(pinX(i))} fill={BLOCKS[i][1]} stroke={BRAND.ink} strokeWidth="6" strokeLinejoin="round" />
          <circle cx={pinX(i)} cy="98.6" r="4.2" fill="#fff" />
        </g>
      ))}
    </svg>
  )
}
