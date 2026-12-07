/**
 * Zone de partition, avec écran partagé (comme « Split Editor » de VS Code) :
 * deux pistes côte à côte, chacune éditable, qui défilent ensemble (ou séparément).
 *
 * Le volet gauche garde toujours le moteur principal (lecture) : il reste monté quand
 * on ouvre ou ferme le partage, pour ne jamais recharger les sons.
 */
import { useEffect, useRef } from 'react';
import { setCursor } from '@guitar-lab/core';
import { player, sidePlayer } from '../audio/player';
import { useApp, useEditor } from '../app/store';
import { toggleSplit } from '../app/actions';
import { ScoreView } from './ScoreView';
import { tl } from '@guitar-lab/core';

type Engine = typeof player;

/** Position de lecture d'un volet : mesure en haut de l'écran et avancée dans sa ligne (0-1). */
function anchorOf(el: HTMLElement, eng: Engine, track: number, bars: number, horizontal: boolean): { bar: number; ratio: number } | null {
  const host = el.querySelector('.score-host');
  if (!host) return null;
  const off = horizontal
    ? host.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft
    : host.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
  const view = (horizontal ? el.scrollLeft : el.scrollTop) - off;
  for (let bi = 0; bi < bars; bi++) {
    const r = eng.barRect(track, bi);
    if (!r) continue;
    const start = horizontal ? r.x : r.top;
    const end = horizontal ? r.x + r.w : r.bottom;
    if (end > view) return { bar: bi, ratio: Math.max(0, Math.min(1, (view - start) / Math.max(1, end - start))) };
  }
  return null;
}

function scrollFor(el: HTMLElement, eng: Engine, track: number, a: { bar: number; ratio: number }, horizontal: boolean): number | null {
  const host = el.querySelector('.score-host');
  const r = eng.barRect(track, a.bar);
  if (!host || !r) return null;
  const off = horizontal
    ? host.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft
    : host.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
  const start = horizontal ? r.x : r.top;
  const end = horizontal ? r.x + r.w : r.bottom;
  return Math.max(0, off + start + a.ratio * (end - start));
}

function PaneHeader({ pane }: { pane: 0 | 1 }) {
  const split = useApp((s) => s.split);
  const tracks = useEditor().song.tracks;
  const current = Math.min(split.tracks[pane], tracks.length - 1);
  const choose = (ti: number) => {
    const app = useApp.getState();
    const next: [number, number] = [...split.tracks];
    next[pane] = ti;
    app.setSplit({ tracks: next, focus: pane });
    // Le curseur suit dans le volet choisi (sinon ce volet reprendrait la piste du curseur).
    app.nav((s) => setCursor(s, { track: ti, bar: Math.min(s.cursor.bar, s.song.masterBars.length - 1), beat: 0 }));
  };
  return (
    <div className="pane-head">
      <span className="pane-side">{pane === 0 ? tl('Gauche') : tl('Droite')}</span>
      <select value={current} onChange={(e) => choose(Number(e.target.value))} aria-label={tl('Piste du volet {0}', [pane === 0 ? tl('gauche') : tl('droit')])}>
        {tracks.map((t, i) => (
          <option key={t.id} value={i}>
            {t.name}
          </option>
        ))}
      </select>
      {pane === 0 && <span className="pane-note">{tl('lecture ici')}</span>}
      {pane === 1 && (
        <>
          <button
            type="button"
            className={`pane-sync${split.sync ? ' on' : ''}`}
            aria-pressed={split.sync}
            title={split.sync ? tl('Les deux volets défilent ensemble (cliquer pour les détacher)') : tl('Chaque volet défile seul (cliquer pour les synchroniser)')}
            onClick={() => useApp.getState().setSplit({ sync: !split.sync })}
          >
            {split.sync ? tl('🔗 Synchronisés') : tl('⛓️‍💥 Libres')}
          </button>
          <button type="button" className="pane-close" title={tl('Fermer l’écran partagé (Ctrl+\\)')} aria-label={tl('Fermer l’écran partagé')} onClick={toggleSplit}>
            ✕
          </button>
        </>
      )}
    </div>
  );
}

export function ScoreArea({ scrollRef }: { scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const split = useApp((s) => s.split);
  const layout = useApp((s) => s.layout);
  const editor = useEditor();
  const rightRef = useRef<HTMLDivElement>(null);
  const nTracks = editor.song.tracks.length;

  // Le volet où l'on travaille prend la piste choisie ailleurs (panneau des pistes, raccourcis).
  useEffect(() => {
    if (!split.on) return;
    const t = editor.cursor.track;
    const [l, r] = split.tracks;
    if (t === l || t === r) {
      const f = t === split.tracks[split.focus] ? split.focus : t === l ? 0 : 1;
      if (f !== split.focus) useApp.getState().setSplit({ focus: f });
      return;
    }
    const next: [number, number] = [l, r];
    next[split.focus] = t;
    useApp.getState().setSplit({ tracks: next });
  }, [editor.cursor.track, split]);

  // Pistes supprimées : les volets restent sur une piste existante.
  useEffect(() => {
    if (!split.on) return;
    const [l, r] = split.tracks;
    if (l >= nTracks || r >= nTracks) useApp.getState().setSplit({ tracks: [Math.min(l, nTracks - 1), Math.min(r, nTracks - 1)] });
  }, [nTracks, split]);

  // Défilement synchronisé : la mesure en haut d'un volet est mise en haut de l'autre.
  useEffect(() => {
    if (!split.on || !split.sync) return;
    const left = scrollRef.current;
    const right = rightRef.current;
    if (!left || !right) return;
    const horizontal = layout === 'horizontal';
    const quietUntil = new Map<HTMLElement, number>();
    let frame = 0;
    const follow = (src: HTMLElement, srcEng: Engine, srcTrack: number, dst: HTMLElement, dstEng: Engine, dstTrack: number) => {
      if (performance.now() < (quietUntil.get(src) ?? 0)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const bars = useApp.getState().history.present.song.masterBars.length;
        const a = anchorOf(src, srcEng, srcTrack, bars, horizontal);
        if (!a) return;
        const pos = scrollFor(dst, dstEng, dstTrack, a, horizontal);
        if (pos === null) return;
        quietUntil.set(dst, performance.now() + 150);
        if (horizontal) dst.scrollLeft = pos;
        else dst.scrollTop = pos;
      });
    };
    const [lt, rt] = split.tracks;
    const onLeft = () => follow(left, player, lt, right, sidePlayer, rt);
    const onRight = () => follow(right, sidePlayer, rt, left, player, lt);
    left.addEventListener('scroll', onLeft, { passive: true });
    right.addEventListener('scroll', onRight, { passive: true });
    // À l'ouverture, le volet droit se cale sur le gauche dès qu'il est dessiné. Ensuite, pas de
    // recalage à chaque modification : le volet où l'on écrit ne doit pas bouger tout seul.
    let aligned = false;
    const onRendered = () => {
      if (aligned) return;
      aligned = !!anchorOf(right, sidePlayer, rt, useApp.getState().history.present.song.masterBars.length, horizontal);
      onLeft();
    };
    window.addEventListener('guitarlab:rendered', onRendered);
    onLeft();
    return () => {
      cancelAnimationFrame(frame);
      left.removeEventListener('scroll', onLeft);
      right.removeEventListener('scroll', onRight);
      window.removeEventListener('guitarlab:rendered', onRendered);
    };
  }, [split.on, split.sync, split.tracks, layout, scrollRef]);

  const focus = (p: 0 | 1) => {
    const st = useApp.getState();
    if (st.split.on && st.split.focus !== p) st.setSplit({ focus: p });
  };

  return (
    <div className={`score-area${split.on ? ' split' : ''}`}>
      <section className={`score-pane${split.on && split.focus === 0 ? ' focused' : ''}`} onMouseDownCapture={() => focus(0)}>
        {split.on && <PaneHeader pane={0} />}
        <ScoreView scrollRef={scrollRef} pane={0} />
      </section>
      {split.on && (
        <section className={`score-pane${split.focus === 1 ? ' focused' : ''}`} onMouseDownCapture={() => focus(1)}>
          <PaneHeader pane={1} />
          <ScoreView scrollRef={rightRef} pane={1} />
        </section>
      )}
    </div>
  );
}
