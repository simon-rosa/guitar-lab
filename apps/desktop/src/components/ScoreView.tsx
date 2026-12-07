/**
 * Vue tablature / partition (alphaTab) avec le curseur d'édition par-dessus.
 * Un clic sur une corde de la tablature place le curseur sur cette corde et
 * ouvre le sélecteur de frette ; on peut aussi taper la frette au clavier.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { barFillInfo, commentsByBar, formatBeats, deleteBars, deleteBarInTrack, moveBars, insertBarAfter, insertBarBefore, insertBarInTrack, selectedBeats, setCursor } from '@guitar-lab/core';
import { BAR_START_ROOM, player, sidePlayer } from '../audio/player';
import { useApp, useEditor } from '../app/store';
import { FretPicker } from './FretPicker';
import { ContextMenu } from './ContextMenu';
import { FOCUS_COMMENT_EVENT } from './CommentsPanel';
import { tl } from '@guitar-lab/core';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Largeur de la barre de saisie des cases (25 cases + nom de la corde). */
const PICKER_WIDTH = 760;
/** Hauteur de la barre de cases (une ligne de boutons). */
const PICKER_HEIGHT = 64;

const tracksKeyOf = (t: number[]) => t.join(',');


/**
 * `pane` : 0 = volet principal (lecture, curseur de lecture d'alphaTab), 1 = volet droit de
 * l'écran partagé (dessin seul). Les deux éditent le même morceau.
 */
export function ScoreView({ scrollRef, pane = 0 }: { scrollRef: React.RefObject<HTMLDivElement | null>; pane?: 0 | 1 }) {
  const engine = pane === 1 ? sidePlayer : player;
  const hostRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const editor = useEditor();
  // Mesures avec des commentaires non résolus (bulle 💬 au-dessus de la mesure).
  const commented = useMemo(() => {
    const m = new Map<number, NonNullable<typeof editor.song.comments>>();
    commentsByBar(editor.song).forEach((list, bar) => {
      const open = list.filter((c) => !c.resolved);
      if (open.length) m.set(bar, open);
    });
    return m;
  }, [editor.song]);
  const zoom = useApp((s) => s.zoom);
  const layout = useApp((s) => s.layout);
  const theme = useApp((s) => s.theme);
  const showLongBars = useApp((s) => s.showLongBars);
  const notation = useApp((s) => s.notation);
  const showAll = useApp((s) => s.showAllTracks);
  const renderError = useApp((s) => s.renderError);
  const pickerOpen = useApp((s) => s.picker);
  const [cursorRect, setCursorRect] = useState<{ beat: Rect; note?: Rect; stringY?: number; sel: Rect[] } | null>(null);
  const [renderTick, setRenderTick] = useState(0);
  const [badBars, setBadBars] = useState<Array<Rect & { key: string; label: string; title: string; over: boolean; labelTop: number }>>([]);
  const [barRects, setBarRects] = useState<Array<Rect & { bar: number; top: number; bottom: number; staffY: number; staffH: number; lines: number }>>([]);

  // Montage d'alphaTab.
  useEffect(() => {
    if (!hostRef.current || !scrollRef.current) return;
    engine.mount(hostRef.current, scrollRef.current);
    const onRendered = () => setRenderTick((t) => t + 1);
    window.addEventListener('guitarlab:rendered', onRendered);
    return () => {
      window.removeEventListener('guitarlab:rendered', onRendered);
      engine.destroy();
    };
  }, [scrollRef, engine]);

  // Pistes affichées : celle du volet en écran partagé, sinon toutes (conducteur) ou celle du curseur.
  const split = useApp((s) => s.split);
  const nTracks = editor.song.tracks.length;
  const tracks = split.on
    ? [Math.max(0, Math.min(nTracks - 1, split.tracks[pane]))]
    : showAll
      ? editor.song.tracks.map((_, i) => i)
      : [editor.cursor.track];
  // Le curseur d'édition est dans ce volet (en écran partagé, seulement s'il y travaille).
  const cursorHere = tracks.includes(editor.cursor.track) && (!split.on || split.focus === pane || split.tracks[0] !== split.tracks[1]);
  const playingBeat = useApp((s) => (pane === 1 && s.player.playing ? s.player.playingBeat : null));

  // Rendu à chaque modification (regroupé par frame).
  const tracksKey = tracks.join(',');
  useEffect(() => {
    const id = requestAnimationFrame(() =>
      engine.render(editor.song, { tracks: tracksKey.split(',').map(Number), zoom, layout, dark: theme !== 'light', theme, notation }),
    );
    return () => cancelAnimationFrame(id);
  }, [editor.song, tracksKey, zoom, layout, theme, notation, engine]);

  // Position du curseur et de la sélection.
  useLayoutEffect(() => {
    const b = cursorHere ? engine.cursorBounds(editor.cursor) : null;
    if (!b) return setCursorRect(null);
    const sel: Rect[] = [];
    if (editor.anchor) {
      for (const r of selectedBeats(editor)) {
        const bb = engine.cursorBounds({ ...editor.cursor, bar: r.bar, beat: r.beat });
        if (bb) sel.push(bb.beat);
      }
    }
    setCursorRect({ beat: b.beat, note: b.note, stringY: b.stringY, sel });
  }, [editor, renderTick, cursorHere, engine]);

  // Volet droit pendant la lecture : la mesure jouée est surlignée (le curseur animé d'alphaTab
  // n'existe que dans le volet principal), et reste visible si les volets ne sont pas synchronisés.
  const [playRect, setPlayRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    if (!playingBeat) return setPlayRect(null);
    const r = engine.barRect(tracks[0], playingBeat.bar);
    setPlayRect(r ? { x: r.x, y: r.top, w: r.w, h: r.bottom - r.top } : null);
    const el = scrollRef.current;
    if (r && el && !split.sync && (r.top < el.scrollTop || r.bottom > el.scrollTop + el.clientHeight)) el.scrollTo({ top: Math.max(0, r.top - 40), behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingBeat?.bar, tracksKeyOf(tracks), renderTick]);

  // Mesures incomplètes : en rouge. Mesures plus longues que leur signature : simple repère
  // (elles sont jouées en entier), masquable dans le menu Affichage.
  useLayoutEffect(() => {
    const out: Array<Rect & { key: string; label: string; title: string; over: boolean; labelTop: number }> = [];
    for (const ti of tracksKey.split(',').map(Number)) {
      const t = editor.song.tracks[ti];
      if (!t) continue;
      editor.song.masterBars.forEach((mb, bi) => {
        const info = barFillInfo(t.bars[bi], mb);
        if (info.status !== 'incomplete' && info.status !== 'overfull') return;
        if (info.status === 'overfull' && !showLongBars) return;
        const r = engine.barRect(ti, bi);
        // « 3½ / 4 temps » : ce que contiennent les notes, sur ce que demande la signature.
        // Mesure étroite : forme courte (« 1/4 »), pour ne pas passer sous la poignée ⠿.
        const label = r && r.w < 130 ? `${formatBeats(info.used)}/${info.total}` : info.text;
        const over = info.status === 'overfull';
        const title = over
          ? tl('{0} : jouée en entier, la mesure suivante attend. Clic droit pour la passer en une autre signature ou reporter le surplus.', [info.text])
          : `${info.text} · ${info.detail}`;
        if (r) out.push({ ...r, labelTop: r.top - 22, key: `${ti}-${bi}`, over, label, title });
      });
    }
    setBadBars(out);
  }, [editor.song, tracksKey, renderTick, showLongBars]);

  // Position de chaque mesure (sur la première piste affichée) pour ses boutons + / −.
  useLayoutEffect(() => {
    const ti = Number(tracksKey.split(',')[0]);
    const out: Array<Rect & { bar: number; top: number; bottom: number; staffY: number; staffH: number; lines: number }> = [];
    editor.song.masterBars.forEach((_, bi) => {
      const r = engine.barRect(ti, bi);
      if (r) out.push({ ...r, bar: bi });
    });
    setBarRects(out);
  }, [editor.song, tracksKey, renderTick]);

  // Menu des boutons + et − : dans toutes les pistes ou dans la piste affichée seulement.
  const [addMenu, setAddMenu] = useState<{ kind: 'add' | 'del'; bar: number; left: number; top: number } | null>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!addMenu) return;
    addMenuRef.current?.querySelector('button')?.focus();
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      if (e.type === 'mousedown' && addMenuRef.current?.contains(e.target as Node)) return;
      setAddMenu(null);
    };
    document.addEventListener('mousedown', close, true);
    document.addEventListener('keydown', close, true);
    return () => {
      document.removeEventListener('mousedown', close, true);
      document.removeEventListener('keydown', close, true);
    };
  }, [addMenu]);

  /** Ajoute une mesure vide après ou avant la mesure `bar`, dans toutes les pistes ou dans la piste du volet. */
  const addBar = (bar: number, where: 'all' | 'track', side: 'after' | 'before' = 'after') => {
    const app = useApp.getState();
    app.setPicker(false);
    setAddMenu(null);
    const track = Number(tracksKey.split(',')[0]);
    // Index de la nouvelle mesure ; « avant la mesure N » = « après la mesure N-1 » (−1 : tout au début).
    const at = side === 'after' ? bar + 1 : bar;
    const pos = side === 'after' ? tl('après la mesure {0}', [bar + 1]) : tl('avant la mesure {0}', [bar + 1]);
    if (where === 'all') {
      // Toutes les pistes : une mesure vide s'insère partout, la suite se décale partout.
      app.edit((st) => setCursor(side === 'after' ? insertBarAfter(st, bar) : insertBarBefore(st, bar), { track, bar: at, beat: 0 }));
      app.notify(tl('Mesure ajoutée {0} dans toutes les pistes. Ctrl+Z pour annuler.', [pos]));
    } else {
      // Dans la piste affichée seulement : ses mesures suivantes se décalent, les autres pistes
      // ne bougent pas (elles reçoivent une mesure vide à la fin).
      app.edit((st) => setCursor(insertBarInTrack(st, track, at - 1), { track, bar: at, beat: 0 }));
      const name = app.history.present.song.tracks[track]?.name ?? tl('cette piste');
      app.notify(tl('Mesure ajoutée {0} dans « {1} » seulement. Ctrl+Z pour annuler.', [pos, name]));
    }
  };
  const removeBar = (bar: number, where: 'all' | 'track') => {
    const app = useApp.getState();
    app.setPicker(false);
    setAddMenu(null);
    if (where === 'all') {
      const last = app.history.present.song.masterBars.length === 1;
      app.edit((st) => deleteBars(st, bar));
      app.notify(last ? tl('Mesure vidée (il en faut au moins une). Ctrl+Z pour annuler.') : tl('Mesure {0} supprimée dans toutes les pistes. Ctrl+Z pour annuler.', [bar + 1]));
    } else {
      // Dans la piste affichée seulement : ses mesures suivantes reculent, les autres pistes ne bougent pas.
      const track = Number(tracksKey.split(',')[0]);
      app.edit((st) => setCursor(deleteBarInTrack(st, track, bar), { track, bar: Math.min(bar, st.song.masterBars.length - 1), beat: 0 }));
      const name = app.history.present.song.tracks[track]?.name ?? tl('cette piste');
      app.notify(tl('Mesure {0} supprimée dans « {1} » seulement. Ctrl+Z pour annuler.', [bar + 1, name]));
    }
  };

  // Glisser-déposer de mesures par leur poignée ⠿ (en haut à droite de chaque mesure).
  const [barDrag, setBarDrag] = useState<{ from: number; to: number; dest: number | null } | null>(null);
  const barRectsRef = useRef(barRects);
  barRectsRef.current = barRects;
  const barDragRef = useRef(barDrag);
  const updateBarDrag = (d: typeof barDrag) => {
    barDragRef.current = d;
    setBarDrag(d);
  };

  const startBarDrag = (e: React.MouseEvent, bar: number) => {
    e.preventDefault();
    e.stopPropagation();
    const app = useApp.getState();
    app.setPicker(false);
    const s = app.history.present;
    // La poignée d'une mesure sélectionnée emporte toute la sélection.
    let from = bar;
    let to = bar;
    if (s.anchor) {
      const lo = Math.min(s.anchor.bar, s.cursor.bar);
      const hi = Math.max(s.anchor.bar, s.cursor.bar);
      if (bar >= lo && bar <= hi) [from, to] = [lo, hi];
    }
    updateBarDrag({ from, to, dest: null });
    const host = hostRef.current!;
    const onMove = (ev: MouseEvent) => {
      const hr = host.getBoundingClientRect();
      const x = ev.clientX - hr.left;
      const y = ev.clientY - hr.top;
      const r = barRectsRef.current.find((b) => x >= b.x && x <= b.x + b.w && y >= b.top - 30 && y <= b.bottom + 16);
      if (!r) return;
      const d = barDragRef.current;
      const dest = x > r.x + r.w / 2 ? r.bar + 1 : r.bar;
      if (d && d.dest !== dest) updateBarDrag({ ...d, dest });
    };
    const finish = (commit: boolean) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKey, true);
      const d = barDragRef.current;
      updateBarDrag(null);
      if (commit && d && d.dest !== null && (d.dest < d.from || d.dest > d.to + 1)) {
        const st = useApp.getState();
        const count = d.to - d.from + 1;
        const newStart = d.dest > d.to ? d.dest - count : d.dest;
        st.edit((x) => moveBars(x, d.from, d.to, d.dest!));
        st.notify(
          count === 1
            ? tl('Mesure {0} déplacée en position {1}. Ctrl+Z pour annuler.', [d.from + 1, newStart + 1])
            : tl('Mesures {0} à {1} déplacées en position {2}. Ctrl+Z pour annuler.', [d.from + 1, d.to + 1, newStart + 1]),
        );
      }
    };
    const onUp = () => finish(true);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        finish(false);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKey, true);
  };

  // Repère d'insertion pendant le glisser : trait vertical à la frontière visée.
  const dropMarker = (() => {
    if (!barDrag || barDrag.dest === null) return null;
    const { dest, from, to } = barDrag;
    if (dest >= from && dest <= to + 1) return null;
    const at = barRects.find((b) => b.bar === dest);
    const last = barRects[barRects.length - 1];
    if (at) return { x: at.x, top: at.top, h: at.bottom - at.top };
    if (last && dest === last.bar + 1) return { x: last.x + last.w, top: last.top, h: last.bottom - last.top };
    return null;
  })();

  // Garder le curseur (et le sélecteur) visibles.
  // Bouton de la souris enfoncé sur la partition : pas de défilement automatique (il ferait
  // glisser la partition sous la souris pendant une sélection au glisser).
  const pressRef = useRef(false);
  const pickerAboveRef = useRef(false);
  const [pressTick, setPressTick] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !cursorRect || pressRef.current) return;
    const { y, h, x, w } = cursorRect.beat;
    const top = el.scrollTop;
    const view = el.clientHeight;
    let target = top;
    // Au-dessus de la mesure : de la place pour son compte de temps (« 3½ / 4 temps »).
    if (y - 48 < top) target = Math.max(0, y - 90);
    else {
      // Bas de ce qui doit être visible : la portée, ou le bas du sélecteur s'il est ouvert.
      const pickerH = wrapRef.current?.querySelector('.fret-picker')?.getBoundingClientRect().height ?? 70;
      // Barre de cases au-dessus de la portée (pas de place dessous) : seule la portée compte.
      const bottom = pickerOpen && !pickerAboveRef.current ? y + h + 24 + pickerH + 12 : y + h + 20;
      if (bottom > top + view) target = Math.min(y - 20, bottom - view);
    }
    if (Math.abs(target - top) > 2) el.scrollTo({ top: target, behavior: 'smooth' });
    if (x < el.scrollLeft || x + w > el.scrollLeft + el.clientWidth) el.scrollTo({ left: Math.max(0, x - 120), behavior: 'smooth' });
  }, [cursorRect, scrollRef, pickerOpen, pressTick]);

  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  // Clic droit : place le curseur sur la note visée (sauf dans une sélection) et ouvre le menu.
  const onContextMenu = (e: React.MouseEvent) => {
    if (!hostRef.current) return;
    e.preventDefault();
    const r = hostRef.current.getBoundingClientRect();
    const st = useApp.getState();
    const hit = engine.hitTest(e.clientX - r.left, e.clientY - r.top, st.history.present.song);
    if (!hit) return setMenu(null);
    const s = st.history.present;
    const inSelection = !!s.anchor && hit.track === s.cursor.track && selectedBeats(s).some((b) => b.bar === hit.bar && b.beat === hit.beat);
    if (!inSelection) st.nav((x) => setCursor(x, { ...hit, string: hit.string ?? x.cursor.string }));
    st.setPicker(false);
    setMenu({ x: e.clientX, y: e.clientY });
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || !hostRef.current) return;
    const host = hostRef.current;
    const r = host.getBoundingClientRect();
    const st = useApp.getState();
    const song = st.history.present.song;
    const hit = engine.hitTest(e.clientX - r.left, e.clientY - r.top, song);
    if (!hit) {
      st.setPicker(false);
      return;
    }
    pressRef.current = true;
    st.nav((s) => setCursor(s, { ...hit, string: hit.string ?? s.cursor.string }, e.shiftKey));
    // Pendant la lecture, un clic sur une note y fait sauter la lecture, sans l'arrêter.
    if (player.isPlayingNow() && !e.shiftKey) {
      st.setPicker(false);
      player.seekTo({ ...st.history.present.cursor, ...hit });
      pressRef.current = false;
      return;
    }
    const drums = song.tracks[hit.track]?.kind === 'drums';
    // Le sélecteur s'ouvre quand on vise une corde de la tablature (ou la batterie), selon le réglage :
    // au clic, au double-clic (voir onDoubleClick), ou jamais (saisie au clavier et au manche).
    // Il s'ouvre au relâchement d'un vrai clic : ouvert dès l'appui, il faisait défiler la partition
    // et la sélection au glisser partait dans le vide.
    const wantPicker = st.pickerMode === 'click' && !e.shiftKey && (hit.string !== undefined || drums);
    st.setPicker(false);

    // Glisser la souris : sélectionne les temps (et mesures) parcourus, dans la même piste.
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let lastKey = `${hit.bar}:${hit.beat}`;
    const onMove = (ev: MouseEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 6) return;
      if (!moved) {
        moved = true;
        setDragging(true);
        useApp.getState().setPicker(false);
      }
      const rr = host.getBoundingClientRect();
      const h2 = engine.hitTest(ev.clientX - rr.left, ev.clientY - rr.top, useApp.getState().history.present.song);
      if (!h2 || h2.track !== hit.track) return;
      const key = `${h2.bar}:${h2.beat}`;
      if (key === lastKey) return;
      lastKey = key;
      useApp.getState().nav((s) => setCursor(s, { bar: h2.bar, beat: h2.beat }, true));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (moved) setDragging(false);
      else if (wantPicker) useApp.getState().setPicker(true);
      // Relâché : on peut de nouveau suivre le curseur à l'écran.
      pressRef.current = false;
      setPressTick((t) => t + 1);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    const st = useApp.getState();
    if (st.pickerMode !== 'double' || !hostRef.current) return;
    const r = hostRef.current.getBoundingClientRect();
    const hit = engine.hitTest(e.clientX - r.left, e.clientY - r.top, st.history.present.song);
    if (hit && (hit.string !== undefined || st.history.present.song.tracks[hit.track]?.kind === 'drums')) st.setPicker(true);
  };

  const pickerPos = (() => {
    if (!cursorRect) return null;
    const wrapW = wrapRef.current?.clientWidth ?? 1000;
    const width = Math.min(PICKER_WIDTH, wrapW - 16);
    // Sous toute la portée : la barre ne cache jamais les cordes de la mesure. S'il n'y a pas la
    // place sous la portée dans la zone visible, au-dessus : la partition ne défile pas pour elle.
    const el = scrollRef.current;
    const below = cursorRect.beat.y + cursorRect.beat.h + 14;
    const above = cursorRect.beat.y - PICKER_HEIGHT - 10;
    const flip = !!el && below + PICKER_HEIGHT > el.scrollTop + el.clientHeight && above >= el.scrollTop;
    return {
      left: Math.max(8, Math.min(wrapW - width - 8, cursorRect.beat.x - 60)),
      top: flip ? above : below,
      above: flip,
      maxWidth: wrapW - 16,
    };
  })();

  pickerAboveRef.current = !!pickerPos?.above;

  const isEmpty = editor.song.tracks.every((t) => t.bars.every((b) => b.voices.every((v) => v.beats.every((x) => x.notes.length === 0))));

  return (
    <div className="score-scroll" ref={scrollRef}>
      {renderError && pane === 0 && (
        <div className="render-error" role="alert">
          <strong>{tl('Le rendu a échoué.')}</strong> {' '}{tl('Le document est intact ; annulez la dernière action (Ctrl+Z) ou signalez ce message :')}<pre>{renderError}</pre>
        </div>
      )}
      {isEmpty && !pickerOpen && pane === 0 && (
        <div className="empty-hint" role="note">
          <strong>{tl('Pour commencer :')}</strong> {' '}{tl('cliquez sur une corde de la tablature, puis choisissez la frette. Vous pouvez aussi taper la frette au clavier (0 à 24).')}</div>
      )}
      <div className={`score-wrap${dragging ? ' dragging' : ''}`} ref={wrapRef} onMouseDown={onMouseDown} onDoubleClick={onDoubleClick} onContextMenu={onContextMenu}>
        <div ref={hostRef} className="score-host" />
        <div className="bar-status-layer" aria-hidden>
          {badBars.map((b) => (
            <div key={b.key}>
              <div className={`bar-bad${b.over ? ' over' : ''}`} style={{ left: b.x, top: b.y - 4, width: b.w, height: b.h + 8 }} />
              <span className="bar-bad-label" style={{ left: b.x + 4, top: b.labelTop, maxWidth: b.w - 30 }} title={b.title}>
                {b.label}
              </span>
            </div>
          ))}
        </div>
        {/* Dans la tablature, au début de chaque mesure : + dans l'espace entre les deux premières
            lignes, − dans l'espace entre les deux dernières. Même place pour toutes les mesures. */}
        <div className="bar-tools-layer" onMouseDown={(e) => e.stopPropagation()}>
          {addMenu && (
            <div ref={addMenuRef} className="bar-add-menu" role="menu" style={{ left: addMenu.left, top: addMenu.top }}>
              {(() => {
                const name = editor.song.tracks[Number(tracksKey.split(',')[0])]?.name;
                const add = addMenu.kind === 'add';
                const multi = editor.song.tracks.length > 1;
                const n = addMenu.bar + 1;
                if (add) {
                  const group = (side: 'after' | 'before', label: string) => (
                    <div className="bar-add-group" role="group" aria-label={label}>
                      <div className="bar-add-sub">{label}</div>
                      <button type="button" role="menuitem" onClick={() => addBar(addMenu.bar, 'all', side)}>
                        <strong>{multi ? tl('Dans toutes les pistes') : label}</strong>
                        <span>{tl('tout le morceau se décale')}</span>
                      </button>
                      {multi && (
                        <button type="button" role="menuitem" onClick={() => addBar(addMenu.bar, 'track', side)}>
                          <strong>{tl('Dans « {0} » seulement', [name])}</strong>
                          <span>{tl('les autres pistes ne bougent pas')}</span>
                        </button>
                      )}
                    </div>
                  );
                  return (
                    <>
                      <div className="bar-add-title">{tl('Ajouter une mesure vide')}</div>
                      {group('after', tl('Après la mesure {0}', [n]))}
                      {group('before', tl('Avant la mesure {0}', [n]))}
                    </>
                  );
                }
                return (
                  <>
                    <div className="bar-add-title">{tl('Supprimer la mesure {0}', [n])}</div>
                    <button type="button" role="menuitem" onClick={() => removeBar(addMenu.bar, 'all')}>
                      <strong>{tl('Dans toutes les pistes')}</strong>
                      <span>{tl('tout le morceau recule d’une mesure')}</span>
                    </button>
                    <button type="button" role="menuitem" onClick={() => removeBar(addMenu.bar, 'track')}>
                      <strong>{tl('Dans « {0} » seulement', [name])}</strong>
                      <span>{tl('les autres pistes ne bougent pas')}</span>
                    </button>
                  </>
                );
              })()}
            </div>
          )}
          {barRects.map((r) => {
            const space = r.staffH / Math.max(1, r.lines - 1);
            // Entre la barre de mesure et le premier chiffre de la mesure.
            const size = Math.floor(Math.min(space * 0.8, (BAR_START_ROOM - 3) * zoom));
            const left = r.x + 2 * zoom;
            return (
              <div key={r.bar}>
                <button
                  type="button"
                  className="bar-tool add"
                  style={{ left, top: r.staffY + space / 2 - size / 2, width: size, height: size, fontSize: Math.round(size * 1.25) }}
                  title={tl('Ajouter une mesure vide avant ou après la mesure {0}', [r.bar + 1])}
                  aria-label={tl('Ajouter une mesure avant ou après la mesure {0}', [r.bar + 1])}
                  aria-haspopup="menu"
                  onClick={() =>
                    setAddMenu((m) => (m?.bar === r.bar && m.kind === 'add' ? null : { kind: 'add', bar: r.bar, left, top: r.staffY + space / 2 + size / 2 + 4 }))
                  }
                >
                  +
                </button>
                <button
                  type="button"
                  className="bar-tool"
                  style={{ left, top: r.staffY + r.staffH - space / 2 - size / 2, width: size, height: size, fontSize: Math.round(size * 1.25) }}
                  title={tl('Supprimer la mesure {0}', [r.bar + 1])}
                  aria-label={tl('Supprimer la mesure {0}', [r.bar + 1])}
                  aria-haspopup={editor.song.tracks.length > 1 ? 'menu' : undefined}
                  onClick={() => {
                    if (editor.song.tracks.length <= 1) removeBar(r.bar, 'all');
                    else
                      setAddMenu((m) =>
                        m?.bar === r.bar && m.kind === 'del' ? null : { kind: 'del', bar: r.bar, left, top: r.staffY + r.staffH - space / 2 + size / 2 + 4 },
                      );
                  }}
                >
                  −
                </button>
                {commented.get(r.bar) && (
                  <button
                    type="button"
                    className="bar-comment"
                    style={{ left: r.x + r.w - 50, top: r.top - 21 }}
                    title={commented.get(r.bar)!.map((c) => `${c.author} : ${c.text}`).join('\n')}
                    aria-label={tl('{0} commentaire(s) sur la mesure {1}', [commented.get(r.bar)!.length, r.bar + 1])}
                    onClick={() => window.dispatchEvent(new CustomEvent(FOCUS_COMMENT_EVENT, { detail: { bar: r.bar } }))}
                  >
                    💬{commented.get(r.bar)!.length > 1 ? commented.get(r.bar)!.length : ''}
                  </button>
                )}
                <button
                  type="button"
                  className={`bar-grip${barDrag && r.bar >= barDrag.from && r.bar <= barDrag.to ? ' dragging' : ''}`}
                  style={{ left: r.x + r.w - 22, top: r.top - 21 }}
                  title={tl('Glisser pour déplacer la mesure {0} (ou les mesures sélectionnées)', [r.bar + 1])}
                  aria-label={tl('Déplacer la mesure {0}', [r.bar + 1])}
                  onMouseDown={(e) => startBarDrag(e, r.bar)}
                >
                  ⠿
                </button>
              </div>
            );
          })}
          {barDrag &&
            barRects
              .filter((r) => r.bar >= barDrag.from && r.bar <= barDrag.to)
              .map((r) => <div key={`m${r.bar}`} className="bar-moving" style={{ left: r.x, top: r.top, width: r.w, height: r.bottom - r.top }} />)}
          {dropMarker && <div className="bar-drop" style={{ left: dropMarker.x - 2, top: dropMarker.top - 6, height: dropMarker.h + 12 }} />}
        </div>
        {cursorRect && (
          <div className="cursor-layer" aria-hidden>
            {cursorRect.sel.map((r, i) => (
              <div key={i} className="selection-box" style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
            ))}
            <div className="beat-cursor" style={{ left: cursorRect.beat.x - 2, top: cursorRect.beat.y, width: cursorRect.beat.w + 4, height: cursorRect.beat.h }} />
            {cursorRect.stringY !== undefined && (
              <div className="string-mark" style={{ left: cursorRect.beat.x - 4, top: cursorRect.stringY - 12, width: Math.max(26, cursorRect.beat.w + 8) }} />
            )}
          </div>
        )}
        {playRect && <div className="play-bar" aria-hidden style={{ left: playRect.x, top: playRect.y, width: playRect.w, height: playRect.h }} />}
        {pickerOpen && pickerPos && cursorHere && (!split.on || split.focus === pane) && <FretPicker left={pickerPos.left} top={pickerPos.top} maxWidth={pickerPos.maxWidth} />}
        {menu && <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(null)} />}
      </div>
    </div>
  );
}
