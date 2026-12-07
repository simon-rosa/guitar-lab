/**
 * Icônes de l'interface, dessinées au trait (1,6 px, extrémités arrondies) pour
 * remplacer les caractères Unicode (⏮ ▶ ⟲…) dont le rendu change selon la police.
 */
type IconName = 'undo' | 'redo' | 'start' | 'play' | 'pause' | 'playFrom' | 'loop' | 'metronome' | 'minus' | 'plus' | 'help' | 'close';

const PATHS: Record<IconName, React.ReactNode> = {
  undo: <path d="M7.5 5 4 8.5 7.5 12M4.5 8.5h8a4.5 4.5 0 0 1 0 9H10" />,
  redo: <path d="M12.5 5 16 8.5 12.5 12M15.5 8.5h-8a4.5 4.5 0 0 0 0 9H10" />,
  start: <path d="M5 4.5v11M15 4.8v10.4a.6.6 0 0 1-.93.5L7.4 10.5a.6.6 0 0 1 0-1l6.67-5.2a.6.6 0 0 1 .93.5Z" />,
  play: <path className="solid" d="M6.5 4.3v11.4a.8.8 0 0 0 1.22.68l9.1-5.7a.8.8 0 0 0 0-1.36l-9.1-5.7a.8.8 0 0 0-1.22.68Z" />,
  pause: <path className="solid" d="M5.5 4.5h3v11h-3zM11.5 4.5h3v11h-3z" />,
  playFrom: <path d="M4 4.5v11M8 5.3v9.4a.6.6 0 0 0 .92.5l7.2-4.7a.6.6 0 0 0 0-1l-7.2-4.7A.6.6 0 0 0 8 5.3Z" />,
  loop: <path d="M5 9V8a3 3 0 0 1 3-3h7.5M13 2.5 15.5 5 13 7.5M15 11v1a3 3 0 0 1-3 3H4.5M7 17.5 4.5 15 7 12.5" />,
  metronome: <path d="M7.6 3.5h4.8L15.5 16.5h-11zM10 13.5l4.5-8M4.5 13.5h11" />,
  minus: <path d="M5 10h10" />,
  plus: <path d="M5 10h10M10 5v10" />,
  close: <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />,
  help: <path d="M7.6 7.6a2.5 2.5 0 1 1 3.3 2.36c-.55.2-.9.7-.9 1.28v.76M10 14.6v.1" />,
};

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className={`ico ico-${name}`} viewBox="0 0 20 20" width={size} height={size} aria-hidden focusable="false">
      {PATHS[name]}
    </svg>
  );
}

/**
 * Marque Guitar Lab : six cordes vues de face sur la touche, et un repère de nacre
 * posé entre deux d'entre elles, comme sur le manche.
 */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="brand-mark" viewBox="0 0 24 24" width={size} height={size} aria-hidden focusable="false">
      <rect className="bm-wood" x="1" y="1" width="22" height="22" rx="5" />
      {[5.5, 8.1, 10.7, 13.3, 15.9, 18.5].map((y, i) => (
        <line key={y} className="bm-string" x1="4" x2="20" y1={y} y2={y} strokeWidth={0.7 + i * 0.16} />
      ))}
      <line className="bm-fret" x1="15" x2="15" y1="4" y2="20" />
      <circle className="bm-pearl" cx="9.5" cy="12" r="2.6" />
    </svg>
  );
}

/**
 * Signature d'une piste : ses cordes en filets (6 pour une guitare, 4 pour une basse…),
 * de la couleur de la piste. Une batterie montre une ligne de percussion.
 */
export function StringSignature({ strings, color, drums }: { strings: number; color: string; drums?: boolean }) {
  const n = drums ? 1 : Math.max(1, Math.min(10, strings));
  const h = 16;
  const gap = n > 1 ? (h - 2) / (n - 1) : 0;
  return (
    <svg className="string-sig" viewBox={`0 0 22 ${h}`} width={22} height={h} aria-hidden focusable="false">
      {drums ? (
        <>
          <line x1="1" x2="21" y1={h / 2} y2={h / 2} stroke={color} strokeWidth={1.4} />
          {[5, 11, 17].map((x) => (
            <path key={x} d={`M${x - 2} ${h / 2 - 2}l4 4M${x + 2} ${h / 2 - 2}l-4 4`} stroke={color} strokeWidth={1.3} strokeLinecap="round" />
          ))}
        </>
      ) : (
        Array.from({ length: n }, (_, i) => (
          <line key={i} x1="1" x2="21" y1={1 + i * gap} y2={1 + i * gap} stroke={color} strokeWidth={0.9 + (i / Math.max(1, n - 1)) * 0.9} strokeLinecap="round" />
        ))
      )}
    </svg>
  );
}
