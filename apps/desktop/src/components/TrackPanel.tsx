/** Pistes et mixeur : sélection, volume, panoramique, solo, muet, son, ampli, réverbération. */
import { useState } from 'react';
import { addTrack, AMP_TYPES, DISTORTED_PROGRAMS, GM_PROGRAMS, type AmpType, INSTRUMENT_PRESETS, moveTrack, removeTrack, selectTrack, tonesFor, tuningLabel, updateTrack } from '@guitar-lab/core';
import { askConfirm, useApp, useEditor } from '../app/store';
import { StringSignature } from './Icon';
import { tl } from '@guitar-lab/core';

export function TrackPanel() {
  const s = useEditor();
  const { edit, nav, openDialog } = useApp.getState();
  const showAll = useApp((st) => st.showAllTracks);
  const [adding, setAdding] = useState(false);

  return (
    <section className="panel" aria-labelledby="tracks-title">
      <header className="panel-head">
        <h2 id="tracks-title">{tl('Pistes')}</h2>
        <button type="button" className="ghost small" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
          {tl('+ Piste')}</button>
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
                <StringSignature strings={t.tuning.length} color={t.color} drums={t.kind === 'drums'} />
                <span className="name">{t.name}</span>
                <span className="meta">{t.kind === 'drums' ? tl('Batterie') : tl('{0} cordes{1}', [t.tuning.length, t.capo ? `, capo ${t.capo}` : ''])}</span>
              </button>
              <div className="mixer-row">
                <button
                  type="button"
                  className={`chip${t.mute ? ' on' : ''}`}
                  aria-pressed={t.mute}
                  title={tl('Muet')}
                  onClick={() => edit((st) => updateTrack(st, i, { mute: !t.mute }))}
                >
                  M
                </button>
                <button
                  type="button"
                  className={`chip${t.solo ? ' on solo' : ''}`}
                  aria-pressed={t.solo}
                  title={tl('Solo')}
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
                  aria-label={tl('Volume de {0}', [t.name])}
                  title={tl('Volume {0} %', [Math.round(t.volume * 100)])}
                  onChange={(e) => edit((st) => updateTrack(st, i, { volume: Number(e.target.value) }))}
                />
                <input
                  type="range"
                  className="pan"
                  min={-1}
                  max={1}
                  step={0.1}
                  value={t.pan}
                  aria-label={tl('Panoramique de {0}', [t.name])}
                  title={`Pan ${t.pan === 0 ? 'centre' : t.pan < 0 ? `G ${Math.round(-t.pan * 100)}` : `D ${Math.round(t.pan * 100)}`}`}
                  onChange={(e) => edit((st) => updateTrack(st, i, { pan: Number(e.target.value) }))}
                />
              </div>
              {/* Divulgation progressive : seuls les réglages de la piste active sont dépliés. */}
              {selected && (
                <div className="track-detail">
                  <label className="tone-row reverb-row" title={tl('Part de la réverbération de cette piste (la salle et la quantité générale se règlent en bas de l’écran). 0 % : son sec.')}>
                    <span>{tl('Réverb')}</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={t.reverb ?? 1}
                      aria-label={tl('Réverbération de {0}', [t.name])}
                      aria-valuetext={`${Math.round((t.reverb ?? 1) * 100)} %`}
                      onChange={(e) => edit((st) => updateTrack(st, i, { reverb: Number(e.target.value) }))}
                    />
                    <output>{Math.round((t.reverb ?? 1) * 100)} %</output>
                  </label>
                  {tonesFor(t.kind).length > 0 && (
                    <label className="tone-row" title={tl('Son de l’instrument (échantillons réalistes)')}>
                      <span>{tl('Son')}</span>
                      <select value={t.program} onChange={(e) => edit((st) => updateTrack(st, i, { program: Number(e.target.value) }))}>
                        {!tonesFor(t.kind).some((x) => x.program === t.program) && <option value={t.program}>{GM_PROGRAMS[t.program] ?? `Programme ${t.program}`}</option>}
                        {tonesFor(t.kind).map((x) => (
                          <option key={x.program} value={x.program} title={x.hint}>{x.name}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {t.kind !== 'drums' && (
                    <div className="tone-row amp-row">
                      <span>{tl('Ampli')}</span>
                      <select
                        value={t.amp ?? 'off'}
                        aria-label={tl('Ampli de {0}', [t.name])}
                        title={AMP_TYPES.find((a) => a.id === (t.amp ?? 'off'))?.hint}
                        onChange={(e) => {
                          const amp = e.target.value as AmpType;
                          // Un son déjà saturé dans un ampli saturé devient de la bouillie : on repart d'un son clair.
                          const clean = amp !== 'off' && t.kind === 'guitar' && DISTORTED_PROGRAMS.includes(t.program);
                          edit((st) => updateTrack(st, i, clean ? { amp, program: 27 } : { amp }));
                          if (clean) useApp.getState().notify(tl('Son passé en « Électrique clean » : c’est l’ampli qui fait la saturation.'), 'info');
                        }}
                      >
                        {AMP_TYPES.map((a) => (
                          <option key={a.id} value={a.id} title={a.hint}>{a.label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {t.kind !== 'drums' && (t.amp ?? 'off') !== 'off' && (
                    <label className="tone-row reverb-row" title={tl('Gain (saturation) de l’ampli : {0}/10', [Math.round((t.ampGain ?? 0.5) * 10)])}>
                      <span>{tl('Gain')}</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={t.ampGain ?? 0.5}
                        aria-label={tl('Gain de l’ampli de {0}', [t.name])}
                        aria-valuetext={tl('{0} sur 10', [Math.round((t.ampGain ?? 0.5) * 10)])}
                        onChange={(e) => edit((st) => updateTrack(st, i, { ampGain: Number(e.target.value) }))}
                      />
                      <output>{Math.round((t.ampGain ?? 0.5) * 10)}/10</output>
                    </label>
                  )}
                </div>
              )}
              {selected && (
                <div className="track-actions">
                  <button type="button" className="ghost small" onClick={() => openDialog('track')}>{tl('Réglages…')}</button>
                  <button type="button" className="ghost small" title={tl('Monter')} disabled={i === 0} onClick={() => edit((st) => moveTrack(st, i, -1))}>↑</button>
                  <button type="button" className="ghost small" title={tl('Descendre')} disabled={i === s.song.tracks.length - 1} onClick={() => edit((st) => moveTrack(st, i, 1))}>↓</button>
                  <button
                    type="button"
                    className="ghost small danger"
                    disabled={s.song.tracks.length <= 1}
                    onClick={async () => (await askConfirm(tl('Supprimer la piste « {0} » et toutes ses notes ?', [t.name]), tl('Supprimer'), true)) && edit((st) => removeTrack(st, i))}
                  >
                    {tl('Supprimer')}</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <label className="check">
        <input type="checkbox" checked={showAll} onChange={(e) => useApp.getState().setPrefs({ showAllTracks: e.target.checked })} />
        {tl('Afficher toutes les pistes (conducteur)')}</label>
    </section>
  );
}
