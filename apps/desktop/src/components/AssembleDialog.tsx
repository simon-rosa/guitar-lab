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

type Mode = 'a-then-b' | 'b-then-a' | 'together' | 'custom';
type Split = 'sections' | 4 | 8 | 'whole';

const ACTION_LABEL: Record<AssembleBlock['action'], string> = {
  pick: 'Garder à la suite',
  together: 'En même temps que le bloc gardé d’avant',
  drop: 'Retirer',
};

const trackLabel = (t: Track) => `${t.name}${t.kind !== 'drums' ? ` · ${t.tuning.length} c.` : ''}${GM_PROGRAMS[t.program] && t.kind !== 'drums' ? ` · ${GM_PROGRAMS[t.program]}` : ''}`;

export function AssembleDialog() {
  const libraryId = useApp((s) => s.libraryId);
  const a = getEditor().song;
  const nameA = a.meta.title || 'Morceau ouvert';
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
  const nameB = other?.name ?? 'Autre morceau';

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
    if (song) choose(song, song.meta.title || 'Sans titre');
  };

  const pickFile = async () => {
    const f = await openFile(OPEN_FILTERS);
    if (!f) return;
    try {
      const song = songFromFile(f.name, f.bytes);
      choose(song, song.meta.title || f.name);
    } catch (e) {
      setError(`Impossible de lire ${f.name} : ${readableError(e)}.`);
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
          <span className={`song-badge ${song}`}>{song === 'A' ? 'Ouvert' : 'Ajouté'}</span> {trackLabel(t)}
        </td>
        <td>
          <select value={routeValue(r)} onChange={(e) => setRoute(song, i, parseRoute(e.target.value))} aria-label={`Destination de la piste ${t.name}`}>
            <option value="keep">Piste à part</option>
            {otherSong.tracks.map((o, j) =>
              (otherRoutes[j]?.to ?? 'keep') === 'keep' && (o.kind === 'drums') === (t.kind === 'drums') ? (
                <option key={j} value={`merge:${otherKey}:${j}`}>
                  Dans « {o.name} » ({otherKey === 'A' ? nameA : nameB})
                </option>
              ) : null,
            )}
            <option value="ignore">Ne pas reprendre</option>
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
      useApp.getState().notify(`Nouveau morceau « ${song.meta.title} » créé (${report.bars} mesures, ${report.tracks} pistes).`);
      return;
    }
    useApp.getState().edit((st) => replaceSong(st, song));
    useApp.getState().openDialog(null);
    useApp.getState().notify(`Morceaux assemblés : ${report.bars} mesures, ${report.tracks} pistes. Ctrl+Z pour annuler.`);
  };

  const tempoB = b ? tempoAtBars(b)[0] ?? b.tempo : 0;
  const ok = report && !('error' in report);

  return (
    <Modal
      title="Assembler avec un autre morceau"
      wide
      footer={
        <>
          <label className="check">
            <input type="checkbox" checked={asNew} onChange={(e) => setAsNew(e.target.checked)} /> Dans un nouveau morceau (celui-ci ne change pas)
          </label>
          <button type="button" className="ghost" onClick={() => useApp.getState().openDialog(null)}>Annuler</button>
          <button type="button" className="primary" disabled={!ok} onClick={() => void apply()}>Assembler</button>
        </>
      }
    >
      <div className="assemble">
        <section>
          <h3>1. Morceau à ajouter à « {nameA} »</h3>
          <div className="assemble-source">
            <select value="" onChange={(e) => e.target.value && void pickLibrary(e.target.value)} aria-label="Choisir dans Mes morceaux">
              <option value="">Choisir dans Mes morceaux…</option>
              {entries.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}{e.artist ? ` — ${e.artist}` : ''} ({e.bars} mesures)
                </option>
              ))}
            </select>
            <button type="button" onClick={() => void pickFile()}>Importer un fichier… (Guitar Pro, .glab…)</button>
          </div>
          {error && <p className="error">{error}</p>}
          {b && (
            <p className="hint">
              <span className="song-badge B">Ajouté</span> « {nameB} » : {b.masterBars.length} mesures, {b.tracks.length} piste{b.tracks.length > 1 ? 's' : ''}, {tempoB} BPM ·{' '}
              <span className="song-badge A">Ouvert</span> « {nameA} » : {a.masterBars.length} mesures, {a.tracks.length} piste{a.tracks.length > 1 ? 's' : ''}, {tempoAtBars(a)[0] ?? a.tempo} BPM
            </p>
          )}
        </section>

        {b && (
          <>
            <section>
              <h3>2. Comment les assembler</h3>
              <div className="assemble-modes" role="radiogroup" aria-label="Mode d’assemblage">
                {(
                  [
                    ['a-then-b', `« ${nameA} » puis « ${nameB} »`, 'Le morceau ajouté vient à la suite.'],
                    ['b-then-a', `« ${nameB} » puis « ${nameA} »`, 'Le morceau ajouté vient avant.'],
                    ['together', 'Les deux en même temps', 'Superposés, à partir de la mesure choisie.'],
                    ['custom', 'Bloc par bloc', 'Comme un rebase interactif : garder, retirer, réordonner, superposer.'],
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
                  « {nameB} » commence à la mesure
                  <input type="number" min={1} max={a.masterBars.length} value={offset + 1} onChange={(e) => setOffset(Math.max(0, Math.min(a.masterBars.length - 1, Number(e.target.value) - 1)))} />
                  de « {nameA} »
                </label>
              )}
              {mode === 'custom' && (
                <div className="blocks">
                  <div className="blocks-tools">
                    <label className="inline">
                      Découper « {nameA} »
                      <select value={String(splitA)} onChange={(e) => { const v = (isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value)) as Split; setSplitA(v); resetCustom(v, splitB); }}>
                        <option value="sections">par sections</option>
                        <option value="4">toutes les 4 mesures</option>
                        <option value="8">toutes les 8 mesures</option>
                        <option value="whole">en un seul bloc</option>
                      </select>
                    </label>
                    <label className="inline">
                      Découper « {nameB} »
                      <select value={String(splitB)} onChange={(e) => { const v = (isNaN(Number(e.target.value)) ? e.target.value : Number(e.target.value)) as Split; setSplitB(v); resetCustom(splitA, v); }}>
                        <option value="sections">par sections</option>
                        <option value="4">toutes les 4 mesures</option>
                        <option value="8">toutes les 8 mesures</option>
                        <option value="whole">en un seul bloc</option>
                      </select>
                    </label>
                    <button type="button" className="ghost small" onClick={() => resetCustom()}>Réinitialiser la liste</button>
                  </div>
                  <ol className="block-list">
                    {custom.map((blk, i) => (
                      <li key={blk.id} className={blk.action}>
                        <span className="block-no">{i + 1}</span>
                        <span className={`song-badge ${blk.song}`}>{blk.song === 'A' ? 'Ouvert' : 'Ajouté'}</span>
                        <span className="block-label" title={blk.label}>{blk.label}</span>
                        <select value={blk.action} onChange={(e) => patch(i, { action: e.target.value as AssembleBlock['action'] })} aria-label={`Action pour ${blk.label}`}>
                          {(Object.keys(ACTION_LABEL) as AssembleBlock['action'][]).map((k) => (
                            <option key={k} value={k} disabled={k === 'together' && i === 0}>{ACTION_LABEL[k]}</option>
                          ))}
                        </select>
                        {blk.action === 'together' && (
                          <label className="inline small" title="Décalage depuis le début du bloc gardé précédent">
                            +<input type="number" min={0} max={64} value={blk.offset ?? 0} onChange={(e) => patch(i, { offset: Math.max(0, Number(e.target.value) || 0) })} /> mes.
                          </label>
                        )}
                        <span className="block-move">
                          <button type="button" className="ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter">↑</button>
                          <button type="button" className="ghost small" disabled={i === custom.length - 1} onClick={() => move(i, 1)} aria-label="Descendre">↓</button>
                          <button type="button" className="ghost small" title="Dupliquer ce bloc (pour le rejouer)" aria-label="Dupliquer" onClick={() => setCustom([...custom.slice(0, i + 1), { ...blk, id: uid('blk') }, ...custom.slice(i + 1)])}>⧉</button>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </section>

            <section>
              <h3>3. Pistes</h3>
              <div className="assemble-presets">
                <button type="button" className="small" onClick={() => preset('separate')}>Toutes à part (nouvelles pistes)</button>
                <button type="button" className="small" onClick={() => preset('into-a')}>Tout dans les pistes de « {nameA} »</button>
                <button type="button" className="small" onClick={() => preset('into-b')}>Tout dans les pistes de « {nameB} »</button>
              </div>
              <table className="route-table">
                <tbody>
                  {a.tracks.map((t, i) => routeRow('A', t, i))}
                  {b.tracks.map((t, i) => routeRow('B', t, i))}
                </tbody>
              </table>
            </section>

            <section>
              <h3>4. En cas de différences</h3>
              <div className="assemble-options">
                <label className="check">
                  <input type="checkbox" checked={opts.keepPitch} onChange={(e) => setOpts({ ...opts, keepPitch: e.target.checked })} /> Accordages différents : garder la hauteur des notes (elles changent de corde)
                </label>
                <label className="check">
                  <input type="checkbox" checked={opts.sectionMarkers} onChange={(e) => setOpts({ ...opts, sectionMarkers: e.target.checked })} /> Marquer le début de chaque partie par une section
                </label>
                <label className="check">
                  <input type="checkbox" checked={opts.stripDirections} onChange={(e) => setOpts({ ...opts, stripDirections: e.target.checked })} /> Retirer les renvois D.C. / D.S. / Coda des parties copiées
                </label>
                <label className="inline">
                  Deux pistes au même endroit en même temps
                  <select value={opts.collision} onChange={(e) => setOpts({ ...opts, collision: e.target.value as AssembleOptions['collision'] })}>
                    <option value="voice">la seconde va dans une autre voix</option>
                    <option value="keep">garder celle déjà en place</option>
                    <option value="replace">la seconde remplace la première</option>
                  </select>
                </label>
              </div>
            </section>

            <p className={`assemble-summary${ok && (report.collisions || report.droppedNotes || report.signatureConflicts) ? ' warn' : ''}`} aria-live="polite">
              {!report ? null : 'error' in report ? (
                <>Assemblage impossible : {report.error}</>
              ) : (
                <>
                  Résultat : <strong>{report.bars} mesures, {report.tracks} piste{report.tracks > 1 ? 's' : ''}</strong>
                  {report.collisions > 0 && ` · ${report.collisions} mesure(s) où deux pistes se rencontrent`}
                  {report.droppedNotes > 0 && ` · ${report.droppedNotes} note(s) hors de portée de l’accordage d’arrivée, retirées`}
                  {report.signatureConflicts > 0 && ` · ${report.signatureConflicts} mesure(s) superposée(s) de chiffrage différent (celui de la piste en place est gardé)`}
                  {!report.collisions && !report.droppedNotes && !report.signatureConflicts && ' · aucune collision'}
                </>
              )}
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
