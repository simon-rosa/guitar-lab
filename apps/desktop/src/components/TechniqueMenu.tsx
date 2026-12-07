/**
 * Boutons de techniques réglables (bend, slide) : un clic ouvre un petit menu
 * pour choisir précisément le type et l'amplitude, appliqué à la note sous le curseur.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { currentNote, setNoteEffect, type BendType, type EditorState, type SlideType } from '@guitar-lab/core';
import { getEditor, useApp, useEditor } from '../app/store';
import { player } from '../audio/player';
import { tl } from '@guitar-lab/core';

export function Popover({ label, active, title, children, align = 'left' }: { label: ReactNode; active: boolean; title: string; children: (close: () => void) => ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);
  return (
    <div className="tech-menu" ref={ref}>
      <button
        type="button"
        className={`tool text${active ? ' active' : ''}`}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        {label} <span className="caret">▾</span>
      </button>
      {open && (
        <div className={`tech-pop${align === 'right' ? ' right' : ''}`} role="menu">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const BEND_TYPES: Array<[BendType, string, string]> = [
  ['bend', 'Bend', '↗'],
  ['bend-release', tl('Bend + release'), '↗↘'],
  ['pre-bend', 'Pre-bend', '↑'],
  ['pre-bend-release', tl('Pre-bend + release'), '↑↘'],
];

const BEND_AMOUNTS: Array<[number, string]> = [
  [0.5, tl('¼ ton')],
  [1, tl('½ ton')],
  [2, tl('1 ton')],
  [3, tl('1½ ton')],
  [4, tl('2 tons')],
];

const SLIDES: Array<[SlideType, string, string]> = [
  ['legato', tl('Vers la note suivante, lié'), tl('Le doigt glisse, la note d’arrivée n’est pas rejouée.')],
  ['shift', tl('Vers la note suivante, rejoué'), tl('Le doigt glisse, la note d’arrivée est rejouée.')],
  ['in-below', tl('Entrée par le bas'), tl('Arrive sur la note en glissant depuis plus grave.')],
  ['in-above', tl('Entrée par le haut'), tl('Arrive sur la note en glissant depuis plus aigu.')],
  ['out-down', tl('Sortie vers le bas'), tl('Après la note, glisse vers le grave.')],
  ['out-up', tl('Sortie vers le haut'), tl('Après la note, glisse vers l’aigu.')],
];

function NoNote() {
  return <p className="tech-empty">{tl('Place le curseur sur une note pour régler cette technique.')}</p>;
}

/** Modifie la note et la fait entendre avec son nouvel effet. */
function editNote(fn: (s: EditorState) => EditorState) {
  useApp.getState().edit(fn);
  player.audition(getEditor().cursor);
}

export function BendMenu() {
  const s = useEditor();
  const bend = currentNote(s)?.effects.bend;
  const hasNote = !!currentNote(s);
  const type = bend?.type === 'release' ? 'pre-bend-release' : bend?.type ?? 'bend';
  const amount = bend?.semitones ?? 2;
  const label = bend ? `Bend ${BEND_AMOUNTS.find(([v]) => v === bend.semitones)?.[1] ?? ''}` : 'Bend';
  return (
    <Popover label={label} active={!!bend} title={tl('Bend : type et amplitude — raccourci B (1 ton)')}>
      {() =>
        !hasNote ? (
          <NoNote />
        ) : (
          <>
            <div className="tech-row">
              <span className="tech-label">{tl('Type')}</span>
              {BEND_TYPES.map(([t, l, g]) => (
                <button
                  key={t}
                  type="button"
                  className={`pill${bend && type === t ? ' on' : ''}`}
                  onClick={() => editNote((st) => setNoteEffect(st, 'bend', { type: t, semitones: amount }))}
                >
                  <span className="pill-glyph">{g}</span> {l}
                </button>
              ))}
            </div>
            <div className="tech-row">
              <span className="tech-label">{tl('Hauteur')}</span>
              {BEND_AMOUNTS.map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  className={`pill${bend && amount === v ? ' on' : ''}`}
                  onClick={() => editNote((st) => setNoteEffect(st, 'bend', { type, semitones: v }))}
                >
                  {l}
                </button>
              ))}
            </div>
            {bend && (
              <button type="button" className="ghost small tech-remove" onClick={() => editNote((st) => setNoteEffect(st, 'bend', undefined))}>
                {tl('Retirer le bend')}</button>
            )}
          </>
        )
      }
    </Popover>
  );
}

export function SlideMenu() {
  const s = useEditor();
  const slide = currentNote(s)?.effects.slide;
  const hasNote = !!currentNote(s);
  return (
    <Popover label={tl('Slide')} active={!!slide} title={tl('Slide : direction — raccourci S (vers la note suivante)')}>
      {(close) =>
        !hasNote ? (
          <NoNote />
        ) : (
          <>
            <div className="tech-list">
              {SLIDES.map(([t, l, hint]) => (
                <button
                  key={t}
                  type="button"
                  role="menuitemradio"
                  aria-checked={slide === t}
                  className={`tech-item${slide === t ? ' on' : ''}`}
                  title={hint}
                  onClick={() => {
                    editNote((st) => setNoteEffect(st, 'slide', t));
                    close();
                  }}
                >
                  <span className="check-mark">{slide === t ? '✓' : ''}</span>
                  <span>{l}</span>
                  <span className="tech-hint">{hint}</span>
                </button>
              ))}
            </div>
            {slide && (
              <button
                type="button"
                className="ghost small tech-remove"
                onClick={() => {
                  editNote((st) => setNoteEffect(st, 'slide', undefined));
                  close();
                }}
              >
                {tl('Retirer le slide')}</button>
            )}
          </>
        )
      }
    </Popover>
  );
}
