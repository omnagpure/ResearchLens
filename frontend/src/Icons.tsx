const paths = {
  expand: 'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
  shrink: 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  highlight: 'm6 14 9-11 6 5-10 10-5-4Zm0 0-3 4h7l1-1M3 21h18',
  check: 'M4 12l5 5L20 6',
  guide: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01',
  forward: 'M4 12h16m-6-6 6 6-6 6',
  external: 'M6 18 18 6M7 6h11v11',
  quote: 'M4 6h6v7l-3 5H4l3-5H4zM14 6h6v7l-3 5h-3l3-5h-3z',
  result: 'M4 20V4m0 16h16M9 16v-4m5 4V6m5 10V9',
  method: 'M9 3h6m-5 0v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 14h8',
  flag: 'M5 21V4c5-4 9 3 15 0v10c-6 3-10-4-15 0',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  compare: 'M4 4h6v16H4zM14 4h6v16h-6zM7 8h0m10 0h0',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',
  papers: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  library: 'M4 4v16M9 4v16m5-16 6 16',
  chat: 'M6 4h12q3 0 3 3v8q0 3-3 3h-9l-6 3V7q0-3 3-3ZM8 9h8m-8 4h5',
  close: 'M6 6l12 12M6 18 18 6',
  add: 'M12 5v14M5 12h14',
  less: 'M5 12h14',
  left: 'm14 6-6 6 6 6',
  right: 'm10 6 6 6-6 6',
  moon: 'M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  keyboard: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M9 15h6',
  panel: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM9 4v16',
  laptop: 'M4 17V6q0-2 2-2h12q2 0 2 2v11M2 17h20l-2 3H4z',
  arrow: 'M12 19V5m-6 6 6-6 6 6',
  edit: 'M11 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-6M17 3l4 4-10 10H7v-4z',
}
export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}

export function Logo() {
  return <svg width="37" height="37" viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <g stroke="var(--accent)" strokeWidth="2.4">
      <circle cx="17" cy="17" r="14"/>
      <circle cx="20.5" cy="17" r="10.5"/>
      <circle cx="24" cy="17" r="7"/>
      <path d="m27.5 27.5 9 9" strokeWidth="4.6" strokeLinecap="round"/>
    </g>
  </svg>
}

export function PaperArt() {
  return <svg className="art" viewBox="0 0 200 126" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="cover" x2=".35" y2="1">
        <stop stopColor="#4d9d82"/><stop offset="1" stopColor="#126553"/>
      </linearGradient>
      <linearGradient id="paper" x2=".4" y2="1">
        <stop stopColor="white"/><stop offset="1" stopColor="#f2f2e9"/>
      </linearGradient>
    </defs>
    <g strokeLinecap="round" strokeLinejoin="round">
      <g transform="rotate(-18 98 101)">
        <rect x="54" y="23" width="74" height="76" rx="5" fill="#a6c5ba" stroke="#749b8e"/>
        <path d="M64 35h38M64 43h50m-50 6h48m-48 6h36" stroke="#628e7e" strokeWidth="2"/>
      </g>
      <g transform="rotate(16 110 99)">
        <rect x="75" y="18" width="75" height="81" rx="4" fill="#efe7d3" stroke="#c7bda7"/>
        <path d="M87 31h39m-39 8h50m-50 6h50m-50 6h50" stroke="#b0a48e" strokeWidth="2"/>
      </g>
      <g transform="rotate(-4 100 60)">
        <rect x="63" y="7" width="77" height="99" rx="4" fill="url(#paper)" stroke="#a1b4aa"/>
        <path d="M73 20h30" stroke="#407564" strokeWidth="4"/>
        <path d="M73 28h55m-55 5h48m-48 5h53M73 61h55m-55 5h38" stroke="#bccac1" strokeWidth="2"/>
        <path d="M115 7v17l5-4 5 4V7" fill="#e1a54d"/>
        <path d="M73 54l13-7 10 5 10-6 6 2 15-7" stroke="#438975" strokeWidth="2"/>
        <path d="M73 54l13-2 10 1 10-4 6 3 15-5" stroke="#dfb46c" strokeWidth="1.5"/>
      </g>
      <path d="M43 61q-5 0-4 6l7 41q1 6 7 6h94q6 0 7-6l7-48q1-6-5-6h-36q-4 0-7 3l-6 4Z" fill="url(#cover)" stroke="#216f59"/>
      <path d="M45 63h62l8-6h40" stroke="#d3ffef" strokeOpacity=".5"/>
      <path d="M100 96V74m-9 9 9-9 9 9M89 99h22" stroke="#fff" strokeWidth="2.6"/>
    </g>
  </svg>
}
