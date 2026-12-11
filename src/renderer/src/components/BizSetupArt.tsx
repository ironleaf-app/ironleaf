// Bespoke token-styled SVG illustrations for each of the thirteen Australian business setups.
// Every stroke and fill reads Ironleaf CSS tokens so artwork stays crisp in light and dark modes.

export function BizSetupArt({ id }: { id: string }) {
  return (
    <svg className="bz-art" viewBox="0 0 220 112" fill="none" aria-hidden="true">
      {id === 'accounting' && (
        <>
          <rect x="16" y="14" width="116" height="84" rx="7" className="bz-art-card" />
          <rect x="26" y="24" width="44" height="7" rx="3" className="bz-art-ink" />
          <rect x="26" y="39" width="96" height="1" className="bz-art-rule" />
          <rect x="26" y="47" width="48" height="5" rx="2.5" className="bz-art-muted" />
          <rect x="92" y="47" width="28" height="5" rx="2.5" className="bz-art-accent" />
          <rect x="26" y="60" width="56" height="5" rx="2.5" className="bz-art-muted" />
          <rect x="92" y="60" width="28" height="5" rx="2.5" className="bz-art-muted" />
          <rect x="26" y="73" width="42" height="5" rx="2.5" className="bz-art-muted" />
          <rect x="92" y="73" width="28" height="5" rx="2.5" className="bz-art-accent" />
          <rect x="142" y="14" width="62" height="40" rx="7" className="bz-art-tint" />
          <rect x="150" y="24" width="20" height="5" rx="2.5" className="bz-art-accent" />
          <rect x="150" y="35" width="42" height="10" rx="3" className="bz-art-card" />
          <rect x="142" y="62" width="62" height="36" rx="7" className="bz-art-card" />
          <circle cx="158" cy="80" r="8" className="bz-art-tint" />
          <path d="M154.5 80 L157 82.5 L162 77.5" className="bz-art-stroke-accent" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="171" y="75" width="24" height="4" rx="2" className="bz-art-ink" />
          <rect x="171" y="83" width="18" height="3.5" rx="1.75" className="bz-art-muted" />
        </>
      )}

      {id === 'bookkeeper' && (
        <>
          <rect x="16" y="16" width="108" height="80" rx="7" className="bz-art-card" />
          {[28, 48, 68].map((y, i) => (
            <g key={y}>
              <rect x="26" y={y} width="12" height="12" rx="3" className={i < 2 ? 'bz-art-tint' : 'bz-art-soft'} />
              {i < 2 && <path d={`M29 ${y + 6} L31.2 ${y + 8.3} L35.2 ${y + 4}`} className="bz-art-stroke-accent" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
              <rect x="44" y={y + 2} width={i === 1 ? 44 : 36} height="4" rx="2" className="bz-art-ink" />
              <rect x="44" y={y + 8} width="26" height="3" rx="1.5" className="bz-art-muted" />
              <rect x="94" y={y + 3} width="20" height="5" rx="2.5" className={i === 0 ? 'bz-art-accent' : 'bz-art-muted'} />
            </g>
          ))}
          <rect x="134" y="16" width="70" height="80" rx="7" className="bz-art-card" />
          <rect x="144" y="26" width="32" height="5" rx="2.5" className="bz-art-ink" />
          <rect x="145" y="64" width="10" height="22" rx="2.5" className="bz-art-soft" />
          <rect x="159" y="52" width="10" height="34" rx="2.5" className="bz-art-tint" />
          <rect x="173" y="42" width="10" height="44" rx="2.5" className="bz-art-accent" />
          <rect x="187" y="56" width="10" height="30" rx="2.5" className="bz-art-tint" />
        </>
      )}

      {id === 'trades' && (
        <>
          <rect x="16" y="14" width="124" height="84" rx="7" className="bz-art-card" />
          <rect x="26" y="24" width="48" height="6" rx="3" className="bz-art-ink" />
          <rect x="104" y="23" width="26" height="10" rx="5" className="bz-art-tint" />
          <rect x="26" y="40" width="104" height="16" rx="4" className="bz-art-soft" />
          <rect x="33" y="46" width="52" height="4" rx="2" className="bz-art-ink" />
          <rect x="100" y="46" width="22" height="4" rx="2" className="bz-art-accent" />
          <rect x="26" y="62" width="104" height="26" rx="4" className="bz-art-soft" />
          <path d="M34 75 H92" className="bz-art-stroke-muted" strokeWidth="2" strokeLinecap="round" strokeDasharray="3 4" />
          <circle cx="114" cy="75" r="7" className="bz-art-accent" />
          <rect x="150" y="14" width="54" height="84" rx="7" className="bz-art-card" />
          <path d="M164 84 V28 L192 84 Z" className="bz-art-tint" />
          <path d="M164 84 V28 L192 84 Z" className="bz-art-stroke-accent" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M170 76 V48 L183 76 Z" className="bz-art-card" />
        </>
      )}

      {id === 'builder' && (
        <>
          <rect x="16" y="14" width="118" height="84" rx="7" className="bz-art-card" />
          <path d="M32 54 L75 26 L118 54" className="bz-art-stroke-accent" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M40 50 V84 H110 V50" className="bz-art-stroke-ink" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M75 26 V54 M54 40 L75 54 L96 40" className="bz-art-stroke-muted" strokeWidth="1.3" />
          <rect x="65" y="64" width="20" height="20" rx="2" className="bz-art-tint" />
          <rect x="46" y="60" width="12" height="12" rx="2" className="bz-art-soft" />
          <rect x="92" y="60" width="12" height="12" rx="2" className="bz-art-soft" />
          <rect x="144" y="14" width="60" height="84" rx="7" className="bz-art-card" />
          {[24, 42, 60, 78].map((y, i) => (
            <g key={y}>
              <rect x="152" y={y} width="44" height="11" rx="3" className={i < 2 ? 'bz-art-tint' : 'bz-art-soft'} />
              <rect x="157" y={y + 4} width={i < 2 ? 26 : 18} height="3.5" rx="1.75" className={i < 2 ? 'bz-art-accent' : 'bz-art-muted'} />
            </g>
          ))}
        </>
      )}

      {id === 'agency' && (
        <>
          <rect x="16" y="14" width="60" height="84" rx="7" className="bz-art-card" />
          <rect x="24" y="24" width="44" height="32" rx="4" className="bz-art-tint" />
          <circle cx="38" cy="38" r="6" className="bz-art-accent" />
          <path d="M28 52 L42 40 L52 48 L58 43 L64 52 Z" className="bz-art-card" />
          <rect x="24" y="64" width="38" height="5" rx="2.5" className="bz-art-ink" />
          <rect x="24" y="75" width="30" height="4" rx="2" className="bz-art-muted" />
          <rect x="84" y="14" width="120" height="84" rx="7" className="bz-art-card" />
          {[94, 130, 166].map((x, col) => (
            <g key={x}>
              <rect x={x} y="24" width="28" height="5" rx="2.5" className="bz-art-muted" />
              <rect x={x} y="35" width="28" height="22" rx="4" className={col === 1 ? 'bz-art-tint' : 'bz-art-soft'} />
              <rect x={x} y="63" width="28" height="22" rx="4" className={col === 2 ? 'bz-art-tint' : 'bz-art-soft'} />
            </g>
          ))}
        </>
      )}

      {id === 'consulting' && (
        <>
          <rect x="16" y="14" width="114" height="84" rx="7" className="bz-art-card" />
          <path d="M30 80 H116 M30 80 V28" className="bz-art-stroke-muted" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M34 72 L56 60 L78 64 L108 34" className="bz-art-stroke-accent" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="56" cy="60" r="3.5" className="bz-art-accent" />
          <circle cx="78" cy="64" r="3.5" className="bz-art-accent" />
          <circle cx="108" cy="34" r="4.5" className="bz-art-accent" />
          <rect x="140" y="14" width="64" height="84" rx="7" className="bz-art-card" />
          <rect x="148" y="24" width="34" height="5" rx="2.5" className="bz-art-ink" />
          <rect x="148" y="36" width="48" height="16" rx="4" className="bz-art-tint" />
          <rect x="148" y="58" width="48" height="14" rx="4" className="bz-art-soft" />
          <rect x="148" y="77" width="34" height="11" rx="3" className="bz-art-soft" />
        </>
      )}

      {id === 'property' && (
        <>
          <rect x="16" y="16" width="100" height="80" rx="7" className="bz-art-card" />
          <path d="M28 52 L48 34 L68 52 V82 H28 Z" className="bz-art-soft" />
          <path d="M28 52 L48 34 L68 52 V82 H28 Z" className="bz-art-stroke-ink" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M62 56 L84 38 L104 56 V82 H62 Z" className="bz-art-tint" />
          <path d="M62 56 L84 38 L104 56 V82 H62 Z" className="bz-art-stroke-accent" strokeWidth="1.6" strokeLinejoin="round" />
          <rect x="78" y="64" width="12" height="18" rx="1.5" className="bz-art-card" />
          <rect x="126" y="16" width="78" height="80" rx="7" className="bz-art-card" />
          <circle cx="146" cy="38" r="8" className="bz-art-stroke-accent" strokeWidth="2" />
          <path d="M154 38 H186 M178 38 V44 M184 38 V44" className="bz-art-stroke-accent" strokeWidth="2" strokeLinecap="round" />
          <rect x="138" y="58" width="54" height="10" rx="3" className="bz-art-soft" />
          <rect x="138" y="74" width="42" height="10" rx="3" className="bz-art-tint" />
        </>
      )}

      {id === 'realestate' && (
        <>
          <rect x="16" y="14" width="112" height="84" rx="7" className="bz-art-card" />
          <path d="M32 54 L68 26 L104 54" className="bz-art-stroke-accent" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="42" y="52" width="52" height="32" rx="3" className="bz-art-soft" />
          <rect x="61" y="64" width="14" height="20" rx="2" className="bz-art-tint" />
          <rect x="92" y="22" width="28" height="12" rx="6" className="bz-art-accent" />
          <rect x="138" y="14" width="66" height="84" rx="7" className="bz-art-card" />
          <rect x="148" y="24" width="38" height="5" rx="2.5" className="bz-art-ink" />
          <rect x="148" y="36" width="46" height="14" rx="4" className="bz-art-tint" />
          <rect x="148" y="56" width="46" height="14" rx="4" className="bz-art-soft" />
          <rect x="148" y="76" width="46" height="14" rx="4" className="bz-art-soft" />
        </>
      )}

      {id === 'clinic' && (
        <>
          <rect x="16" y="14" width="118" height="84" rx="7" className="bz-art-card" />
          <rect x="26" y="24" width="46" height="6" rx="3" className="bz-art-ink" />
          {[38, 56, 74].map((y, i) => (
            <g key={y}>
              <rect x="26" y={y} width="98" height="12" rx="3.5" className={i === 0 ? 'bz-art-tint' : 'bz-art-soft'} />
              <circle cx="34" cy={y + 6} r="3" className={i === 0 ? 'bz-art-accent' : 'bz-art-muted'} />
              <rect x="43" y={y + 4} width={i === 1 ? 42 : 56} height="4" rx="2" className="bz-art-ink" />
            </g>
          ))}
          <rect x="144" y="14" width="60" height="84" rx="7" className="bz-art-card" />
          <path d="M174 28 L192 35 V54 C192 67 183 76 174 82 C165 76 156 67 156 54 V35 Z" className="bz-art-tint" />
          <path d="M174 28 L192 35 V54 C192 67 183 76 174 82 C165 76 156 67 156 54 V35 Z" className="bz-art-stroke-accent" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M168 54 L172.5 58.5 L181 49.5" className="bz-art-stroke-accent" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}

      {id === 'hospitality' && (
        <>
          <rect x="16" y="14" width="96" height="84" rx="7" className="bz-art-card" />
          <path d="M40 44 H82 V66 C82 76 74 82 61 82 C48 82 40 76 40 66 Z" className="bz-art-tint" />
          <path d="M40 44 H82 V66 C82 76 74 82 61 82 C48 82 40 76 40 66 Z" className="bz-art-stroke-accent" strokeWidth="1.8" />
          <path d="M82 50 H89 C93 50 96 53 96 57 C96 61 93 64 89 64 H82" className="bz-art-stroke-accent" strokeWidth="1.8" />
          <path d="M52 34 C52 28 56 28 56 22 M64 34 C64 28 68 28 68 22" className="bz-art-stroke-muted" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="122" y="14" width="82" height="84" rx="7" className="bz-art-card" />
          <rect x="132" y="24" width="44" height="5" rx="2.5" className="bz-art-ink" />
          <rect x="132" y="36" width="62" height="12" rx="3.5" className="bz-art-soft" />
          <rect x="132" y="54" width="62" height="12" rx="3.5" className="bz-art-tint" />
          <rect x="132" y="72" width="62" height="14" rx="3.5" className="bz-art-soft" />
          <rect x="138" y="77" width="32" height="4" rx="2" className="bz-art-accent" />
        </>
      )}

      {id === 'nonprofit' && (
        <>
          <rect x="16" y="14" width="112" height="84" rx="7" className="bz-art-card" />
          <line x1="72" y1="42" x2="44" y2="70" className="bz-art-stroke-muted" strokeWidth="1.6" />
          <line x1="72" y1="42" x2="100" y2="70" className="bz-art-stroke-muted" strokeWidth="1.6" />
          <line x1="44" y1="70" x2="100" y2="70" className="bz-art-stroke-muted" strokeWidth="1.6" />
          <circle cx="72" cy="40" r="11" className="bz-art-tint" />
          <circle cx="72" cy="40" r="5" className="bz-art-accent" />
          <circle cx="44" cy="70" r="9" className="bz-art-soft" />
          <circle cx="100" cy="70" r="9" className="bz-art-soft" />
          <rect x="138" y="14" width="66" height="84" rx="7" className="bz-art-card" />
          <rect x="146" y="26" width="36" height="5" rx="2.5" className="bz-art-ink" />
          <rect x="146" y="40" width="50" height="8" rx="4" className="bz-art-soft" />
          <rect x="146" y="40" width="34" height="8" rx="4" className="bz-art-accent" />
          <rect x="146" y="58" width="50" height="12" rx="3.5" className="bz-art-tint" />
          <rect x="146" y="76" width="38" height="10" rx="3.5" className="bz-art-soft" />
        </>
      )}

      {id === 'shop' && (
        <>
          <rect x="16" y="14" width="110" height="84" rx="7" className="bz-art-card" />
          <path d="M26 38 L34 24 H108 L116 38 Z" className="bz-art-tint" />
          <path d="M26 38 H116" className="bz-art-stroke-accent" strokeWidth="1.8" />
          <rect x="34" y="48" width="22" height="36" rx="3" className="bz-art-soft" />
          <rect x="62" y="48" width="46" height="16" rx="3" className="bz-art-soft" />
          <rect x="62" y="68" width="46" height="16" rx="3" className="bz-art-tint" />
          <rect x="136" y="14" width="68" height="84" rx="7" className="bz-art-card" />
          <rect x="146" y="26" width="44" height="5" rx="2.5" className="bz-art-ink" />
          <rect x="146" y="40" width="48" height="7" rx="3.5" className="bz-art-accent" />
          <rect x="146" y="54" width="22" height="7" rx="3.5" className="bz-art-soft" />
          <rect x="146" y="68" width="38" height="7" rx="3.5" className="bz-art-tint" />
          <line x1="176" y1="36" x2="176" y2="82" className="bz-art-stroke-muted" strokeWidth="1.3" strokeDasharray="3 3" />
        </>
      )}

      {id === 'general' && (
        <>
          <rect x="16" y="14" width="188" height="84" rx="7" className="bz-art-card" />
          <rect x="28" y="24" width="58" height="6" rx="3" className="bz-art-ink" />
          <circle cx="174" cy="27" r="7" className="bz-art-tint" />
          <circle cx="188" cy="27" r="7" className="bz-art-accent" />
          <rect x="28" y="40" width="164" height="8" rx="4" className="bz-art-soft" />
          <rect x="28" y="40" width="96" height="8" rx="4" className="bz-art-accent" />
          <rect x="28" y="58" width="50" height="28" rx="5" className="bz-art-soft" />
          <rect x="85" y="58" width="50" height="28" rx="5" className="bz-art-tint" />
          <rect x="142" y="58" width="50" height="28" rx="5" className="bz-art-soft" />
        </>
      )}
    </svg>
  );
}
