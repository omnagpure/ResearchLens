// The sheets and folder share a skewed baseline so they scale together on narrow screens.
export function Folder() {
  return <svg className="folder" viewBox="0 0 560 450" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="cover" x2=".28" y2="1">
        <stop stopColor="#737373"/><stop offset=".6" stopColor="#404040"/><stop offset="1" stopColor="#262626"/>
      </linearGradient>
      <linearGradient id="sheet" x2=".1" y2="1">
        <stop stopColor="#ffffff"/><stop offset=".45" stopColor="#eeeeee"/><stop offset="1" stopColor="#aaaaaa"/>
      </linearGradient>
      <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="m-1 1 2-2m-1 5 4-4m-1 5 2-2" stroke="#141414" strokeWidth=".8"/>
      </pattern>
      <pattern id="grain" width="3" height="3" patternUnits="userSpaceOnUse">
        <path d="M1 1h.9" stroke="#111111" strokeWidth=".8"/>
      </pattern>
      <filter id="soft" x="-30%" y="-60%" width="160%" height="220%">
        <feGaussianBlur stdDeviation="12"/>
      </filter>
    </defs>
    <g transform="translate(41 108) skewY(-12)" strokeLinejoin="round">
      <path d="M45 299 373 294l96 36H120z" fill="#000000" opacity=".24" filter="url(#soft)"/>
      <path d="M42 310h346l100 30H160z" fill="url(#hatch)" opacity=".35"/>
      <path d="M43 311 2 49q-1-7 5-7h106l21 22h205l47 247Z" fill="#484848" stroke="#797979"/>
      <path d="M43 311 2 49q-1-7 5-7h106l21 22h205l47 247Z" fill="url(#hatch)" opacity=".52"/>
      <path d="M11 50h96" stroke="#ababab" strokeWidth="2"/>
      <g transform="translate(23 24) skewX(6)">
        <path d="M0 0h286v268H0Z" fill="#1e1e1e" stroke="#101010"/>
        <path d="M10 11h263v226H10Z" stroke="#999999" strokeWidth=".7"/>
        <path d="M19 19h59m3 0h11" stroke="#dedede" strokeWidth="3"/>
      </g>
      <g transform="translate(51 6) skewX(1)">
        <path d="M0 0h280l34 35v250H0Z" fill="url(#sheet)" stroke="#a8a8a8"/>
        <path d="M280 0v35h34" fill="#cecece" stroke="#a8a8a8"/>
        <path d="M22 20h72m131 0h34" stroke="#282828" strokeWidth="4"/>
        <path d="M22 29h239M22 41h170M22 46h150" stroke="#707070"/>
      </g>
      <path d="m64 289 26-205h218l16-21h60l-25 230Z" fill="#646464" stroke="#393939"/>
      <g transform="translate(103 66) skewX(-6)">
        <path d="M0 0h255v236H0Z" stroke="#acacac" fill="url(#sheet)"/>
        <path d="M16 15h115m74 0h30" stroke="#414141" strokeWidth="3"/>
        <path d="M16 25h219M16 31h126M16 37h83" stroke="#929292"/>
      </g>
      <g transform="translate(148 104) skewX(-12)">
        <path d="M0 4h282v195H0Z" fill="#a9a9a9" stroke="#6e6e6e"/>
        <path d="M0 0h282v195H0Z" fill="url(#sheet)" stroke="#acacac"/>
        <path d="M18 16h20m4 0h47" stroke="#242424" strokeWidth="5"/>
        <path d="M18 28h245M18 111h245" stroke="#646464"/>
        <path d="M18 41h97m-97 5h83m-83 5h98m-98 5h63m-63 10h98m-98 5h88m-88 5h96m-96 5h68" stroke="#7c7c7c" strokeWidth="1.5"/>
        <path d="M137 44h126m-126 14h126m-126 14h126m-126 14h126" stroke="#c8c8c8"/>
        <path d="M142 92V74h12v18m9 0V63h12v29m9 0V68h12v24m9 0V54h12v38m30 0V41h12v51" fill="#373737"/>
        <path d="M226 92V47h12v45" fill="#919191"/>
        <path d="M251 14h12" stroke="#919191" strokeWidth="4"/>
      </g>
      <path d="m46 311 85-153h109l13 21h220l-85 132Z" fill="#000000" opacity=".15"/>
      <g transform="translate(45 311) skewX(-32)">
        <path d="M0 0v-153q0-6 6-6h94l21 26h209q10 0 10 8V0Z" fill="url(#cover)" stroke="#747474" strokeWidth="1.6"/>
        <path d="M0 0v-153q0-6 6-6h94l21 26h209q10 0 10 8V0Z" fill="url(#grain)" opacity=".52"/>
        <path d="M2-2v-150q0-5 6-5h91l21 26h209q8 0 9 6" stroke="#bcbcbc" strokeWidth="1.5"/>
        <path d="M2-7h337M2-3h337" stroke="#171717" opacity=".8"/>
        <g transform="translate(24 -104)">
          <path d="M0 0h111v48H0Z" fill="#f3f3f3" stroke="#242424"/>
          <path d="M8 9h34" stroke="#333333" strokeWidth="4"/>
          <path d="M8 18h94M8 28h94M8 38h94m-24-20v20" stroke="#858585"/>
        </g>
        <path d="M283-24v-19m4 19v-19m6 19v-19m9 19v-19m5 19v-19m3 19v-19m6 19v-19" stroke="#bcbcbc" strokeWidth="1.5"/>
        <path d="M289-24v-19m9 19v-19m15 19v-19" stroke="#bcbcbc" strokeWidth="3"/>
      </g>
    </g>
  </svg>
}
