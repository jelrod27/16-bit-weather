import type { ReactElement } from 'react'

type Scene = 'coast' | 'city' | 'storm' | 'clouds' | 'winter' | 'space' | 'night' | 'flight' | 'road' | 'hills'

interface SectionTitleProps {
  children: ReactElement
  scene: Scene
}

// Static subject illustrations, distinct from the live day/night and condition
// layers on a forecast. Keep the focal point in the right-hand 60 pixels.
function SectionSky({ scene }: { scene: Scene }): ReactElement {
  const night = scene === 'night' || scene === 'space'
  const storm = scene === 'storm'
  const snow = scene === 'winter'
  const city = scene === 'city'
  return (
    <svg className="section-sky" viewBox="0 0 188 60" preserveAspectRatio="xMaxYMid slice" shapeRendering="crispEdges" aria-hidden="true">
      {night ? <>
        <path fill="#b4d8ff" d="M62 11h2v2h-2zM88 32h2v2h-2zM95 9h1v1h-1zM106 16h2v2h-2zM123 9h1v1h-1zM133 22h2v2h-2zM146 6h1v1h-1zM166 25h2v2h-2zM182 14h1v1h-1z"/>
        <path fill="#fff7c7" d="M117 22h2v3h3v2h-3v3h-2v-3h-3v-2h3zM172 6h2v3h3v2h-3v3h-2v-3h-3V9h3z"/>
        {scene === 'night' ?
          <path fill="#fff3cc" d="M150 10h6v2h-4v3h-3v8h3v3h4v2h7v-2h3v3h-3v2h-4v2h-11v-2h-4v-4h-2V16h2v-3h6z"/> :
          <g transform="rotate(-18 147 24)">
            <path fill="#ffd580" d="M141 9h13v3h5v5h3v14h-3v4h-5v3h-13v-3h-5v-4h-3V17h3v-5h5z"/>
            <path fill="#f89778" d="M133 18h29v4h-29zM134 28h27v3h-27zM140 34h16v3h-16z"/>
            <path fill="none" stroke="#ffdca2" strokeWidth="2" d="M134 20h-8v2h-5v4h7v2h37v-2h8v-4h-5v-2h-7"/>
          </g>}
      </> : <>
        {!storm && <path fill={snow ? '#f0fdff' : '#ffda78'} d="M147 9h10v2h4v4h2v9h-2v4h-4v2h-10v-2h-4v-4h-2v-9h2v-4h4z"/>}
        <path fill={storm ? '#848dcc' : '#cceeff'} d="M62 29h15v-5h9v-7h11v-4h13v4h7v5h7v5h15v4H62zM154 32h8v-4h9v-5h6v-4h11v15h-34z"/>
        <path fill={storm ? '#525f9b' : '#f9fcff'} d="M82 24h5v-6h10v-4h12v3h-7v4h-9v3zM165 28h7v-4h6v-4h10v3h-6v3h-6v2z"/>
        {scene === 'clouds' && <>
          <path fill="#c5e7fe" d="M114 38v-6h7v-4h6v-8h7v-4h11v4h6v6h8v5h7v7z"/>
          <path fill="#fff" d="M121 32v-4h6v-8h7v-4h11v4h6v3h-12v4h-7v5z"/>
        </>}
        {storm && <>
          <path fill="#acbfea" d="M121 20h9v-5h8V9h16v3h7v5h7v5h-47z"/>
          <path fill="#ffcf56" d="M143 17h13l-9 11h7l-20 19 6-14h-7z"/>
        </>}
      </>}
      <path fill={night ? '#303566' : '#56749e'} d="M0 52l73-16 12 5 21-8 12 4 9-3 17 7 20-9 9 5 15-7v30H0z"/>
      {scene === 'coast' ? <>
        <path fill="#2984aa" d="M0 42h188v18H0z"/>
        <path fill="#a9eafd" d="M101 46h18v1h-18zM135 44h13v1h-13zM151 49h9v1h-9zM123 51h14v1h-14z"/>
        <path fill="#103051" d="M115 60l50-9 23-6v15zM169 52l-5-26h2l7 26zM164 26l-7-4-10 2 6-5 8 1-4-8 6 3 2 8 6-8 9-1-10 8 8-1 6 5-9-2-7 3 6 7-9-4-6 6 2-8-10 3 5-5z"/>
      </> : <>
        <path fill="#132d52" d="M0 60V45l73-6 35 9 14-6 20 7 23-8 23 5v14z"/>
        {city ? <>
          <path fill="#142748" d="M96 55V37h12v4h6V30h10v10h8v-9h5v-9h2v9h5v18h10V34h9v8h6V28h11v13h8v19H96z"/>
          <path fill="#ffcc72" d="M116 34h2v2h-2zM120 39h2v2h-2zM134 34h8v2h-8zM140 39h2v2h-2zM134 43h2v2h-2zM156 37h5v2h-5zM172 31h6v2h-6zM175 39h2v2h-2z"/>
        </> : <path fill="#0c203e" d="M0 60V51l81-7 32 9 29-3 19 3 27-7v14zM171 53v-7h-5l5-8h-3l6-11 6 11h-3l5 8h-6v7zM109 54V44h-4l6-11 6 11h-4v10z"/>}
      </>}
      {scene === 'flight' && <path fill="white" d="M113 25l14-4-9-7 4-1 16 5 12-3 5 2-3 2-14 4-9 10h-4l4-9-15 3-7-6 3-1z"/>}
      {scene === 'road' && <path fill="#94b7d9" d="M114 60l28-13-15-4 23-4-11 4 14 4-17 13z"/>}
      {snow && <>
        <path fill="#dbedff" d="M112 49l22-25 21 22-12-7-4 3-6-8-7 7v-4zM150 44l14-12 8 6-8-2z"/>
        <path fill="white" d="M102 9h2v2h-2zM123 21h2v2h-2zM134 9h2v2h-2zM160 34h2v2h-2zM174 12h2v2h-2zM144 52h2v2h-2z"/>
      </>}
    </svg>
  )
}

export function SectionTitle({ scene, children }: SectionTitleProps): ReactElement {
  return (
    <div className="section-title" data-scene={scene}>
      <SectionSky scene={scene} />
      {children}
    </div>
  )
}
