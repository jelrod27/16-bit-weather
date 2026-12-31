/** Hand-drawn on a low-resolution grid. The landscape fades behind the heading. */
export default function FlightBanner({ children }: { children: React.ReactNode }) {
  return (
    <header className="relative isolate mb-4 flex min-h-28 items-center overflow-hidden rounded-lg bg-[#0c203e] px-4 text-white sm:min-h-36 sm:px-7">
      <svg aria-hidden="true" viewBox="0 0 360 80" className="absolute inset-y-0 right-0 -z-10 h-full w-[96%] sm:w-[76%]" preserveAspectRatio="none" shapeRendering="crispEdges">
        <defs>
          <linearGradient id="evening" x2="0" y2="1">
            <stop stopColor="#123477" /><stop offset=".42" stopColor="#438ad5" />
            <stop offset=".7" stopColor="#ff996d" /><stop offset=".84" stopColor="#ffcf84" />
          </linearGradient>
          <linearGradient id="twilight">
            <stop stopColor="#0c203e" /><stop offset=".55" stopColor="#0c203e" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path fill="url(#evening)" d="M0 0h360v80H0z" />
        <path fill="#ffe39a" d="M288 28h14v2h4v3h3v4h2v12h-2v4h-3v3h-4v2h-14v-2h-4v-3h-3v-4h-2V37h2v-4h3v-3h4z" />
        <path fill="#fff9ce" d="M289 30h12v2h4v3h2v4h2v7h-28v-7h2v-4h2v-3h4zm-7 18h26v3h-26zm3 5h20v2h-20z" />
        <path fill="#ffcb9e" d="M122 42h27v-3h14v-3h16v2h9v4h22v2h-88zm176 3h14v-3h7v-4h8v-4h16v3h6v3h11v7h-62zM186 50h86v1h-86z" />
        <path fill="#ffdcca" d="M319 39v-2h7v-4h16v2h-12v4zm-11 4h12v-2h-8v1h-4zm-150-5h6v-3h14v2h-11v2h-9z" />
        <path fill="#4666a7" d="M0 60l88-18 31 10 21-4 35 14 37-8 12 5 22-8 29 12 11-5 9 3 28-12 10 4 27-8v36H0z" />
        <path fill="#ffc39e" d="m209 55 3-1 12 5 22-8 16 7-15-4-3 2-2-1-17 6zm91 4 23-10 8 4-10-1z" />
        <path fill="#263e77" d="M0 63l78-21 86 22 33-6 21 7 33-7 32 9 23-7 17 3 37-12v29H0z" />
        <path fill="#0c203e" d="M0 66h132v-4h10v-4h5v4h12v6h13v-6h17v9h43v-4h6v-4h10v5h24v4h22v-5h17v-2h13v-6h8v6h10v-5h18v20H0z" />
        {/* Tower with an illuminated glass cab and runway lights. */}
        <path fill="#081937" d="M318 76V55h-3v-4h-1v-5h-2v-2h5v-2h4V31h1v11h3v2h5v2h-2v5h-1v4h-3v21z" />
        <path fill="#ff8966" d="M321 30h1v2h-1zm-7 14h14v1h-14zm10 11h1v10h-1z" />
        <path fill="#ffde89" d="M315 47h3v3h-2zm4 0h3v3h-3zm4 0h4l-1 3h-3zM179 65h5v1h-5zm61 1h5v1h-5zm88-4h2v1h-2z" />
        {Array.from({ length: 22 }, (_, i) => <rect key={i} x={145 + i * 10} y="74" width="3" height="1" fill={i % 4 ? '#91d3ff' : '#ffc25d'} />)}
        <path fill="url(#twilight)" d="M0 0h360v80H0z" />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 180 58" className="absolute right-[6%] top-0 sm:top-[4%] -z-10 h-[77%] w-[56%] sm:right-[14%] sm:w-[42%]" shapeRendering="crispEdges">
        <g transform="rotate(-10 88 32)">
          <path fill="#d4edff" opacity=".6" d="M0 34h89v1H0zm20 4h81v1H20zM9 30h31v1H9z" />
          {/* Far wing and swept fin, with a small sunrise on the tail. */}
          <path fill="#102e5c" d="M83 26L65 11l-1-4h4l3 4 35 15zM43 28L36 4h11l21 22z" />
          <path fill="#739cd5" d="M87 25L67 10l4 2 30 13z" />
          <path fill="#c7e8ff" d="M68 11l3 1 30 12h-5z" />
          <path fill="#2268c4" d="M38 5h8l19 20H44z" />
          <path fill="#56c8ff" d="M39 6h6l6 6H41zm5 14h16l4 4H45z" />
          <path fill="#ffcc58" d="M43 17h2v-3h2v-2h4v2h2v3h3v1H43z" />
          <path fill="#fff" d="M43 18h14v1H43z" />
          {/* A light upper fuselage and stepped bands of reflected sky underneath. */}
          <path fill="#0b254b" d="M34 26l27-4h77l7 1 5 2 6 5 6 2v4l-5 2-12 2H80l-27-4-19-7z" />
          <path fill="#f6fcff" d="M35 26l26-4h77l7 1 5 2 6 5 5 2v3l-7 2H76l-24-4-17-5z" />
          <path fill="#cde6fc" d="M40 29l30 2h74l17 1v3l-8 2H76l-23-4z" />
          <path fill="#7eaad7" d="M51 32l25 2h83l-5 3-15 1H80z" />
          <path fill="#1959aa" d="M39 28l24 2 18 4 28 2h42l-10 2H80l-27-5z" />
          <path fill="#60ceff" d="M40 28l23 2 23 4h53l-26 1H85l-22-4z" />
          <path fill="#ffdf86" d="M65 22h74l6 1H65z" />
          <path fill="#12315c" d="M144 25h5l5 4h-7zm-6 0h4l2 4h-5zm-4 1h2l1 3h-3z" />
          <path fill="#65caff" d="M146 26h3l2 2h-3zm-7 0h2l1 1h-3z" />
          {Array.from({ length: 20 }, (_, i) => (
            <rect key={i} x={66 + i * 3 + Math.floor(i / 10) * 4} y="26" width="1.6" height="2.4" fill="#21436e" />
          ))}
          <path fill="none" stroke="#739cc4" strokeWidth=".75" d="M60 25h3v5h-3zm36 0h2v5h-2zm33 0h3v6h-3z" />
          {/* Near wing, winglet and the intake of the foreground engine. */}
          <path fill="#183767" d="M29 19h7l22 10h-9zm56 12h28L71 52h-9l-4-7h3l4 3z" />
          <path fill="#99c2e6" d="M31 20h5l17 8h-4zm53 11h25L70 50h-7z" />
          <path fill="#f7fcff" d="M84 31h16L65 50h-3z" />
          <path fill="#4b76b3" d="M103 32h5L70 50h-3z" />
          <path fill="#2461a7" d="M58 44h3l5 6h-4z" />
          <path fill="#ff7056" d="M58 44h3v2h-3zM36 4h3v1h-3z" />
          <path fill="#0b254b" d="M104 36h17l3 2v7l-3 3h-13l-7-3h-4v-5h4z" />
          <path fill="#377fc9" d="M104 37h15v9h-11l-6-2v-5z" />
          <path fill="#82d9ff" d="M105 37h14v2h-16z" />
          <path fill="#18457e" d="M103 42h15v4h-10l-5-2z" />
          <path fill="#d3ecff" d="M117 37h4l2 2v5l-2 2h-4l-2-2v-5z" />
          <path fill="#0b254b" d="M118 38h3l1 2v3l-1 2h-3l-1-2v-3z" />
          <path fill="#88a9cf" d="M119 40h1v2h-1z" />
        </g>
      </svg>
      {children}
    </header>
  );
}
