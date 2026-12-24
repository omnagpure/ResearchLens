import { memo } from 'react'

// Fixed artwork in the margins. Vary the ridges without changing them on each render.
function ridge(height: number, phase: number, falloff: number) {
  const edge = Array.from({ length: 171 }, (_, i) => {
    const x = i * 4
    const y = height + falloff * x + 29 * Math.sin(i / 16 + phase)
      + 12 * Math.sin(i / 7 + phase) + 4 * Math.sin(i / 1.9) + 2 * Math.cos(i * 7.4)
    return [x, Math.round(y)]
  })
  return 'M' + edge.join(' ') + 'V620H0Z'
}

function Forest({ seed, y, slope }: { seed: number; y: number; slope: number }) {
  return <g>
    {Array.from({ length: 105 }, (_, i) => {
      const x = i * 5
      const scale = Math.round((.3 + .3 * Math.sin(i * 12.1 + seed) ** 2 + .5 * Math.cos(i * 7.5) ** 4)
        * (1 - i / 145) * 100) / 100
      const base = Math.round(y + x * slope + Math.sin(i / 11 + seed) * 13)
      return <use href="#fir" key={x} transform={`translate(${x} ${base}) scale(${scale})`}/>
    })}
  </g>
}

export const Landscape = memo(function Landscape() {
  return <svg className="landscape" viewBox="0 0 1440 620" preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
    <defs>
      <linearGradient id="mist" x2="0" y2="1">
        <stop stopColor="currentColor"/><stop offset=".94" stopColor="currentColor" stopOpacity="0"/>
      </linearGradient>
      <path id="fir" d="M0-97 -3-82 -1-83 -6-71 -2-73 -10-60 -5-62 -13-50 -6-52 -15-40 -10-41 -18-29 -9-32 -20-19 -12-20 -22-9 -2-14 -1 0H1L2-14 21-9 11-21 20-18 8-32 17-29 8-42 15-39 6-53 12-50 4-63 9-60 2-73 6-71 1-84 3-81Z"/>
      <pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
        <path d="M0 0V5" stroke="currentColor" strokeWidth="1.2"/>
      </pattern>
    </defs>
    <g fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".62">
      <path d="M198 153q9-3 15 4 5-10 17-11m17 27q6-2 11 3 4-7 12-7m-99 17q5-2 9 3 3-6 10-7"/>
    </g>
    {[0, 1].map(side => <g key={side} transform={side ? 'translate(1440 0) scale(-1 1)' : undefined}>
      <path d={ridge(152, 4 + side * 2, .29)} fill="url(#mist)" opacity=".19"/>
      <path d={ridge(203, 2 + side, .29)} fill="url(#mist)" opacity=".3"/>
      <path d={ridge(248, 4 + side, .32)} fill="url(#hatch)" opacity=".23"/>
      <path d={ridge(248, 4 + side, .32)} fill="url(#mist)" opacity=".22"/>
      <g opacity=".3">
        <Forest seed={side} y={372} slope={.31}/>
        <path d={ridge(345, side, .31)} fill="url(#mist)"/>
      </g>
      <g opacity=".6">
        <Forest seed={side+3} y={440} slope={.35}/>
        <path d={ridge(417, side+3, .33)} fill="url(#mist)"/>
      </g>
      <g opacity=".8" transform="translate(0 530) scale(1.6)">
        <Forest seed={side+1} y={0} slope={.42}/>
        <path d={ridge(-11, side+1, .4)} fill="url(#mist)"/>
      </g>
    </g>)}
  </svg>
})
