/** Barre de transport : lecture, boucle, vitesse, métronome, décompte. */
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { barFillInfo, currentBeat, REVERB_TYPES, setSongReverb, setSongTempo, tempoAtBars, type ReverbType } from '@guitar-lab/core';
import { DEFAULT_REVERB } from '../audio/synthReverb';
import { player } from '../audio/player';
import { runAction } from '../app/actions';
import { useApp, useEditor } from '../app/store';
import { durationName } from './durations';
import { Icon } from './Icon';
import { tl } from '@guitar-lab/core';

/** Champ de tempo : on peut taper librement, la valeur est validée à la sortie ou sur Entrée. */
function TempoInput({ value }: { value: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = Math.round(Number(text));
    if (v >= 20 && v <= 400) useApp.getState().edit((st) => setSongTempo(st, v));
    else setText(String(value));
  };
  return (
    <input
      type="number"
      min={20}
      max={400}
      value={text}
      aria-label={tl('Tempo du morceau (BPM)')}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setText(String(value));
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}
const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Réverbération : type de salle et quantité, entendus en direct, enregistrés dans le morceau. */
function ReverbControl({ value, type }: { value: number; type: ReverbType }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => {
    if (v !== value) useApp.getState().edit((st) => setSongReverb(st, v));
  };
  const info = REVERB_TYPES.find((r) => r.id === type);
  return (
    <span className="reverb-control">
      <select
        className="reverb-type"
        value={type}
        title={tl('Type de réverbération : {0}', [info?.hint ?? ''])}
        aria-label={tl('Type de réverbération')}
        onChange={(e) => {
          const t = e.target.value as ReverbType;
          // La grande salle « ballade 80s » se règle d'emblée assez présente.
          const amount = t === 'ballad' && v < 0.45 ? 0.55 : v;
          setV(amount);
          player.previewReverb(amount, t);
          useApp.getState().edit((st) => setSongReverb(st, amount, t));
        }}
      >
        {REVERB_TYPES.map((r) => (
          <option key={r.id} value={r.id} title={r.hint}>{r.label}</option>
        ))}
      </select>
      <label className="speed" title={tl('Quantité de réverbération (0 % : aucune)')}>
        {tl('Réverb')}<input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={v}
          onChange={(e) => {
            const n = Number(e.target.value);
            setV(n);
            player.previewReverb(n, type);
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
          aria-valuetext={`${Math.round(v * 100)} %`}
        />
        <output>{Math.round(v * 100)} %</output>
      </label>
    </span>
  );
}

/**
 * Temps de lecture : seul composant abonné à la position, qui change plusieurs fois
 * par seconde. Le reste de la barre ne se redessine pas pendant la lecture.
 */
function TimeDisplay() {
  const t = useApp(useShallow((st) => ({ ready: st.player.ready, cur: Math.floor(st.player.currentTime / 1000), end: Math.floor(st.player.endTime / 1000), loading: st.player.loadingSoundFont })));
  return (
    <span className="time">
      {t.ready ? `${fmt(t.cur * 1000)} / ${fmt(t.end * 1000)}` : t.loading > 0 ? tl('Sons… {0} %', [Math.round(t.loading * 100)]) : tl('Chargement des sons…')}
    </span>
  );
}

export function Transport() {
  // Tout l'état du lecteur sauf ce qui bouge pendant la lecture (position, temps joué).
  const p = useApp(useShallow(({ player: { currentTime: _c, endTime: _e, playingBeat: _b, ...rest } }) => rest));
  const s = useEditor();
  const beat = currentBeat(s);
  const track = s.song.tracks[s.cursor.track];
  const mb = s.song.masterBars[s.cursor.bar];
  const fillInfo = barFillInfo(track.bars[s.cursor.bar], mb);
  const fill = fillInfo.status;
  const tempos = useMemo(() => tempoAtBars(s.song), [s.song]);
  const tempo = tempos[s.cursor.bar];

  return (
    <footer className="transport">
      <div className="transport-controls">
        <button type="button" className="tool" title={tl('Retour au début')} aria-label={tl('Retour au début')} onClick={() => player.stop()} disabled={!p.ready}><Icon name="start" /></button>
        <button type="button" className="tool play" title={tl('Lecture / pause (Espace)')} aria-label={p.playing ? 'Pause' : tl('Lecture')} onClick={() => runAction('play.toggle')} disabled={!p.ready}>
          <Icon name={p.playing ? 'pause' : 'play'} size={20} />
        </button>
        <button type="button" className="tool" title={tl('Lire depuis le curseur (Maj+Espace)')} aria-label={tl('Lire depuis le curseur')} onClick={() => runAction('play.fromCursor')} disabled={!p.ready}>
          <Icon name="playFrom" />
        </button>
        <button
          type="button"
          className={`tool${p.looping ? ' active' : ''}`}
          title={tl('Boucler la sélection ou la mesure (Ctrl+L)')}
          aria-label={tl('Boucle')}
          aria-pressed={p.looping}
          onClick={() => runAction('play.loop')}
          disabled={!p.ready}
        >
          <Icon name="loop" />
        </button>
        <label className="check compact" title={tl('Accélère de 5 % à chaque tour de boucle jusqu\'à 100 %')}>
          <input type="checkbox" checked={p.progressiveLoop} onChange={(e) => useApp.getState().setPlayer({ progressiveLoop: e.target.checked })} />
          {tl('+5 %/tour')}</label>
        <label className="tempo" title={tl('Tempo du morceau en battements par minute (noires par minute)')}>
          ♩ =
          <TempoInput value={s.song.tempo} />
          {tl('BPM')}</label>
        <label className="speed" title={tl('Ralentir ou accélérer la lecture sans changer le morceau')}>
          {tl('Vitesse')}<input
            type="range"
            min={0.25}
            max={2}
            step={0.05}
            value={p.speed}
            onChange={(e) => player.setSpeed(Number(e.target.value))}
            aria-valuetext={`${Math.round(p.speed * 100)} %`}
          />
          <output>{Math.round(p.speed * 100)} %</output>
        </label>
        <ReverbControl value={s.song.reverb ?? DEFAULT_REVERB} type={s.song.reverbType ?? 'hall'} />
        <button type="button" className={`tool${p.metronome ? ' active' : ''}`} title={tl('Métronome')} aria-label={tl('Métronome')} aria-pressed={p.metronome} onClick={() => player.setMetronome(!p.metronome)}>
          <Icon name="metronome" />
        </button>
        <button type="button" className={`tool${p.countIn ? ' active' : ''}`} title={tl('Décompte avant lecture')} aria-pressed={p.countIn} onClick={() => player.setCountIn(!p.countIn)}>
          1-2-3
        </button>
        <TimeDisplay />
      </div>
      <div className="status" aria-live="polite">
        <span>{tl('Mesure {0}/{1}', [s.cursor.bar + 1, s.song.masterBars.length])}</span>
        <span>{tl('Temps {0}', [s.cursor.beat + 1])}</span>
        <span>{tl('Corde {0}', [s.cursor.string])}</span>
        <span>{tl('Voix {0}', [s.cursor.voice + 1])}</span>
        <span>{durationName(beat?.duration ?? s.inputDuration)}</span>
        <span>{mb.timeSignature.join('/')}{tempo !== s.song.tempo ? tl(' · ♩ = {0} ici', [tempo]) : ''}</span>
        <span className={`fill ${fill}`} title={fillInfo.detail}>
          {fill === 'empty' ? tl('mesure vide') : fill === 'full' ? `${fillInfo.text} ✓` : fill === 'overfull' ? tl('{0}, jouée en entier', [fillInfo.text]) : `${fillInfo.text} · ${fillInfo.detail}`}
        </span>
        {s.anchor && <span className="sel">{tl('Sélection')}</span>}
      </div>
    </footer>
  );
}
