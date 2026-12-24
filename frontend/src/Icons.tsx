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
  return <svg width="32" height="32" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
    <path d="M2 4h15l6 6H8v18H2z"/>
    <path d="M11 13h6v9h13v6H11z"/>
    <path d="M20 13h10v6H20z" fill="var(--accent)"/>
  </svg>
}

export function PaperArt() {
  return <svg className="art" viewBox="0 0 110 84" aria-hidden="true" fill="var(--surface)"
    stroke="currentColor" strokeWidth="1.6" strokeLinejoin="miter">
    <g transform="rotate(-13 49 55)">
      <path d="M18 15h45v56H18z" fill="var(--subtle)"/>
      <path d="M25 25h30m-30 6h27m-27 6h26m-26 6h29" stroke="var(--edge)"/>
    </g>
    <g transform="rotate(12 64 60)">
      <path d="M50 15h43v56H50z" fill="var(--tint)"/>
      <path d="M57 24h29m-29 6h24m-24 6h29m-29 6h27" stroke="var(--edge)"/>
    </g>
    <path d="M31 7h35l13 13v54H31z"/>
    <path d="M66 7v13h13M40 25h17M40 32h30M40 39h22"/>
    <path d="M55 66V48m-8 8 8-8 8 8" strokeWidth="2.5" stroke="var(--accent)" fill="none"/>
  </svg>
}
