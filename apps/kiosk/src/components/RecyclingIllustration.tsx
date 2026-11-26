import type { Translation } from '../i18n/translations'
export function RecyclingIllustration({ copy }: { copy: Translation }) {
  return <svg className="recycling-art" viewBox="0 0 620 530" role="img" aria-label={copy.illustration}>
    <defs>
      <linearGradient id="machineBody" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#FFFFFF"/><stop offset="1" stopColor="#E5EDE5"/></linearGradient>
      <linearGradient id="bottleGlass" x1="0" x2="1"><stop stopColor="#F8FFFA" stopOpacity=".95"/><stop offset=".5" stopColor="#CEEBDA"/><stop offset="1" stopColor="#F4FFF8"/></linearGradient>
      <linearGradient id="greenPanel" x1="0" x2="1" y1="0" y2="1"><stop stopColor="#008F4C"/><stop offset="1" stopColor="#075C36"/></linearGradient>
    </defs>
    <circle cx="327" cy="263" r="220" fill="#EEF6EC"/>
    <circle cx="327" cy="263" r="198" fill="none" stroke="#DCE9D9" strokeDasharray="4 10"/>
    <circle cx="456" cy="122" r="74" fill="var(--color-yellow)"/>
    <path d="M77 353c-25-49-13-74 3-92 30 24 33 57 9 90m-4 5c-3-39 19-63 49-68 9 33-6 58-44 72" fill="#A8CC9E"/>
    <path d="M88 349v65" fill="none" stroke="#689B63" strokeWidth="4"/>
    <ellipse cx="327" cy="465" rx="204" ry="18" fill="#173D23" opacity=".08"/>
    <g className="machine-art">
      <path d="M288 100h168l40 28v307l-39 22H288z" fill="#C9DACE" stroke="#B7CCBD" strokeWidth="2"/>
      <path d="M273 118q0-18 18-18h155q18 0 18 18v321q0 18-18 18H291q-18 0-18-18z" fill="url(#machineBody)" stroke="#C8D9CB" strokeWidth="2"/>
      <rect x="291" y="122" width="155" height="37" rx="8" fill="var(--color-green-dark)"/>
      <text x="369" y="146" textAnchor="middle" fontFamily="sans-serif" fontWeight="800" fontSize="16" textLength="135" lengthAdjust="spacingAndGlyphs" fill="white">E.CO SmartCycle</text>
      <rect x="315" y="178" width="105" height="64" rx="10" fill="#233C2E"/>
      <rect x="321" y="184" width="93" height="51" rx="6" fill="#E5F4DE"/>
      <path d="M359 209l7 7 15-16" stroke="var(--color-green-dark)" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="314" y="261" width="108" height="52" rx="26" fill="#CBDACD"/>
      <rect x="322" y="267" width="92" height="40" rx="20" fill="#253F30"/>
      <ellipse cx="368" cy="287" rx="35" ry="13" fill="#14291D"/>
      <path d="M273 336h191v103q0 18-18 18H291q-18 0-18-18z" fill="url(#greenPanel)"/>
      <path d="M273 430q55-64 191-33v25q-111-28-175 35-16-2-16-27" fill="var(--color-yellow)"/>
      <path d="M273 410q74-70 191-39v15q-106-23-191 54z" fill="var(--color-leaf)"/>
      <path d="M347 381l12-19 12 20m-12-20 24 2m-4 11 13 20-24 1m24-1-11 18m-12-3-24 1 12-21m-12 21-9-19" fill="none" stroke="#E9F6E7" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/>
      <rect x="295" y="457" width="20" height="9" rx="3" fill="#2B4534"/><rect x="425" y="457" width="20" height="9" rx="3" fill="#2B4534"/>
    </g>
    <g className="floating-bottle">
      <g transform="translate(120 166) rotate(-16 55 115)">
        <rect x="37" y="1" width="38" height="23" rx="6" fill="var(--color-green-dark)"/><path d="M40 24h32v23c0 20 32 27 32 53v124q0 19-19 19H27q-19 0-19-19V100c0-26 32-33 32-53z" fill="url(#bottleGlass)" stroke="#84B99A" strokeWidth="3"/>
        <path d="M17 103h79m-79 15h79m-79 88h79m-79 15h79" fill="none" stroke="#ACD2BB" strokeWidth="4"/>
        <path d="M24 98v99" stroke="white" strokeWidth="7" strokeLinecap="round" opacity=".9"/>
        <rect x="8" y="132" width="96" height="59" rx="5" fill="var(--color-green-dark)"/>
        <path d="M43 157q15-23 31-10-1 25-27 24m-4 5 22-24" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round"/>
      </g>
    </g>
    <path d="M212 291q29-13 52-7m-10-9 12 10-14 8" fill="none" stroke="var(--color-green-dark)" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 7"/>
    <g transform="translate(443 344) rotate(8)"><rect width="114" height="77" rx="17" fill="white" stroke="#E2EADD" strokeWidth="2"/><circle cx="30" cy="38" r="18" fill="#FFF2BC"/><path d="m30 26 3 8 9 1-7 5 2 9-7-5-7 5 2-9-7-5 9-1z" fill="#B68100"/><text x="56" y="35" fontFamily="sans-serif" fontSize="13" fontWeight="700" fill="#244431">ECO</text><text x="56" y="52" fontFamily="sans-serif" fontSize="13" fontWeight="700" fill="#244431">POINTS</text></g>
    <g fill="var(--color-green-dark)"><path d="m208 89 4 11 11 4-11 4-4 11-4-11-11-4 11-4z"/><path d="m527 251 3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/></g>
    <circle cx="142" cy="132" r="5" fill="#E8B91E"/><circle cx="517" cy="197" r="5" fill="#8BBE7C"/>
  </svg>
}
