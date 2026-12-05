/** Pistes et mixeur : sélection, volume, panoramique, solo, muet, réverbération. */
import { useState } from 'react';
import { addTrack, GM_PROGRAMS, INSTRUMENT_PRESETS, moveTrack, removeTrack, selectTrack, tonesFor, tuningLabel, updateTrack } from '@guitar-lab/core';
import { askConfirm, useApp, useEditor } from '../app/store';

export function TrackPanel() {
  const s = useEditor();
  const { edit, nav, openDialog } = useApp.getState();
  const showAll = useApp((st) => st.showAllTracks);
  const [adding, setAdding] = useState(false);

  return (
    <section className="panel" aria-labelledby="tracks-title">
      <header className="panel-head">
        <h2 id="tracks-title">Pistes</h2>
        <button type="button" className="ghost small" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
          + Piste
        </button>
      </header>
      {adding && (
        <div className="preset-list" role="menu">
          {INSTRUMENT_PRESETS.map((p) => (
            <button
              key={p.id}
              role="menuitem"
              type="button"
              onClick={() => {
                edit((st) => addTrack(st, { presetId: p.id }));
                setAdding(false);
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
      <ul className="track-list">
        {s.song.tracks.map((t, i) => {
          const selected = i === s.cursor.track;
          return (
            <li key={t.id} className={`track${selected ? ' selected' : ''}`}>
              <button type="button" className="track-name" onClick={() => nav((st) => selectTrack(st, i))} title={tuningLabel(t.tuning)}>
                <span className="swatch" style={{ background: t.color }} />
                <span className="name">{t.name}</span>
                <span className="meta">{t.kind === 'drums' ? 'Batterie' : `${t.tuning.length} c.${t.capo ? ` · capo ${t.capo}` : ''}`}</span>
              </button>
              <div className="mixer-row">
                <button
                  type="button"
                  className={`chip${t.mute ? ' on' : ''}`}
                  aria-pressed={t.mute}
                  title="Muet"
                  onClick={() => edit((st) => updateTrack(st, i, { mute: !t.mute }))}
                >
                  M
                </button>
                <button
                  type="button"
                  className={`chip${t.solo ? ' on solo' : ''}`}
                  aria-pressed={t.solo}
                  title="Solo"
                  onClick={() => edit((st) => updateTrack(st, i, { solo: !t.solo }))}
                >
                  S
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={t.volume}
                  aria-label={`Volume de ${t.name}`}
                  title={`Volume ${Math.round(t.volume * 100)} %`}
                  onChange={(e) => edit((st) => updateTrack(st, i, { volume: Number(e.target.value) }))}
                />
                <input
                  type="range"
                  className="pan"
                  min={-1}
                  max={1}
                  step={0.1}
                  value={t.pan}
                  aria-label={`Panoramique de ${t.name}`}
                  title={`Pan ${t.pan === 0 ? 'centre' : t.pan < 0 ? `G ${Math.round(-t.pan * 100)}` : `D ${Math.round(t.pan * 100)}`}`}
                  onChange={(e) => edit((st) => updateTrack(st, i, { pan: Number(e.target.value) }))}
                />
              </div>
              <label className="tone-row reverb-row" title="Part de la réverbération de cette piste (la salle et la quantité générale se règlent en bas de l’écran). 0 % : son sec.">
                <span>Réverb</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={t.reverb ?? 1}
                  aria-label={`Réverbération de ${t.name}`}
                  aria-valuetext={`${Math.round((t.reverb ?? 1) * 100)} %`}
                  onChange={(e) => edit((st) => updateTrack(st, i, { reverb: Number(e.target.value) }))}
                />
                <output>{Math.round((t.reverb ?? 1) * 100)} %</output>
              </label>
              {tonesFor(t.kind).length > 0 && (
                <label className="tone-row" title="Son de l’instrument (échantillons réalistes)">
                  <span>Son</span>
                  <select value={t.program} onChange={(e) => edit((st) => updateTrack(st, i, { program: Number(e.target.value) }))}>
                    {!tonesFor(t.kind).some((x) => x.program === t.program) && <option value={t.program}>{GM_PROGRAMS[t.program] ?? `Programme ${t.program}`}</option>}
                    {tonesFor(t.kind).map((x) => (
                      <option key={x.program} value={x.program} title={x.hint}>{x.name}</option>
                    ))}
                  </select>
                </label>
              )}
              {selected && (
                <div className="track-actions">
                  <button type="button" className="ghost small" onClick={() => openDialog('track')}>Réglages…</button>
                  <button type="button" className="ghost small" title="Monter" disabled={i === 0} onClick={() => edit((st) => moveTrack(st, i, -1))}>↑</button>
                  <button type="button" className="ghost small" title="Descendre" disabled={i === s.song.tracks.length - 1} onClick={() => edit((st) => moveTrack(st, i, 1))}>↓</button>
                  <button
                    type="button"
                    className="ghost small danger"
                    disabled={s.song.tracks.length <= 1}
                    onClick={async () => (await askConfirm(`Supprimer la piste « ${t.name} » et toutes ses notes ?`, 'Supprimer', true)) && edit((st) => removeTrack(st, i))}
                  >
                    Supprimer
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <label className="check">
        <input type="checkbox" checked={showAll} onChange={(e) => useApp.getState().setPrefs({ showAllTracks: e.target.checked })} />
        Afficher toutes les pistes (conducteur)
      </label>
    </section>
  );
}
