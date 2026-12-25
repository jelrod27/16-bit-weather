export type IconType = 'clear' | 'partly-cloudy' | 'cloudy' | 'rain' | 'drizzle' | 'thunderstorm' | 'snow' | 'fog'

/** A shared pixel grid keeps the edges sharp from the week strip to the current reading. */
export function ForecastGlyph({ kind, night }: { kind: IconType; night: boolean }): React.JSX.Element {
  const clear = kind === 'clear'
  const body = clear || kind === 'partly-cloudy'
  const wet = kind === 'rain' || kind === 'drizzle'

  return (
    <>
      {body && <g transform={clear ? 'translate(4 1)' : 'translate(12 -1) scale(.75)'}>
        {night ? <>
          <path fill="#688acb" d="M12 3h7v3h-4v10h4v3h10v5h-4v4H9v-3H5v-5H3v-9h3V7h6z"/>
          <path fill="#f6f7ff" d="M12 6h2v12h4v3h8v2h-4v2H10v-3H7V11h3V8h2z"/>
          <path fill="#7396ce" d="M24 2h2v3h3v2h-3v3h-2V7h-3V5h3zM30 13h2v2h-2z"/>
        </> : <>
          <path fill="#e08a1c" d="M15 0h2v4h-2zM15 28h2v4h-2zM0 15h4v2H0zM28 15h4v2h-4zM4 4h3v3H4zM25 4h3v3h-3zM4 25h3v3H4zM25 25h3v3h-3zM11 6h10v3h3v3h2v9h-3v3h-3v2h-9v-2H8v-3H6V11h3V9h2z"/>
          <path fill="#ffcc54" d="M12 8h8v3h3v10h-3v2H11v-3H9v-8h3z"/>
          <path fill="#fff2ae" d="M13 10h5v2h-4v3h-3v-3h2z"/>
        </>}
      </g>}
      {!clear && <g transform={kind === 'partly-cloudy' || kind === 'cloudy' ? 'translate(0 4)' : undefined}>
        <path fill="#1d4276" d="M3 14h4v-4h6V7h3V4h10v3h4v5h5v3h3v8H3z"/>
        <path fill={wet || kind === 'thunderstorm' ? '#6c94cf' : '#9cc6f1'} d="M5 16h4v-4h6V9h3V6h6v3h4v5h5v3h3v4H5z"/>
        <path fill="#d2e8ff" d="M5 16h4v-4h6V9h3V6h6v3h2v6h-5v3h-8v2H5z"/>
        <path fill="#fff" d="M5 16h4v-4h6V9h3V6h6v3h-4v3h-3v3h-6v3H5z"/>
        <path fill="#426da9" d="M25 18h5v-2h3v2h3v3H22v-1h3z" />
      </g>}
      {wet && <path fill="#2574d8" d={kind === 'drizzle' ? 'M11 26h2v3h-2zM19 29h2v3h-2zM27 26h2v3h-2z' : 'M10 25h4v4h-2v3H8v-4h2zM19 27h4v4h-2v3h-4v-4h2zM28 25h4v4h-2v3h-4v-4h2z'}/>}
      {kind === 'thunderstorm' && <path fill="#ffcb41" stroke="#945600" d="M19 16h9v3h-3v3h-3v1h5v3h-4v3h-4v3h-5v-3h2v-3h-5v-3h3v-3h3v-2h2z"/>}
      {kind === 'snow' && [9,19,29].map(x => <path key={x} fill="#5094d9" transform={`translate(${x} 26)`} d="M0 0h2v2h2v2H2v2H0V4h-2V2h2z"/>)}
      {kind === 'fog' && <path fill="#7593b1" d="M1 25h31v2H1zM8 30h31v2H8z"/>}
    </>
  )
}
