import type { Landscape } from '@/lib/weather/forecast-landscape'

// Draw in the same coordinate system as the forecast sky. The foreground
// is independent of the weather layer and can sit on any matching terrain.
function Bridge({ day }: { day: boolean }) {
  return <g fill="none" stroke={day ? '#a13d37' : '#492e55'}>
    <path strokeWidth="3" d="M61 69H210M94 70v11m52-11v11m46-11v11" />
    <path strokeWidth="2" d="M78 68l12-13h27l14 13 12-13h31l14 13 12-13h14" />
    <path d="M91 68V56l7 12 8-12 9 12V56m28 12V56l8 12 8-12 8 12 7-12v12m27 0V56l7 12" />
    <path stroke="#ffd58e" strokeDasharray="3 5" d="M72 67h138" />
  </g>
}

function Sailboats() {
  return <g>
    {[[128,69,.7],[156,63,1],[187,72,.45]].map(([x,y,s]) =>
      <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
        <path fill="#f7f7e5" d="M0 1V-24L-12 1zM2-18L11 1H2z"/>
        <path fill="#e97143" d="M-7-10l7-14v6zM-11-1H0v2h-12z"/>
        <path fill="#122945" d="M-14 3h28l-5 5H-9z"/>
        <path fill="#b6e7fd" d="M-12 9h20v1h-20zM-6 12H6v1H-6z"/>
      </g>)}
  </g>
}

function Lighthouse() {
  return <g transform="translate(164 17)">
    <path fill="#203356" d="M-45 65v-3h10v-4h9v-3h10v-4H7v4h9v4h9v5h14v3z"/>
    <path fill="#f5eddb" d="M-5 18H5l5 38h-20zM-29 43h16v12h-16z"/>
    <path fill="#c52d34" d="M-6 22H6l1 9H-7zM-8 40H8l1 9H-9zM-33 43l11-8 12 8z"/>
    <path fill="#324676" d="M1 20h4l5 36H4z" opacity=".45"/>
    <path fill="#142642" d="M-8 19v-3h2V8h-2l8-8 8 8H6v8h2v3zM-2 33h3v4h-3zM-3 50h5v6h-5z"/>
    <path fill="#ffdc7f" d="M-4 9h8v6h-8zM-26 46h4v4h-4z"/>
    <path fill="#ffeba3" opacity=".35" d="M-4 10l-53-7v17l53-6z"/>
  </g>
}

function Fields({ day }: { day: boolean }) {
  return <>
    <path fill={day ? '#e9ac42' : '#735577'} d="M0 100V61l107-3 47 6 56-6v42z"/>
    <path fill={day ? '#bd713e' : '#3c385e'} d="M0 69l161-2-75 33H0zM116 100l48-32-24 32zM165 68l30 32h-17zM170 67l40 9v11z"/>
    <path fill="#3c415a" d="M129 64V46l10-9 12 9v18zM149 64V35l10-6 9 6v29zM167 64V44l7-5 7 5v20z"/>
    <path fill={day ? '#ffefc2' : '#7981a0'} d="M150 37h12v26h-12zM169 46h6v17h-6z"/>
    <path fill="#ac4441" d="M117 64V51l8-8h12l9 8v13z"/>
    <path fill="#22304c" d="M113 52l11-11h14l12 11h-5l-9-8h-10l-9 8zM126 55h10v9h-10z"/>
    <path fill="#153848" d="M182 72h4V48h-5v-8h4v-7h4v6h3v11h-4v22z"/>
  </>
}

function Landmark({ area }: { area: Landscape }) {
  switch (area) {
    case 'district': return <g transform="translate(160 12)">
      <path fill="#eee7d6" d="M-5 65l1-57 4-8 4 8 1 57z" />
      <path fill="#a6a9bd" d="M0 0l4 8 1 57H0z"/>
      <path fill="#293751" d="M-3 10h2v2h-2zM1 10h2v2H1z"/>
      <path fill="#194852" d="M-65 65v-8h11v-5h11v3h10v-6h10v5h11v8h26v-6h7v-6h9v6h11v-4h12v13z"/>
    </g>
    case 'gateway': return <g fill="none">
      <path stroke="#344861" strokeWidth="7" d="M129 77C141 0 177 0 191 77"/>
      <path stroke="#e8f6ff" strokeWidth="5" d="M127 77C142 0 176 0 189 77"/>
      <path stroke="#fff" d="M124 77C140-2 176-2 187 77"/>
    </g>
    case 'austin': return <g transform="translate(158 25)">
      <path fill="#95474a" d="M-34 47V35h14v-4h7v-6h3V14l4-6h4V0h4v8h4l4 6v11h3v6h6v4h13v12z"/>
      <path fill="#ffa478" d="M-33 36h64v6h-64zM-12 27h23v4h-23zM-9 16H9v8H-9zM-8 14l4-6H3l4 6z"/>
      <path stroke="#543455" strokeDasharray="2 3" strokeWidth="4" d="M-28 39h56M-8 20H9"/>
      <path fill="#ffdc7d" d="M-2-2h4v4h-4zM-3 40h6v6h-6z"/>
    </g>
    case 'toronto': return <g transform="translate(158 6)">
      <path fill="#e3deca" d="M-6 71l5-54V0h2v17l5 54z"/>
      <path fill="#7e879a" d="M0 32l5 39H0z"/>
      <path fill="#c83844" d="M-10 24h20v5h-20zM-1 1h2v10h-2z"/>
      <path fill="#263450" d="M-9 27H9l-4 5H-5z"/>
    </g>
    case 'tokyo': return <g transform="translate(160 9)">
      <path stroke="#c03930" strokeWidth="3" fill="none" d="M-21 68Q0 44 0 0Q0 44 21 68M-12 53h24M-7 41H7L-9 53M-6 41l15 12M-5 34H5"/>
      <path fill="#fff8d9" d="M-2 8h4v6h-4zM-3 22h6v5h-6zM-9 37H9v6H-9z"/>
      <path fill="#ac3626" d="M-6 25H6v3H-6zM-10 40h20v3h-20z"/>
    </g>
    case 'sydney': return <g transform="translate(158 73)">
      <path fill="#fff2cd" d="M-30 0Q-29-16-43-27Q-16-26-8 0Q-9-20-24-40Q2-38 8-3Q12-28 34-28L24-6Q31-16 46-14L35 0z"/>
      <path fill="#96b3c6" d="M-31 0l-11-26 24 26zM-10 0l-13-38L0-2zM9-1q8-19 24-26L20 0zM23 0q6-9 22-14L34 0z"/>
      <path fill="#744951" d="M-42 0h84v5h-84z"/>
    </g>
    case 'strip': return <g transform="translate(154 44)">
      <circle r="23" fill="none" stroke="#ff8abe" strokeWidth="2" />
      {[0,30,60,90,120,150].map(angle =>
        <path key={angle} stroke="#facccc" transform={`rotate(${angle})`} d="M0-22v44"/>)}
      <path fill="none" stroke="#fef2de" strokeWidth="2" d="M-9 34L0 0l9 34"/>
      <path fill="#163259" d="M21 34L39 1l18 33z"/>
      <path fill="#e5b576" d="M21 34L39 1l-4 33z"/>
    </g>
    default: return null
  }
}

export function RegionalScene({ area, day, skyline, water }: {
  area: Landscape; day: boolean; skyline: React.ReactNode; water: React.ReactNode
}): React.JSX.Element {
  if (area === 'prairie') return <Fields day={day} />
  const waterfront = !['strip', 'metro', 'tokyo', 'woodland'].includes(area)
  return <>
    {area === 'metro' ? <g transform="translate(0 8) scale(1 .9)">{skyline}</g>
      : <g transform="translate(0 39) scale(1 .5)">{skyline}</g>}
    {waterfront ? water : <path fill="#102941" d="M0 77H210V100H0z"/>}
    <Landmark area={area} />
    {area === 'river' && <Bridge day={day} />}
    {area === 'harbor' && <Lighthouse />}
    {area === 'lakeshore' && <Sailboats />}
    {area === 'woodland' && <path fill="#144758" d="M0 85V64h113v-6h7v-4h8v4h12v10h25v-6h8v-8h10v4h6v-9h9v4h12v33z" />}
  </>
}
