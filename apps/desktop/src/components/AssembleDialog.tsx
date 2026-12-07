/**
 * Assembler le morceau ouvert avec un autre : l'un puis l'autre, les deux en même temps,
 * ou bloc par bloc comme un « rebase interactif » (garder, retirer, réordonner, superposer).
 * Les pistes se routent une à une. Le calcul est dans packages/core/src/assemble.ts.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  assembleSongs,
  GM_PROGRAMS,
  presetBlocks,
  presetRoutes,
  replaceSong,
  splitBlocks,
  tempoAtBars,
  uid,
  type AssembleBlock,
  type AssembleOptions,
  type Song,
  type SongKey,
  type Track,
  type TrackRoute,
} from '@guitar-lab/core';
import { listLibrary, loadFromLibrary, saveToLibrary, type LibraryEntry } from '../app/library';
import { OPEN_FILTERS, openFromLibrary, readableError, songFromFile } from '../app/files';
import { openFile } from '../app/platform';
import { getEditor, useApp } from '../app/store';
import { Modal } from './Modal';
import { tl } from '@guitar-lab/core';

type Mode = 'a-then-b' | 'b-then-a' | 'together' | 'custom';
type Split = 'sections' | 4 | 8 | 'whole';

const ACTION_LABEL: Record<AssembleBlock['action'], string> = {
  pick: tl('Garder à la suite'),
  together: tl('En même temps que le bloc gardé d’avant'),
  drop: tl('Retirer'),
};

const trackLabel = (t: Track) => `${t.name}${t.kind !== 'drums' ? ` · ${t.tuning.length} c.` : ''}${GM_PROGRAMS[t.program] && t.kind !== 'drums' ? ` · ${GM_PROGRAMS[t.program]}` : ''}`;

export function AssembleDialog() {
  const libraryId = useApp((s) => s.libraryId);
  const a = getEditor().song;
  const nameA = a.meta.title || tl('Morceau ouvert');
  const [entries, setEntries] = useState<LibraryEntry[]>([]);
  const [other, setOther] = useState<{ song: Song; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('a-then-b');
  const [offset, setOffset] = useState(0);
  const [splitA, setSplitA] = useState<Split>('sections');
  const [splitB, setSplitB] = useState<Split>('sections');
  const [custom, setCustom] = useState<AssembleBlock[]>([]);
  const [routesA, setRoutesA] = useState<TrackRoute[]>([]);
  const [routesB, setRoutesB] = useState<TrackRoute[]>([]);
  const [opts, setOpts] = useState({ keepPitch: true, sectionMarkers: true, stripDirections: true, collision: 'voice' as AssembleOptions['collision'] });
  const [asNew, setAsNew] = useState(false);

  useEffect(() => {
    void listLibrary().then((l) => setEntries(l.filter((e) => e.id !== libraryId)));
  }, [libraryId]);

  const b = other?.song ?? null;
  const nameB = other?.name ?? tl('Autre morceau');

  const choose = (song: Song, name: string) => {
    setOther({ song, name });
    setError(null);
    const r = presetRoutes(a, song, 'separate');
    setRoutesA(r.routesA);
    setRoutesB(r.routesB);
    setCustom([...splitBlocks(a, 'A', splitA, nameA), ...splitBlocks(song, 'B', splitB, song.meta.title || name)]);
  };

  const pickLibrary = async (id: string) => {
    const song = await loadFromLibrary(id);
    if (song) choose(song, song.meta.title || tl('Sans titre'));
  };

  const pickFile = async () => {
    const f = await openFile(OPEN_FILTERS);
    if (!f) return;
    try {
      const song = songFromFile(f.name, f.bytes);
      choose(song, song.meta.title || f.name);
    } catch (e) {
      setError(tl('Impossible de lire {0} : {1}.', [f.name, readableError(e)]));
    }
  };

  const resetCustom = (sa: Split = splitA, sb: Split = splitB) => b && setCustom([...splitBlocks(a, 'A', sa, nameA), ...splitBlocks(b, 'B', sb, nameB)]);

  const blocks = useMemo(() => {
    if (!b) return [];
    return mode === 'custom' ? custom : presetBlocks(a, b, mode, { a: nameA, b: nameB }, offset);
  }, [a, b, mode, custom, offset, nameA, nameB]);

  const report = useMemo(() => {
    if (!b) return null;
    try {
      return assembleSongs(a, b, { blocks, routesA, routesB, ...opts });
    } catch (e) {
      return { error: (e as Error).message } as const;
    }
  }, [a, b, blocks, routesA, routesB, opts]);

  // ---------------------------------------------------------------- pistes

  const setRoute = (song: SongKey, i: number, r: TrackRoute) => {
    const nextA = [...routesA];
    const nextB = [...routesB];
    (song === 'A' ? nextA : nextB)[i] = r;
    // Une piste qui n'est plus gardée ne peut plus recevoir d'autres pistes : elles redeviennent à part.
    const fix = (list: TrackRoute[]) =>
      list.map((x) => (x.to === 'merge' && ((x.song === 'A' ? nextA : nextB)[x.track]?.to ?? 'keep') !== 'keep' ? ({ to: 'keep' } as TrackRoute) : x));
    setRoutesA(fix(nextA));
    setRoutesB(fix(nextB));
  };

  const preset = (m: 'separate' | 'into-a' | 'into-b') => {
    if (!b) return;
    const r = presetRoutes(a, b, m);
    setRoutesA(r.routesA);
    setRoutesB(r.routesB);
  };

  const routeValue = (r: TrackRoute) => (r.to === 'merge' ? `merge:${r.song}:${r.track}` : r.to);
  const parseRoute = (v: string): TrackRoute => {
    if (v === 'keep' || v === 'ignore') return { to: v };
    const [, song, track] = v.split(':');
    return { to: 'merge', song: song as SongKey, track: Number(track) };
  };

  const routeRow = (song: SongKey, t: Track, i: number) => {
    const r = (song === 'A' ? routesA : routesB)[i] ?? { to: 'keep' };
    const otherKey: SongKey = song === 'A' ? 'B' : 'A';
    const otherSong = song === 'A' ? b! : a;
    const otherRoutes = song === 'A' ? routesB : routesA;
    return (
      <tr key={`${song}${i}`}>
        <td>
          <span className={`song-badge ${song}`}>{song === 'A' ? tl('Ouvert') : tl('Ajouté')}</span> {trackLabel(t)}
        </td>
        <td>
          <select value={routeValue(r)} onChange={(e) => setRoute(song, i, parseRoute(e.target.value))} aria-label={tl('Destination de la piste {0}', [t.name])}>
            <option value="keep">{tl('Piste à part')}</option>
            {otherSong.tracks.map((o, j) =>
              (otherRoutes[j]?.to ?? 'keep') === 'keep' && (o.kind === 'drums') === (t.kind === 'drums') ? (
                <option key={j} value={`merge:${otherKey}:${j}`}>{tl('Dans « {0} » ({1})', [o.name, otherKey === 'A' ? nameA : nameB])}</option>
              ) : null,
            )}
            <option value="ignore">{tl('Ne pas reprendre')}</option>
          </select>
        </td>
      </tr>
    );
  };

  // ---------------------------------------------------------------- blocs

  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= custom.length) return;
    const next = [...custom];
    [next[i], next[j]] = [next[j], next[i]];
    setCustom(next);
  };
  const patch = (i: number, p: Partial<AssembleBlock>) => setCustom(custom.map((x, k) => (k === i ? { ...x, ...p } : x)));

  const apply = async () => {
    if (!report || 'error' in report) return;
    const song = report.song;
    if (asNew) {
      song.meta.title = `${nameA} + ${nameB}`;
      const id = await saveToLibrary(song, null);
      useApp.getState().openDialog(null);
      await openFromLibrary(id);
      useApp.getState().notify(tl('Nouveau morceau « {0} » créé ({1} mesures, {2} pistes).', [song.meta.title, report.bars, report.tracks]));
      return;
    }
    useApp.getState().edit((st) => replaceSong(st, song));
    useApp.getState().openDialog(null);
    useApp.getState().notify(tl('Morceaux assemblés : {0} mesures, {1} pistes. Ctrl+Z pour annuler.', [report.bars, report.tracks]));
  };

  const tempoB = b ? tempoAtBars(b)[0] ?? b.tempo : 0;
  const ok = report && !('error' in report);

  return (
    <Modal
      title={tl('Assembler avec un autre morceau')}
      wide
      footer={
        <>
          <label className="check">
            <input type="checkbox" checked={asNew} onChange={(e) => setAsNew(e.target.checked)} /> {' '}{tl('Dans un nouveau morceau (celui-ci ne change pas)')}</label>
          <button type="button" className="ghost" onClick={() => useApp.getState().openDialog(null)}>{tl('Annuler')}</button>
          <button type="button" className="primary" disabled={!ok} onClick={() => void apply()}>{tl('Assembler')}</button>
        </>
      }
    >
      <div className="assemble">
        <section>
          <h3>{tl('1. Morceau à ajouter à « {0} »', [nameA])}</h3>
          <div className="assemble-source">
            <select value="" onChange={(e) => e.target.value && void pickLibrary(e.target.value)} aria-label={tl('Choisir dans Mes morceaux')}>
              <option value="">{tl('Choisir dans Mes morceaux…')}</option>
              {entries.map((e) => (
                <option key={e.id} value={e.id}>{tl('{0}{1} ({2} mesures)', [e.title, e.artist ? ` — ${e.artist}` : '', e.bars])}</option>
              ))}
            </select>
            <button type="button" onClick={() => void pickFile()}>{tl('Importer un fichier… (Guitar Pro, .glab…)')}</button>
          </div>
          {error && <p className="error">{error}</p>}
          {b && (
            <p className="hint">
              <span className="song-badge B">{tl('Ajouté')}</span> « {nameB} » : {tl('{0} mesures, {1} piste(s), {2} BPM ·', [b.masterBars.length, b.tracks.length, tempoB])}{' '}
              <span className="song-badge A">{tl('Ouvert')}</span> {tl('« {0} » : {1} mesures, {2} piste(s), {3} BPM', [nameA, a.masterBars.length, a.tracks.length, tempoAtBars(a)[0] ?? a.tempo])}</p>
          )}
        </section>

        {b && (
          <>
            <section>
              <h3>{tl('2. Comment les assembler')}</h3>
              <div className="assemble-modes" role="radiogroup" aria-label={tl('Mode d’assemblage')}>
                {(
                  [
                    ['a-then-b', tl('« {0} » puis « {1} »', [nameA, nameB]), tl('Le morceau ajouté vient à la suite.')],
                    ['b-then-a', tl('« {0} » puis « {1} »', [nameB, nameA]), tl('Le morceau ajouté vient avant.')],
                    ['together', tl('Les deux en même temps'), tl('Superposés, à partir de la mesure choisie.')],
                    ['custom', tl('Bloc par bloc'), tl('Comme un rebase interactif : garder, retirer, réordonner, superposer.')],
                  ] as Array<[Mode, string, string]>
                ).map(([m, label, hint]) => (
                  <label key={m} className={`mode-card${mode === m ? ' on' : ''}`}>
                    <input type="radio" name="assemble-mode" checked={mode === m} onChange={() => setMode(m)} />
                    <strong>{label}</strong>
                    <span className="hint">{hint}</span>
                  </label>
                ))}
              </div>
              {mode === 'together' && (
                <label className="inline">
                  {tl('« {0} » commence à la mesure', [nameB])}{' '}<input type="number" min={1} max={a.masterBars.length} value={offset + 1} onChange={(e) => setOffset(Math.max(0, Math.min(a.masterBars.length - 1, Number(e.target.value) - 1)))} />
                  {tl('de « {0} »', [nameA])}
                </label>
              )}
              {mode === 'custom' && (
                <div className="blocks">
                  <div className="blocks-tools">
                    <label className="inline">
                      {tl('Découper « {0} »', [nameA])}
                      <select value={String(splitA)} onChange={(e) => { const v = (isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value)) as Split; setSplitA(v); resetCustom(v, splitB); }}>
                        <option value="sections">{tl('par sections')}</option>
                        <option value="4">{tl('toutes les 4 mesures')}</option>
                        <option value="8">{tl('toutes les 8 mesures')}</option>
                        <option value="whole">{tl('en un seul bloc')}</option>
                      </select>
                    </label>
                    <label className="inline">
                      {tl('Découper « {0} »', [nameB])}
                      <select value={String(splitB)} onChange={(e) => { const v = (isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value)) as Split; setSplitB(v); resetCustom(splitA, v); }}>
                        <option value="sections">{tl('par sections')}</option>
                        <option value="4">{tl('toutes les 4 mesures')}</option>
                        <option value="8">{tl('toutes les 8 mesures')}</option>
                        <option value="whole">{tl('en un seul bloc')}</option>
                      </select>
                    </label>
                    <button type="button" className="ghost small" onClick={() => resetCustom()}>{tl('Réinitialiser la liste')}</button>
                  </div>
                  <ol className="block-list">
                    {custom.map((blk, i) => (
                      <li key={blk.id} className={blk.action}>
                        <span className="block-no">{i + 1}</span>
                        <span className={`song-badge ${blk.song}`}>{blk.song === 'A' ? tl('Ouvert') : tl('Ajouté')}</span>
                        <span className="block-label" title={blk.label}>{blk.label}</span>
                        <select value={blk.action} onChange={(e) => patch(i, { action: e.target.value as AssembleBlock['action'] })} aria-label={tl('Action pour {0}', [blk.label])}>
                          {(Object.keys(ACTION_LABEL) as AssembleBlock['action'][]).map((k) => (
                            <option key={k} value={k} disabled={k === 'together' && i === 0}>{ACTION_LABEL[k]}</option>
                          ))}
                        </select>
                        {blk.action === 'together' && (
                          <label className="inline small" title={tl('Décalage depuis le début du bloc gardé précédent')}>
                            +<input type="number" min={0} max={64} value={blk.offset ?? 0} onChange={(e) => patch(i, { offset: Math.max(0, Number(e.target.value) || 0) })} /> {' '}{tl('mes.')}</label>
                        )}
                        <span className="block-move">
                          <button type="button" className="ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label={tl('Monter')}>↑</button>
                          <button type="button" className="ghost small" disabled={i === custom.length - 1} onClick={() => move(i, 1)} aria-label={tl('Descendre')}>↓</button>
                          <button type="button" className="ghost small" title={tl('Dupliquer ce bloc (pour le rejouer)')} aria-label={tl('Dupliquer')} onClick={() => setCustom([...custom.slice(0, i + 1), { ...blk, id: uid('blk') }, ...custom.slice(i + 1)])}>⧉</button>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </section>

            <section>
              <h3>{tl('3. Pistes')}</h3>
              <div className="assemble-presets">
                <button type="button" className="small" onClick={() => preset('separate')}>{tl('Toutes à part (nouvelles pistes)')}</button>
                <button type="button" className="small" onClick={() => preset('into-a')}>{tl('Tout dans les pistes de « {0} »', [nameA])}</button>
                <button type="button" className="small" onClick={() => preset('into-b')}>{tl('Tout dans les pistes de « {0} »', [nameB])}</button>
              </div>
              <table className="route-table">
                <tbody>
                  {a.tracks.map((t, i) => routeRow('A', t, i))}
                  {b.tracks.map((t, i) => routeRow('B', t, i))}
                </tbody>
              </table>
            </section>

            <section>
              <h3>{tl('4. En cas de différences')}</h3>
              <div className="assemble-options">
                <label className="check">
                  <input type="checkbox" checked={opts.keepPitch} onChange={(e) => setOpts({ ...opts, keepPitch: e.target.checked })} /> {' '}{tl('Accordages différents : garder la hauteur des notes (elles changent de corde)')}</label>
                <label className="check">
                  <input type="checkbox" checked={opts.sectionMarkers} onChange={(e) => setOpts({ ...opts, sectionMarkers: e.target.checked })} /> {' '}{tl('Marquer le début de chaque partie par une section')}</label>
                <label className="check">
                  <input type="checkbox" checked={opts.stripDirections} onChange={(e) => setOpts({ ...opts, stripDirections: e.target.checked })} /> {' '}{tl('Retirer les renvois D.C. / D.S. / Coda des parties copiées')}</label>
                <label className="inline">
                  {tl('Deux pistes au même endroit en même temps')}<select value={opts.collision} onChange={(e) => setOpts({ ...opts, collision: e.target.value as AssembleOptions['collision'] })}>
                    <option value="voice">{tl('la seconde va dans une autre voix')}</option>
                    <option value="keep">{tl('garder celle déjà en place')}</option>
                    <option value="replace">{tl('la seconde remplace la première')}</option>
                  </select>
                </label>
              </div>
            </section>

            <p className={`assemble-summary${ok && (report.collisions || report.droppedNotes || report.signatureConflicts) ? ' warn' : ''}`} aria-live="polite">
              {!report ? null : 'error' in report ? (
                <>{tl('Assemblage impossible : {0}', [report.error])}</>
              ) : (
                <>
                  {tl('Résultat :')}{' '}<strong>{tl('{0} mesures, {1} piste{2}', [report.bars, report.tracks, report.tracks > 1 ? 's' : ''])}</strong>
                  {report.collisions > 0 && tl(' · {0} mesure(s) où deux pistes se rencontrent', [report.collisions])}
                  {report.droppedNotes > 0 && tl(' · {0} note(s) hors de portée de l’accordage d’arrivée, retirées', [report.droppedNotes])}
                  {report.signatureConflicts > 0 && tl(' · {0} mesure(s) superposée(s) de chiffrage différent (celui de la piste en place est gardé)', [report.signatureConflicts])}
                  {!report.collisions && !report.droppedNotes && !report.signatureConflicts && tl(' · aucune collision')}
                </>
              )}
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
