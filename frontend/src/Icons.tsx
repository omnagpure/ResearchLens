const paths = {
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
  return <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
    <rect width="34" height="34" rx="10" fill="var(--primary)"/>
    <g stroke="white" strokeLinecap="round" strokeWidth="2.2">
      <circle cx="15" cy="15" r="8.5"/><path d="m21 21 6 6M11 13h8m-8 4h5"/>
    </g>
  </svg>
}

export function PaperArt() {
  return <svg className="art" viewBox="0 0 250 148" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="sheet" x2="0.4" y2="1">
        <stop stopColor="#fff"/><stop offset="1" stopColor="#eef4ff"/>
      </linearGradient>
      <linearGradient id="lens" x2=".8" y2="1">
        <stop stopColor="#fff"/><stop offset="1" stopColor="#b9d3ff"/>
      </linearGradient>
    </defs>
    <g strokeLinecap="round" strokeLinejoin="round">
      <g fill="#d5e4ff" stroke="#8baff8" strokeWidth="1.4">
        <rect x="81" y="24" width="79" height="99" rx="7" transform="rotate(-17 120 74)"/>
        <rect x="97" y="23" width="79" height="99" rx="7" transform="rotate(14 136 73)"/>
      </g>
      <g stroke="#527fe5" strokeWidth="1.7">
        <path d="M94 12h49l20 20v78q0 8-8 8H94q-8 0-8-8V20q0-8 8-8Z" fill="url(#sheet)"/>
        <path d="M143 12v15q0 5 5 5h15" fill="#d5e4ff"/>
      </g>
      <path d="M101 35h24" stroke="#3867de" strokeWidth="5"/>
      <path d="M101 49h46m-46 9h40m-40 9h30m-30 9h42m-42 9h30m-30 9h17" stroke="#a9bfee" strokeWidth="3.5"/>
      <path d="m171 106 22 22" stroke="#224dc3" strokeWidth="12"/>
      <path d="m172 104 22 22" stroke="#467afa" strokeWidth="6"/>
      <circle cx="152" cy="86" r="28" fill="url(#lens)" stroke="#2858d7" strokeWidth="6"/>
      <circle cx="152" cy="86" r="23" stroke="#fff" strokeWidth="2"/>
      <path d="M138 79h23m-23 8h28m-28 8h18" stroke="#6389eb" strokeWidth="4"/>
      <path d="M138 87h20" stroke="#ffbd44" strokeWidth="6"/>
      <path d="M53 40V26m-7 7h14m135 13V28m-9 9h18m-3 45h8m-4-4v8M50 100v8m-4-4h8" stroke="#6994f4" strokeWidth="2.6"/>
      <circle cx="61" cy="71" r="3" fill="#96baff"/><circle cx="178" cy="14" r="2" fill="#6994f4"/>
    </g>
  </svg>
}
