import { memo, useId } from 'react'
import { LandscapeLayers } from './landmarks'
import type { Landscape } from '@/lib/weather/forecast-landscape'
import type { IconType } from './forecast-icon'

// Integer coordinates on a 210 × 100 pixel canvas. Batch small marks into paths
// so the skyline, reflections and rainfall need only a handful of DOM nodes.
function pattern(count: number, mark: (i: number) => string): string {
  return Array.from({ length: count }, (_, i) => mark(i)).join('')
}

const towers = [
  [62, 55, 11], [74, 46, 7], [83, 62, 14], [98, 52, 8], [109, 43, 9],
  [121, 59, 9], [132, 48, 7], [141, 54, 10], [153, 33, 12], [167, 56, 9],
  [178, 44, 11], [192, 53, 10], [205, 37, 8],
]
const buildings = towers.map(([x, y, w]) => `M${x} ${y}h${w}V77H${x}Z`).join('')
const lights = towers.map(([x, y, w]) =>
  pattern(Math.floor((74 - y) / 3), row => pattern(Math.floor(w / 3), col =>
    (row * 17 + col * 13 + x + row * col) % 7 < 3
      ? `M${x + col * 3 + 1} ${y + row * 3 + 2}h2v1h-2z` : ''))
).join('')
const ripples = pattern(70, i => `M${56 + i * 73 % 155} ${79 + i * i * 7 % 19}h${2 + i % 8}v1h-${2 + i % 8}z`)
const drops = pattern(86, i => `M${55 + i * 71 % 158} ${(i * 31 + i * i) % 89}h1v2h-1v2h-1v-2h1z`)
const flecks = pattern(105, i => `M${45 + i * 53 % 167} ${(i * 29 + i * i) % 97}h1v1h-1z`)

function CloudBank({ x, y, light, shade }: { x: number; y: number; light: string; shade: string }) {
  return <g transform={`translate(${x} ${y})`}>
    <path fill={light} d="M0 19h7v-3h8v-5h5V8h11V4h7V0h16v3h6v4h4v6h10v-2h9v3h7v3h6v3h10v2H0z" />
    <path fill={shade} d="M6 22v-2h13v-4h5v-3h12v-2h5V7h12v4h5v6h16v-2h8v3h5v2h9v2z" />
  </g>
}

/** Decorative landscape. Text in the adjacent readout always supplies the actual conditions. */
export const ForecastScene = memo(function ForecastScene({ area, kind, night }: { area: Landscape; kind: IconType | null; night?: boolean }) {
  const sky = useId()
  const halo = useId()
  const wet = kind === 'rain' || kind === 'drizzle' || kind === 'thunderstorm'
  const clear = kind === 'clear' || kind === 'partly-cloudy'
  const daylight = night === false
  const colors = daylight
    ? clear ? ['#1266dd', '#50c5ff', '#ffdf91'] : ['#426eaf', '#8db4d7', '#f6d8c4']
    : clear ? ['#0a1749', '#34499e', '#ee93a9'] : ['#141e56', '#585fb5', '#ff9c83']
  if (daylight && area === 'sonoran') colors[2] = '#ffad67'
  const light = daylight ? '#fffce7' : '#808ad0'
  const shade = daylight ? '#c2dcf5' : '#505eab'

  return <svg aria-hidden="true" className="forecast-scene" data-landscape={area} viewBox="0 0 210 100" preserveAspectRatio="xMaxYMid meet" shapeRendering="crispEdges">
    <defs>
      <linearGradient id={sky} x2="0" y2="1">
        <stop stopColor={colors[0]} />
        <stop offset=".46" stopColor={colors[1]} />
        <stop offset=".96" stopColor={colors[2]} />
      </linearGradient>
      <radialGradient id={halo}>
        <stop stopColor="#fff9b3" stopOpacity=".74" />
        <stop offset="1" stopColor="#fff59d" stopOpacity="0" />
      </radialGradient>
    </defs>
    <path fill={colors[0]} d="M0 0v-200h210V0z" />
    <path fill="#0a1e40" d="M0 98h210v200H0z" />
    <path fill={`url(#${sky})`} d="M0 0h210v78H0z" />
    {clear && night && <path fill="#d1edff" d={flecks} />}
    {clear && night != null && <g className="sky-disc">
      <circle cx="11" cy="11" r="27" fill={`url(#${halo})`} />
      <path fill={night ? '#fffde2' : '#ffdf6a'} d="M6 0h10v2h3v3h2v11h-2v3h-3v2H6v-2H3v-3H1V5h2V2h3z" />
      {night ? <path fill="#283880" d="M11 0h7v2h3v3h2v9h-9v-2h-3V9H9V2h2z" /> :
        <path fill="#fff8bf" d="M7 2h8v2h2v2h2v9h-2v2h-2v2H7v-2H5v-2H3V6h2V4h2z" />}
    </g>}
    {clear && daylight && <g opacity=".8">
      <path fill="#bdeaff" d="M55 34h12v-3h6v-4h6v-3h12v2h7v4h6v3h14v2H55zM171 36h12v-4h7v-3h8v-3h12v13h-39z"/>
      <path fill="#fffde7" d="M60 34h9v-2h6v-4h5v-3h10v2h7v3H86v2h-4v2zM177 35h9v-3h7v-3h7v-2h10v2h-9v3h-5v2h-8v1z"/>
    </g>}
    {kind && kind !== 'clear' && <>
      <CloudBank x={clear ? 48 : 71} y={clear ? 20 : 7} light={light} shade={shade} />
      <CloudBank x={148} y={clear ? 13 : -4} light={light} shade={shade} />
    </>}
    <path fill={light} opacity=".7" d="M75 35h29v1H75zM100 32h22v2h-22zM115 39h22v2h-22zM166 27h21v2h-21zM180 24h37v2h-37zM184 36h18v1h-18z" />
    {kind === 'thunderstorm' && <path fill="#fff9ac" d="M129 19h8l-10 12h6l-18 20 8-16h-6z" />}
    <LandscapeLayers area={area} day={daylight}
      skyline={<>
        <path fill="#6976ad" d="M60 77V57h20v-5h9V41h6v5h5v13h9V49h8v-9h8v12h5v-7h5v10h10V38h5v7h7v7h7V40h8v9h8v-7h4v-5h8v9h9v-7h5v35z" />
        <path fill="#354579" d="M77 76V60h14V50h8v8h20v-8h3v-4h5v3h2v13h17V45h10v15h9V48h6v13h12V48h10v11h6V44h9v32z" />
        <g fill="#192f60">
          <path d={buildings} />
          {area === 'new-york' && <path d="M155 34v-5h2v-4h1V14h2v11h1v4h2v5z" />}
          <path d="M180 45v-4h4v-6h1v6h2v4zM111 43v-4h3v-4h1v8z" />
        </g>
        <path fill={daylight ? '#80cdf4' : '#ffcf89'} d={lights} />
        {area === 'new-york' && <path fill="#ffe3a0" d="M155 32h8v1h-8zM157 29h4v1h-4zM154 36h1v14h-1zM162 36h1v14h-1z" />}
        {area === 'new-york' && <path fill="#ff746f" d="M158 13h2v2h-2zM184 34h1v1h-1z" />}
        <path fill="#0d2043" d="M52 77v-9h66v-3h15v-4h7v6h7v-3h8v-9h11v5h4v-2h6v7h11v-5h11v3h12v15z" />
        <path fill="#89bffd" d="M137 63h2v1h-2zM156 57h9v1h-9zM156 60h5v1h-5zM171 60h2v2h-2zM191 63h4v1h-4z" />
      </>}
      water={<>
        <path fill={daylight ? '#2578ab' : '#254780'} d="M0 77h210v23H0z" />
        <path fill={daylight ? '#9be7fc' : '#687fd2'} d={ripples} />
        <path fill={daylight ? '#e0faff' : '#98b7ff'} d="M90 89h27v1H90zM121 84h11v1h-11zM139 92h10v1h-10zM164 88h20v1h-20zM169 90h6v1h-6zM126 95h7v1h-7z"/>
        <path fill="#ffbc7d" d="M154 77h11v1h-11zM156 80h7v1h-7zM154 83h5v1h-5zM158 86h6v1h-6zM157 90h3v1h-3zM183 79h5v1h-5zM181 82h4v1h-4zM135 80h4v1h-4z" />
      </>}
    />
    {kind === 'fog' && <path fill="#dee5ff" opacity=".6" d="M50 40h160v5H50zM75 50h110v3H75zM107 55h103v8H107zM50 71h160v3H50z" />}
    <path fill="#091b37" d="M164 100v-3h9v-3h5v-3h5v2h5v-5h4v-3h4v2h4v-6h4v-4h6v23z" />
    {wet && <path fill="#aee9ff" opacity=".75" d={drops} />}
    {kind === 'rain' && <path fill="#ccedff" opacity=".6" transform="translate(12 6)" d={drops} />}
    {kind === 'snow' && <path fill="white" d={flecks} />}
  </svg>
})
