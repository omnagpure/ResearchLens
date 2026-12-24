// The sheets and folder share a skewed baseline so they scale together on narrow screens.
export function Folder() {
  return <svg className="folder" viewBox="0 0 560 450" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="cover" x2=".28" y2="1">
        <stop stopColor="#fc8753"/><stop offset=".6" stopColor="#ec5f30"/><stop offset="1" stopColor="#ce4120"/>
      </linearGradient>
      <linearGradient id="sheet" x2=".1" y2="1">
        <stop stopColor="#fffef8"/><stop offset=".45" stopColor="#f9f4e8"/><stop offset="1" stopColor="#b6ab99"/>
      </linearGradient>
      <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse">
        <path d="m-1 1 2-2m-1 5 4-4m-1 5 2-2" stroke="#312721" strokeWidth=".8"/>
      </pattern>
      <pattern id="grain" width="3" height="3" patternUnits="userSpaceOnUse">
        <path d="M1 1h.9" stroke="#69321a" strokeWidth=".8"/>
      </pattern>
      <filter id="soft" x="-30%" y="-60%" width="160%" height="220%">
        <feGaussianBlur stdDeviation="12"/>
      </filter>
    </defs>
    <g transform="translate(41 108) skewY(-12)" strokeLinejoin="round">
      <path d="M45 299 373 294l96 36H120z" fill="#23140d" opacity=".24" filter="url(#soft)"/>
      <path d="M42 310h346l100 30H160z" fill="url(#hatch)" opacity=".35"/>
      <path d="M43 311 2 49q-1-7 5-7h106l21 22h205l47 247Z" fill="#a83216" stroke="#873118"/>
      <path d="M43 311 2 49q-1-7 5-7h106l21 22h205l47 247Z" fill="url(#hatch)" opacity=".52"/>
      <path d="M11 50h96" stroke="#ff9965" strokeWidth="2"/>
      <g transform="translate(23 24) skewX(6)">
        <path d="M0 0h286v268H0Z" fill="#29292a" stroke="#171718"/>
        <path d="M10 11h263v226H10Z" stroke="#a49f95" strokeWidth=".7"/>
        <path d="M19 19h59m3 0h11" stroke="#e0dbd0" strokeWidth="3"/>
      </g>
      <g transform="translate(51 6) skewX(1)">
        <path d="M0 0h280l34 35v250H0Z" fill="url(#sheet)" stroke="#b4aea1"/>
        <path d="M280 0v35h34" fill="#d4cec0" stroke="#b4aea1"/>
        <path d="M22 20h72m131 0h34" stroke="#292827" strokeWidth="4"/>
        <path d="M22 29h239M22 41h170M22 46h150" stroke="#746f68"/>
      </g>
      <path d="m64 289 26-205h218l16-21h60l-25 230Z" fill="#e85b2a" stroke="#ac3a15"/>
      <g transform="translate(103 66) skewX(-6)">
        <path d="M0 0h255v236H0Z" stroke="#b3aca0" fill="url(#sheet)"/>
        <path d="M16 15h115m74 0h30" stroke="#47413e" strokeWidth="3"/>
        <path d="M16 25h219M16 31h126M16 37h83" stroke="#999389"/>
      </g>
      <g transform="translate(148 104) skewX(-12)">
        <path d="M0 4h282v195H0Z" fill="#b3a999" stroke="#776d60"/>
        <path d="M0 0h282v195H0Z" fill="url(#sheet)" stroke="#b3aca0"/>
        <path d="M18 16h20m4 0h47" stroke="#242327" strokeWidth="5"/>
        <path d="M18 28h245M18 111h245" stroke="#69645f"/>
        <path d="M18 41h97m-97 5h83m-83 5h98m-98 5h63m-63 10h98m-98 5h88m-88 5h96m-96 5h68" stroke="#827c75" strokeWidth="1.5"/>
        <path d="M137 44h126m-126 14h126m-126 14h126m-126 14h126" stroke="#cdc8bc"/>
        <path d="M142 92V74h12v18m9 0V63h12v29m9 0V68h12v24m9 0V54h12v38m30 0V41h12v51" fill="#423e3d"/>
        <path d="M226 92V47h12v45" fill="#e95927"/>
        <path d="M251 14h12" stroke="#e95927" strokeWidth="4"/>
      </g>
      <path d="m46 311 85-153h109l13 21h220l-85 132Z" fill="#28201c" opacity=".15"/>
      <g transform="translate(45 311) skewX(-32)">
        <path d="M0 0v-153q0-6 6-6h94l21 26h209q10 0 10 8V0Z" fill="url(#cover)" stroke="#ad3616" strokeWidth="1.6"/>
        <path d="M0 0v-153q0-6 6-6h94l21 26h209q10 0 10 8V0Z" fill="url(#grain)" opacity=".52"/>
        <path d="M2-2v-150q0-5 6-5h91l21 26h209q8 0 9 6" stroke="#ffb289" strokeWidth="1.5"/>
        <path d="M2-7h337M2-3h337" stroke="#9c371a" opacity=".8"/>
        <g transform="translate(24 -104)">
          <path d="M0 0h111v48H0Z" fill="#fff3dc" stroke="#b64c24"/>
          <path d="M8 9h34" stroke="#383330" strokeWidth="4"/>
          <path d="M8 18h94M8 28h94M8 38h94m-24-20v20" stroke="#938574"/>
        </g>
        <path d="M283-24v-19m4 19v-19m6 19v-19m9 19v-19m5 19v-19m3 19v-19m6 19v-19" stroke="#572612" strokeWidth="1.5"/>
        <path d="M289-24v-19m9 19v-19m15 19v-19" stroke="#572612" strokeWidth="3"/>
      </g>
    </g>
  </svg>
}
