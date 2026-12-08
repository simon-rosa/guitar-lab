/**
 * Transcription audio → tablature, une note à la fois.
 * Source : le micro (avec décompte et métronome au tempo du morceau) ou un enregistrement.
 * Le calcul est dans packages/features/src/input/transcribe.ts.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { addTrack, placeBars, setSongTempo, tempoAtBars, type Song } from '@guitar-lab/core';
import { chordTranscription as ch, practice_tuner, transcription as tr } from '@guitar-lab/features';
import { getEditor, useApp } from '../app/store';
import { isPreview } from '../app/platform';
import { Modal } from './Modal';
import { tl } from '@guitar-lab/core';

type Phase = 'setup' | 'countin' | 'recording' | 'analyzing' | 'result';

interface Take {
  samples: Float32Array;
  sampleRate: number;
  /** Premier temps de la première mesure dans l'enregistrement (s), si connu (micro). */
  downbeat: number | null;
  /** Clics du métronome entendus pendant la prise (s). */
  clicks: number[];
  source: 'micro' | 'fichier';
  name?: string;
}

const MAX_SECONDS = 300;

/** Plage de hauteurs jouables sur la piste (corde la plus grave à vide → 24e case de la plus aiguë). */
function rangeOf(song: Song, track: number) {
  const t = song.tracks[track];
  const lo = Math.min(...t.tuning) + t.capo;
  const hi = Math.max(...t.tuning) + t.capo + 24;
  return { minMidi: lo - 1, maxMidi: Math.min(100, hi) };
}

export function TranscribeDialog() {
  const ed = getEditor();
  const cursor = ed.cursor;
  const track = ed.song.tracks[cursor.track];
  const songTempo = tempoAtBars(ed.song)[cursor.bar] ?? ed.song.tempo;
  const mb = ed.song.masterBars[cursor.bar];
  const playable = track.kind !== 'drums' && track.tuning.length > 0;

  const [phase, setPhase] = useState<Phase>('setup');
  const [error, setError] = useState<string | null>(null);
  const [metronome, setMetronome] = useState(true);
  const [take, setTake] = useState<Take | null>(null);
  const [notes, setNotes] = useState<tr.DetectedNote[]>([]);
  const [tempo, setTempo] = useState(songTempo);
  const [grid, setGrid] = useState<tr.Grid>(16);
  const [target, setTarget] = useState<'new' | 'current'>('new');
  const [useTempo, setUseTempo] = useState(false);
  /** Mode « plusieurs notes à la fois » (modèle d'apprentissage) ; `polyUsed` : mode de l'enregistrement analysé. */
  const [poly, setPoly] = useState(false);
  const [polyUsed, setPolyUsed] = useState(false);
  const [progress, setProgress] = useState(0);
  const [live, setLive] = useState<{ level: number; note: string; seconds: number; beat: number }>({ level: 0, note: '', seconds: 0, beat: 0 });
  const rec = useRef<{ stop: () => void } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => rec.current?.stop(), []);

  // ------------------------------------------------------------ micro

  const record = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const chunks: Float32Array[] = [];
      let first: number | null = null;
      const beat = 60 / tempo;
      const countIn = mb.timeSignature[0];
      const t0 = ctx.currentTime + 0.5;
      const downbeat = t0 + countIn * beat;
      const clickTimes: number[] = [];
      // Clic aigu et bref (au-dessus de la plage de la guitare), plus aigu sur le premier temps.
      const click = (at: number, accent: boolean) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = accent ? 2600 : 2000;
        g.gain.setValueAtTime(0, at);
        g.gain.linearRampToValueAtTime(0.35, at + 0.002);
        g.gain.exponentialRampToValueAtTime(0.001, at + 0.03);
        o.connect(g).connect(ctx.destination);
        o.start(at);
        o.stop(at + 0.04);
        clickTimes.push(at);
      };
      let nextBeat = 0;
      const schedule = () => {
        while (t0 + nextBeat * beat < ctx.currentTime + 0.3) {
          if (nextBeat < countIn || metronome) click(t0 + nextBeat * beat, nextBeat % countIn === 0);
          nextBeat++;
        }
      };
      schedule();
      const timer = window.setInterval(schedule, 100);
      let lastUi = 0;
      proc.onaudioprocess = (e) => {
        const data = new Float32Array(e.inputBuffer.getChannelData(0));
        if (first === null) first = e.playbackTime - e.inputBuffer.duration;
        chunks.push(data);
        const now = ctx.currentTime;
        if (now - lastUi > 0.08) {
          lastUi = now;
          let pk = 0;
          for (const v of data) pk = Math.max(pk, Math.abs(v));
          const p = practice_tuner.detectPitch(data.subarray(0, 2048), ctx.sampleRate);
          const elapsed = now - downbeat;
          setLive({ level: pk, note: p && p.clarity > 0.85 ? tr.noteName(Math.round(practice_tuner.midiFloat(p.frequency, 440))) : '', seconds: Math.max(0, elapsed), beat: elapsed < 0 ? Math.ceil(-elapsed / beat) : 0 });
          setPhase(elapsed < 0 ? 'countin' : 'recording');
        }
        if (now - downbeat > MAX_SECONDS) stop();
      };
      src.connect(proc);
      proc.connect(ctx.destination);
      setPhase('countin');
      let stopped = false;
      const stop = () => {
        if (stopped) return;
        stopped = true;
        window.clearInterval(timer);
        proc.disconnect();
        src.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        const total = chunks.reduce((s, c) => s + c.length, 0);
        const samples = new Float32Array(total);
        let k = 0;
        for (const c of chunks) {
          samples.set(c, k);
          k += c.length;
        }
        const start = first ?? t0;
        const sr = ctx.sampleRate;
        void ctx.close();
        rec.current = null;
        void analyze({
          samples,
          sampleRate: sr,
          downbeat: downbeat - start,
          clicks: metronome ? clickTimes.map((c) => c - start) : [],
          source: 'micro',
        });
      };
      rec.current = { stop };
    } catch (e) {
      setError(`Micro indisponible : ${(e as Error).message}`);
      setPhase('setup');
    }
  };

  // ------------------------------------------------------------ fichier

  const openFile = async (file: File) => {
    setError(null);
    setPhase('analyzing');
    try {
      const bytes = await file.arrayBuffer();
      const ctx = new OfflineAudioContext(1, 1, 44100);
      const buf = await ctx.decodeAudioData(bytes);
      const n = Math.min(buf.length, Math.round(MAX_SECONDS * buf.sampleRate));
      const mono = new Float32Array(n);
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < n; i++) mono[i] += d[i] / buf.numberOfChannels;
      }
      await analyze({ samples: mono, sampleRate: buf.sampleRate, downbeat: null, clicks: [], source: 'fichier', name: file.name });
    } catch (e) {
      setError(tl('Impossible de lire ce fichier audio : {0}', [(e as Error).message]));
      setPhase('setup');
    }
  };

  // ------------------------------------------------------------ analyse

  const analyze = async (t: Take) => {
    setPhase('analyzing');
    setTake(t);
    await new Promise((r) => setTimeout(r, 30));
    let found: tr.DetectedNote[];
    if (poly) {
      try {
        setProgress(0);
        const { detectPolyphonic } = await import('../audio/polyModel');
        found = ch.cleanPolyNotes(await detectPolyphonic(t.samples, t.sampleRate, setProgress), rangeOf(ed.song, cursor.track));
      } catch (e) {
        setError(tl('L’analyse des accords a échoué : {0}', [(e as Error).message]));
        setPhase('setup');
        return;
      }
    } else {
      found = tr.detectNotes(t.samples, t.sampleRate, { ...rangeOf(ed.song, cursor.track), ignoreOnsets: t.clicks });
    }
    setPolyUsed(poly);
    // Les notes jouées pendant le décompte ne comptent pas.
    const kept = t.downbeat !== null ? found.filter((n) => n.start > t.downbeat! - 0.06) : found;
    setNotes(kept);
    if (t.source === 'fichier') {
      const bpm = tr.estimateTempo(kept);
      if (bpm) {
        setTempo(bpm);
        setUseTempo(Math.abs(bpm - songTempo) > 1);
      }
    }
    setPhase('result');
  };

  const offset = take?.downbeat ?? notes[0]?.start ?? 0;
  const result = useMemo(() => {
    if (!notes.length) return null;
    if (polyUsed) {
      const qc = ch.quantizeChords(ch.groupChords(notes), { tempo, offset, grid });
      const fingerings = ch.assignChordFrets(qc.map((c) => c.midis), track.tuning, track.capo);
      const bars = ch.buildBarsChords(qc, fingerings, mb);
      return { qn: qc, bars, count: qc.reduce((a, c) => a + c.midis.length, 0), unplayable: fingerings.reduce((a, f) => a + f.filter((p) => !p).length, 0) };
    }
    const qn = tr.quantize(notes, { tempo, offset, grid });
    const pos = tr.assignFrets(qn.map((n) => n.midi), track.tuning, track.capo);
    const bars = tr.buildBars(qn, pos, mb);
    return { qn, bars, count: qn.length, unplayable: pos.filter((p) => !p).length };
  }, [notes, tempo, offset, grid, track.tuning, track.capo, mb, polyUsed]);

  const insert = () => {
    if (!result) return;
    useApp.getState().edit((st) => {
      let x = st;
      let idx = cursor.track;
      if (target === 'new') {
        x = addTrack(x, { name: tl('Transcription{0}', [take?.name ? ` (${take.name.replace(/\.[^.]+$/, '')})` : '']), presetId: track.kind === 'bass' ? 'bass-finger' : 'eg-clean', tuning: [...track.tuning] });
        idx = x.song.tracks.length - 1;
      }
      x = placeBars(x, idx, cursor.bar, result.bars);
      if (useTempo) x = setSongTempo(x, tempo);
      return x;
    });
    useApp.getState().notify(tl('{0} notes écrites à partir de la mesure {1}. Ctrl+Z pour annuler.', [result.count, cursor.bar + 1]));
    useApp.getState().openDialog(null);
  };

  // ------------------------------------------------------------ affichage

  const busy = phase === 'countin' || phase === 'recording';
  return (
    <Modal
      title={tl('Transcrire un enregistrement')}
      wide
      footer={
        phase === 'result' && result ? (
          <>
            <button type="button" className="ghost" onClick={() => { setPhase('setup'); setNotes([]); setTake(null); }}>{tl('Recommencer')}</button>
            <button type="button" className="primary" onClick={insert}>{tl('Écrire {0} notes', [result.count])}</button>
          </>
        ) : undefined
      }
    >
      {!playable ? (
        <p className="error">{tl('Sélectionnez d’abord une piste de guitare ou de basse : la transcription utilise son accordage.')}</p>
      ) : (
        <div className="transcribe">
          {error && <p className="error">{error}</p>}
          {(phase === 'setup' || busy) && (
            <>
              <p className="hint">{tl('Jouez une note à la fois (mélodie, solo, riff note par note). Guitar Lab détecte les notes, les cale sur le rythme et choisit les cordes pour l’accordage de « {0} ». Les accords ne sont pas encore reconnus.', [track.name])}</p>
              <label className="check">
                <input type="checkbox" checked={poly} disabled={busy} onChange={(e) => setPoly(e.target.checked)} /> {' '}{tl('Accords et notes simultanées (analyse plus longue, modèle intégré de ≈ 1 Mo)')}
              </label>
              <div className="transcribe-sources">
                <section>
                  <h3>{tl('Jouer au micro')}</h3>
                  <p className="hint">{tl('Décompte d’une mesure puis enregistrement à {0} BPM. Le métronome au casque évite qu’il soit capté par le micro.', [tempo])}</p>
                  <label className="inline">
                    {tl('Tempo')}{' '}<input type="number" min={40} max={240} value={tempo} disabled={busy} onChange={(e) => setTempo(Math.max(40, Math.min(240, Number(e.target.value) || songTempo)))} /> {' '}{tl('BPM')}</label>
                  <label className="check">
                    <input type="checkbox" checked={metronome} disabled={busy} onChange={(e) => setMetronome(e.target.checked)} /> {' '}{tl('Métronome pendant l’enregistrement')}</label>
                  {isPreview() && <p className="hint">{tl('Dans l’aperçu en ligne, le micro peut être bloqué : utilisez l’app de bureau ou importez un fichier.')}</p>}
                  {!busy ? (
                    <button type="button" className="primary" onClick={() => void record()}>{tl('● Enregistrer')}</button>
                  ) : (
                    <div className="rec-live" aria-live="polite">
                      <button type="button" className="danger" onClick={() => rec.current?.stop()}>{tl('■ Arrêter et transcrire')}</button>
                      <span className="rec-state">{phase === 'countin' ? tl('Décompte… {0}', [live.beat]) : `● ${live.seconds.toFixed(1)} s`}</span>
                      <span className="rec-meter"><span style={{ width: `${Math.min(100, live.level * 140)}%` }} /></span>
                      <span className="rec-note">{live.note}</span>
                    </div>
                  )}
                </section>
                <section>
                  <h3>{tl('Importer un enregistrement')}</h3>
                  <p className="hint">{tl('WAV, MP3, OGG, M4A… d’une guitare seule (5 minutes au plus). La première note est placée sur le premier temps.')}</p>
                  <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>{tl('Choisir un fichier…')}</button>
                  <input ref={fileInput} type="file" accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac" hidden aria-label={tl('Fichier audio à transcrire')} onChange={(e) => e.target.files?.[0] && void openFile(e.target.files[0])} />
                </section>
              </div>
            </>
          )}
          {phase === 'analyzing' && <p className="hint">{poly && progress > 0 ? tl('Analyse de l’enregistrement… {0} %', [Math.round(progress * 100)]) : tl('Analyse de l’enregistrement…')}</p>}
          {phase === 'result' && (
            notes.length === 0 ? (
              <p className="error">{tl('Aucune note détectée. Jouez plus fort ou plus près du micro, une note à la fois.')}</p>
            ) : (
              result && (
                <>
                  <p>
                    <strong>{tl('{0} notes', [notes.length])}</strong> {' '}{take?.name ? tl('détectées dans « {0} » :', [take.name]) : tl('détectées :')}{' '}
                    <span className="hint">{notes.slice(0, 24).map((n) => tr.noteName(n.midi)).join(' · ')}{notes.length > 24 ? ' …' : ''}</span>
                  </p>
                  <PianoRoll notes={notes} tempo={tempo} offset={offset} beatsPerBar={mb.timeSignature[0]} />
                  <div className="transcribe-options">
                    <label className="inline">
                      {tl('Tempo')}{' '}<input type="number" min={40} max={240} value={tempo} onChange={(e) => setTempo(Math.max(40, Math.min(240, Number(e.target.value) || tempo)))} /> {' '}{tl('BPM')}</label>
                    <label className="inline">
                      {tl('Rythme')}<select value={grid} onChange={(e) => setGrid(Number(e.target.value) as tr.Grid)}>
                        <option value={16}>{tl('au plus fin : doubles croches')}</option>
                        <option value={8}>{tl('au plus fin : croches')}</option>
                      </select>
                    </label>
                    {take?.source === 'fichier' && Math.abs(tempo - songTempo) > 1 && (
                      <label className="check">
                        <input type="checkbox" checked={useTempo} onChange={(e) => setUseTempo(e.target.checked)} /> {' '}{tl('Mettre le morceau à {0} BPM (actuellement {1})', [tempo, songTempo])}
                      </label>
                    )}
                  </div>
                  <fieldset className="transcribe-target">
                    <legend>{tl('Où écrire les notes')}</legend>
                    <label className="check">
                      <input type="radio" name="target" checked={target === 'new'} onChange={() => setTarget('new')} /> {' '}{tl('Dans une nouvelle piste, à partir de la mesure {0}', [cursor.bar + 1])}
                    </label>
                    <label className="check">
                      <input type="radio" name="target" checked={target === 'current'} onChange={() => setTarget('current')} /> {' '}{tl('Dans « {0} », à partir de la mesure {1} (remplace {2} mesure(s))', [track.name, cursor.bar + 1, result.bars.length])}
                    </label>
                  </fieldset>
                  {result.unplayable > 0 && <p className="hint">{tl('{0} note(s) hors de portée de cet accordage seront remplacées par des silences.', [result.unplayable])}</p>}
                </>
              )
            )
          )}
        </div>
      )}
    </Modal>
  );
}

/** Notes détectées dans le temps (hauteur en hauteur), avec les temps et les mesures du tempo choisi. */
function PianoRoll({ notes, tempo, offset, beatsPerBar }: { notes: tr.DetectedNote[]; tempo: number; offset: number; beatsPerBar: number }) {
  const W = 640;
  const H = 120;
  const t0 = Math.min(offset, notes[0].start) - 0.1;
  const t1 = Math.max(...notes.map((n) => n.end)) + 0.1;
  const lo = Math.min(...notes.map((n) => n.midi)) - 2;
  const hi = Math.max(...notes.map((n) => n.midi)) + 2;
  const x = (t: number) => ((t - t0) / (t1 - t0)) * W;
  const y = (m: number) => H - ((m - lo) / (hi - lo)) * H;
  const beat = 60 / tempo;
  const lines: Array<{ x: number; bar: boolean; n: number }> = [];
  for (let k = 0; offset + k * beat <= t1 && k < 2000; k++) if (offset + k * beat >= t0) lines.push({ x: x(offset + k * beat), bar: k % beatsPerBar === 0, n: k / beatsPerBar + 1 });
  return (
    <svg className="piano-roll" viewBox={`0 0 ${W} ${H + 14}`} role="img" aria-label={tl('Notes détectées dans le temps')}>
      {lines.map((l, i) => (
        <g key={i}>
          <line x1={l.x} x2={l.x} y1={0} y2={H} className={l.bar ? 'bar' : 'beat'} />
          {l.bar && <text x={l.x + 2} y={H + 11}>{l.n}</text>}
        </g>
      ))}
      {notes.map((n, i) => (
        <rect key={i} x={x(n.start)} y={y(n.midi) - 3} width={Math.max(2, x(n.end) - x(n.start))} height={6} rx={2}>
          <title>{`${tr.noteName(n.midi)} · ${n.start.toFixed(2)} s`}</title>
        </rect>
      ))}
    </svg>
  );
}
