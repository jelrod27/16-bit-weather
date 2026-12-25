import { RegionalScene } from './regional-scenes'
import type { Landscape } from '@/lib/weather/forecast-landscape'

// Shared 210 × 100 scene grid. Keep the identifying detail in the right-hand
// third of the skyline where it stays clear of the temperature on phones.
function Liberty() {
  return <g transform="translate(159 18)">
    <path fill="#112448" d="M-9 72v-5h7v-4h4V51h23v12h3v4h7v5z" />
    <path fill="#96796d" d="M2 53h23v2H2zM5 56h12v6H5zM0 63h22v2H0z" />
    <path fill="#ffca78" d="M6 57h2v3H6zM11 57h2v3h-2zM16 57h2v3h-2z" />
    <path fill="#14445b" d="M-1 10h5v6h2v6h3v4h3v-4h-2v-4h9v7h-2v2h3v2h3v7h-3v6h2v5h2v6H3v-7h2v-7h2v-9H4v-6H2v-6h-3z" />
    <path fill="#53aba5" d="M0 10h3v7h2v5h2v4h3v2h4v-4h-3v-5h7v5h-2v4h3v4h-3v4h-3v5h-3v6H8v4H4v-5h2v-7h2v-8H5v-6H3v-6H1z" />
    <path fill="#b6f2cf" d="M0 11h1v7H0zM4 22h1v4H4zM7 27h2v3H7zM11 19h6v2h-4v2h-2zM13 29h2v2h-2v2h-2v3H9v-4h2v-2h2zM8 41h1v4H8z" />
    <path fill="#164955" d="M12 21h1v1h-1zM15 21h1v1h-1zM13 24h3v1h-3zM9 31h3v1H9z" />
    <path fill="#328489" d="M10 51v-3h2v-7h2v-3h2v13zM17 41h2v5h2v5h-3zM18 29h2v5h-2z" />
    <path fill="#8adac0" d="M10 20v-2l-6-2h6l-3-5 5 4 2-7 1 7 5-5-2 6 7-1-6 3v2zM19 33l5-3 2 7-6 3z" />
    <path fill="#ffb83f" d="M-2 9V5h2V1h2v2h2v2h1v4z" />
    <path fill="#fff2ad" d="M0 8V5h2v3z" />
    <path fill="#85cead" d="M-3 9h9v2h-9z" />
  </g>
}

// A view north across the LA basin. Keep the sign on the ridge at phone
// widths. Pixel paths keep the lettering legible without a font dependency.
function HollywoodHills({ day }: { day: boolean }) {
  return <>
    <path fill={day ? '#8985ac' : '#343d76'} d="M0 80V49h66l24-17 15 4 8-6 15 4 14-8 14 5 22-4 32 12v41z" />
    <path fill={day ? '#b08552' : '#594a74'} d="M0 80V61h82l31-21 13-2 8-4 16-3 8-4 8 2 12 6 19 5 13 7v38z"/>
    <path fill={day ? '#556341' : '#2c3657'} d="M0 81V68h94l24-18 12-5 24-3 10-4 10 2 19 8 17 11v23z"/>
    <path fill={day ? '#818549' : '#404570'} d="M107 65l30-17 18-4-14 7-6 5 12-4-14 10zM156 55l9-10 17 2-10 1zM180 49l19 5 11 6v8z"/>
    <path stroke="#42455c" fill="none" d="M154 30l2-17 2 17m-4-2 4-4-3-4h2m3 10V18m3 13v-9"/>
    <path fill="#ff663a" d="M155 12h2v2h-2zM159 17h2v1h-2z"/>
    <g transform="translate(116 39) rotate(-3) scale(1.28 1.55)" fill="none" stroke={day ? '#fffceb' : '#c7d3f0'} strokeWidth="1.3">
      <path d="M0 0v7m4-7v7M0 3h4M6.5 1h4v6h-4zM13 0v6h4M19 0v6h4M24-1l2 3 2-3m-2 3v4M30-1l1 6 2-3 2 3 1-6M38 0h4v6h-4zM44 1h4v6h-4zM50 8V2h3l1 1v4l-1 1z"/>
    </g>
    <path fill={day ? '#314d55' : '#152441'} d="M0 100V77h58l44-18 16 5 16-9 8 5 12-4 17 7 7-5 32 14v28z"/>
    <path fill={day ? '#ffe2b4' : '#ffc886'} d="M129 59h6v2h-6zM145 62h4v2h-4zM159 59h3v2h-3zM162 65h6v2h-6zM172 58h5v2h-5zM121 67h6v2h-6zM183 69h9v2h-9z"/>
    <path fill="#11284a" d="M0 100V76h93v-9h13v4h7v6h13v-6h9v4h6v-4h17v7h13v-5h15v-5h15v-4h9v36z"/>
    {[[201,52,.73],[177,65,.44],[104,50,.7]].map(([x,y,s]) =>
      <path key={x} transform={`translate(${x} ${y}) scale(${s})`} fill="#0c203b"
        d="M0 0l4 55H0zM0 1l-9-5-9 2 6-5 8 1 4 4-3-8-5-5 6 2 5 10 5-6 9-1-7 4-5 5 8-1 6 5-8-2-7 2 6 4 2 7-6-7-5-3-5 7-1-6-8 5 4-7z" />)}
  </>
}

function GoldenGate() {
  return <>
    <path fill="#375580" d="M40 77V55h40v-4h14v4h9v4h14v5h7v5h19v3h17v-6h13v-5h10v-4h15v-6h12v26z" />
    <path fill="none" stroke="#a33335" strokeWidth="1.5" d="M47 55Q88 54 108 31Q137 79 169 19Q186 49 210 52" />
    <path stroke="#bd4e41" d="M83 48v13m8-16v16m8-22v22m16-20v20m7-14v14m7-11v11m7-11v11m7-13v13m7-17v17m7-24v24m6-34v34m14-30v30m7-22v22m7-17v17m7-13v13" />
    <path fill="#76283c" d="M40 60h170v5H40z" />
    <path fill="#ff9c62" d="M40 60h170v1H40z" />
    {[108,169].map((x,i) => <g key={x} transform={`translate(${x} ${i ? 17 : 30}) scale(${i ? 1 : .76})`}>
      <path fill="#8b2b35" d="M-9 65V0h6v62h6V0h6v65H-9z" />
      <path fill="#e95738" d="M-9 65V0h4v65zM3 0h4v65H3zM-7 5h11v4H-7zM-7 18h11v4H-7zM-7 31h11v4H-7zM-7 48h11v4H-7z" />
      <path fill="#ffb260" d="M-9 0h1v64h-1zM3 0h1v64H3zM-8 5h14v1H-8zM-8 18h14v1H-8zM-8 31h14v1H-8z" />
      <path fill="#182b50" d="M-12 63h24v4h-24z" />
    </g>)}
  </>
}

function Mountains({ day }: { day: boolean }) {
  return <>
    <path fill={day ? '#698abb' : '#465582'} d="M43 77L95 30l16 16 12-8 13 12 32-31 13 13 7-4 23 22v28z" />
    <path fill={day ? '#c9deef' : '#8399c0'} d="M123 63l45-44-5 18-11 6-4 9zM174 46l14-18-4 13zM75 51l20-21-7 19z" />
    <path fill={day ? '#f5fcff' : '#c5dbff'} d="M145 41l23-22 13 13-8-2 2 6-7-6-8 10 1-6zM84 41l11-11 9 10-8-4-6 7 1-5zM177 40l11-12 10 10-9-4-3 6-2-3z" />
    <path fill="#305683" d="M55 74l57-24 12 4 8-3 21 12 19-10 7 2 31-13v38H55z" />
  </>
}

function Pines() {
  return <g fill="#0b243b">
    {[[103,73,.7],[112,64,.8],[119,69,.6],[137,76,.4],[178,73,.5],[186,61,.8],[198,49,1.3],[207,58,1]].map(([x,y,scale]) =>
      <path key={x} transform={`translate(${x} ${y}) scale(${scale})`} d="M0 0l6 11H3l5 8H4l6 9H2v8h-4v-8h-8l6-9h-4l5-8h-3z" />)}
  </g>
}

function Hills({ day, turbines }: { day: boolean; turbines: boolean }) {
  return <>
    <path fill={day ? '#7496a2' : '#426191'} d="M0 75V50h94l17-6 15 6 26 7 18-4 26-10 14 3v38z" />
    <path fill={day ? turbines ? '#dda75e' : '#509184' : '#294575'} d="M0 99V71l91-16 26 4 20 8 26-9 21-4 26 1v46z" />
    <path fill={day ? turbines ? '#93714d' : '#276764' : '#1a3654'} d="M0 95l69-30 37-2 42 11 47-7 15 1v33H0z" />
    {turbines && [[137,40,.7],[169,29,1],[195,39,.6]].map(([x,y,s]) =>
      <g key={x} transform={`translate(${x} ${y}) scale(${s})`} fill="#e5eff9">
        <path d="M0 0h1l1 31h-3z" />
        {[0,120,240].map(a => <path key={a} transform={`rotate(${a + x})`} d="M-1 1v-9l2-10V1z" />)}
      </g>)}
    <path fill="#102e44" d="M0 82l91-7 34 9 45-6 40 5v17H0z" />
    <path fill={day ? '#93cbd8' : '#57719e'} d="M150 67h11l8 3-12 3 20 1-32 11 10 5h-12l-6-7 30-8-19-1 17-4z" />
    <Pines />
  </>
}

function Desert({ day, cactus }: { day: boolean; cactus: boolean }) {
  return <>
    <path fill={day ? '#d97854' : '#764f75'} d="M0 100V58h92l16-10 3-15h15l2 14 9 7 25 5 13-6 6-13h14l4 12 11 3v45z"/>
    <path fill={day ? '#a04736' : '#493455'} d="M60 100V74l47-18 16-2 16 8 32 4 25-13h14v47zM120 36h6l3 14-9-2zM182 42h4v12h-5z"/>
    <path fill={day ? '#f8b767' : '#876383'} d="M68 72l56-5 77 6-55 3 16 10-75-3z"/>
    <path fill="#16344a" d="M0 100V85l126-4 40 4 44-11v26z" />
    {cactus && <>
    <path fill="#16344a" d="M151 84V58h-6v-3h-3V40h5v12h4V29h2v-2h4v2h1v17h5V36h5v12h-2v3h-8v33zM193 82V67h-4v-9h3v6h2V50h4v26z"/>
    <path fill="#4a9588" d="M151 30h2v50h-2zM143 41h1v13h-1zM159 46h5v1h-5z"/>
    </>}
  </>
}

function PalmCoast() {
  return <>
    <path fill="#537395" d="M38 77V50h59l22 6 26 16 21 4z" />
    <path fill="#173052" d="M44 97l114-1 52-21v25H44z" />
    {[[169,36,1],[195,52,.55],[125,58,.48]].map(([x,y,s]) =>
      <g key={x} transform={`translate(${x} ${y}) scale(${s})`} fill="#132948">
        <path d="M0 0h3l13 53H8zM0 1l-12-4-10 6-6 9 14-8 6 1-9 6-5 12 13-12L1 6l-3 9 4 7 3-13 8 4 8 6-6-12-8-5 13 1 8 4-6-9-10-2-6 1 4-5 12-4-14-1-7 6-8-7-12 1 12 5z"/>
      </g>)}
  </>
}

function Tower({ city }: { city: Landscape }) {
  switch (city) {
    case 'london': return <g transform="translate(155 8)">
      <path fill="#512f40" d="M0 69V23h2V13h2v-3h3V0h2v10h3v3h2v10h2v46zM-41 69V51h5v-6h3v5h6V39h5v10h9v-5h4v6H0v19z" />
      <path fill="#d6924e" d="M2 68V26h12v42zM0 23h16v2H0zM3 18h10v3H3zM-38 54h36v10h-36z" />
      <path fill="#734854" d="M4 42h2v22H4zM8 42h1v22H8zM11 42h2v22h-2zM-35 54h3v10h-3zM-27 54h3v10h-3zM-19 54h3v10h-3zM-11 54h3v10h-3z" />
      <circle cx="8" cy="33" r="6" fill="#fff2bd" stroke="#48273b" />
      <path d="M8 29v4h3" fill="none" stroke="#3b2534" />
    </g>
    case 'paris': return <g transform="translate(161 12)" fill="#222744">
      <path fillRule="evenodd" d="M-26 65L-11 43-3 15-1 0h2l2 15 8 28 15 22h-9Q0 40-17 65zM-5 39L0 22l5 17z" />
      <path d="M-17 46h34v4h-34zM-11 35h22v3h-22zM-4 12h8v4h-8z"/>
      <path stroke="#ffd17b" strokeDasharray="1 2" fill="none" d="M-22 64L-9 42 0 6l9 36 13 22M-16 48h32M-10 36h20"/>
    </g>
    case 'seattle': return <g transform="translate(161 9)">
      <path fill="#cfe2ee" d="M-2 27h4l6 41H5L0 39l-5 29h-3zM-2 0h2v16h-2zM-14 20h28l-8 9H-6z"/>
      <path fill="#ef854d" d="M-16 21v-2l9-4H7l9 4v2z"/>
      <path fill="#172947" d="M-12 21h24l-3 5H-9zM0 26l1 42h-2z"/>
      <path fill="#ffdc99" d="M-9 22H8v1H-9z"/>
    </g>
    case 'chicago': return <g transform="translate(152 10)">
      <path fill="#121e39" d="M0 67V28h5v-9h3V2h1v17h6V2h1v17h3v20h5v28z" />
      <path stroke="#9bbad8" strokeDasharray="1 2" d="M3 30v31m5-39v39m5-39v39m3-39v39"/>
      <path fill="#ff7955" d="M8 1h1v2H8zM15 1h1v2h-1z"/>
    </g>
    default: return null
  }
}

export function LandscapeLayers({ area, day, skyline, water }: {
  area: Landscape; day: boolean; skyline: React.ReactNode; water: React.ReactNode
}): React.JSX.Element {
  switch (area) {
    case 'horizon':
    case 'east-bay': return <Hills day={day} turbines={area === 'east-bay'} />
    case 'desert':
    case 'sonoran': return <Desert day={day} cactus={area === 'sonoran'} />
    case 'los-angeles': return <HollywoodHills day={day} />
    case 'golden-gate': return <>{water}<GoldenGate /></>
    case 'palm-coast': return <>{water}<PalmCoast /></>
    case 'new-york': return <>
      <g transform="translate(-36 5) scale(1.12 .94)">{skyline}</g>
      {water}
      <g transform="translate(-16 -12) scale(1.12)"><Liberty /></g>
    </>
    case 'foothills':
    case 'london':
    case 'paris':
    case 'chicago':
    case 'seattle':
    case 'rockies': return <>
      {(area === 'foothills' || area === 'rockies' || area === 'seattle') && <Mountains day={day} />}
      {area !== 'foothills' && <g transform="translate(0 44) scale(1 .43)">{skyline}</g>}
      <Tower city={area} />
      {area === 'rockies' || area === 'foothills' ? <><path fill="#102941" d="M0 77H210V100H0z" /><Pines /></> : water}
    </>
    default: return <RegionalScene area={area} day={day} skyline={skyline} water={water} />
  }
}
