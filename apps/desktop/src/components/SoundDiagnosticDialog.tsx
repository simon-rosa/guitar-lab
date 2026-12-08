/**
 * Diagnostic du son : mesure, sur la machine de l'utilisateur, chaque étape entre le
 * synthétiseur et la sortie audio, puis rédige un rapport à copier. Ne corrige rien.
 *
 * Ce que les mesures peuvent voir : le signal produit par le synthétiseur (avant effets)
 * et le signal envoyé à la carte son (après effets). Ce qu'elles ne voient pas : ce que
 * Windows fait ensuite (périphérique de sortie, volume de l'application, casque…).
 */
import { useState } from 'react';
import { GM_PROGRAMS } from '@guitar-lab/core';
import { logEntries } from '../app/diagnostics';
import { isPreview, isTauri } from '../app/platform';
import { getEditor, useApp } from '../app/store';
import { audioContextsInfo, effectsBypassed, measureOutput, probeEffects } from '../audio/fx';
import { basicSoundsOnly, player } from '../audio/player';
import { Modal } from './Modal';
import { tl } from '@guitar-lab/core';

interface Sample {
  t: number;
  input: number;
  output: number;
  pitch: number;
}

interface TestResult {
  label: string;
  error: string | null;
  samples: Sample[];
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lance une action sonore et mesure pendant `ms` millisecondes. */
async function measureDuring(label: string, start: () => string | null, ms = 1400, stop?: () => void): Promise<TestResult> {
  const error = start();
  const samples: Sample[] = [];
  if (!error) {
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      await wait(70);
      const m = measureOutput();
      samples.push({ t: Math.round(performance.now() - t0), ...m });
    }
  }
  stop?.();
  await wait(500);
  return { label, error, samples };
}

/** Joue une note de test et mesure pendant 1,4 s. */
function runTest(label: string, program: number, bend: boolean): Promise<TestResult> {
  return measureDuring(label, () => player.playTestNote(program, bend));
}

const peak = (s: Sample[], k: 'input' | 'output') => s.reduce((m, x) => (Number.isNaN(x[k]) ? Number.NaN : Math.max(m, x[k])), 0);
const fmtLevel = (v: number) => (Number.isNaN(v) ? tl('signal corrompu (NaN)') : v < 0.002 ? tl('silence ({0})', [v.toFixed(4)]) : `${v.toFixed(3)}`);
/** Hauteur au démarrage de la note (première mesure audible) et une fois le bend terminé (0,4 s après). */
function pitches(s: Sample[]): { start: number; held: number } {
  const first = s.find((x) => x.pitch > 0);
  if (!first) return { start: 0, held: 0 };
  const later = s.filter((x) => x.t >= first.t + 400 && x.pitch > 0).map((x) => x.pitch).sort((a, b) => a - b);
  return { start: first.pitch, held: later.length ? later[Math.floor(later.length / 2)] : 0 };
}

type Probe = Awaited<ReturnType<typeof probeEffects>>;

function verdict(probe: Probe, simple: TestResult, bend: TestResult, song: TestResult | null): string[] {
  const out: string[] = [];
  if (probe && (Number.isNaN(probe.idleOut) || Number.isNaN(probe.idleIn))) {
    out.push(tl('AVANT le test, la sortie audio contenait déjà des valeurs invalides (NaN) : le son était bloqué en permanence, quoi que vous jouiez. C’est la cause du silence.'));
  }
  if (probe && Number.isNaN(probe.tone)) out.push(tl('Un son pur envoyé dans la réverbération ressort invalide (NaN) : la chaîne d’effets est bloquée.'));
  else if (probe && probe.tone < 0.002) out.push(tl('Un son pur envoyé dans la réverbération ne ressort pas : la chaîne d’effets coupe le son.'));
  const synthIn = peak(simple.samples, 'input');
  if (simple.error) out.push(tl('Le lecteur refuse de jouer une note : {0}.', [simple.error]));
  else if (Number.isNaN(synthIn)) out.push(tl('Le synthétiseur produit des valeurs invalides (NaN) avec le son de votre piste.'));
  else if (synthIn < 0.002) out.push(tl('Le synthétiseur ne produit aucun son avec le son de votre piste.'));
  if (song && !song.error) {
    const sIn = peak(song.samples, 'input');
    if (Number.isNaN(sIn)) out.push(tl('La lecture de votre morceau produit des valeurs invalides (NaN).'));
    else if (sIn < 0.002) out.push(tl('La lecture de votre morceau (début) ne produit aucun son au synthétiseur.'));
  }
  const { start: p0, held: p1 } = pitches(bend.samples);
  if (!bend.error && peak(bend.samples, 'input') > 0.002 && !(p0 && p1 && p1 / p0 > 1.07)) out.push(tl('La hauteur ne monte pas pendant le bend ({0} Hz → {1} Hz).', [p0 || '?', p1 || '?']));
  const outS = peak(simple.samples, 'output');
  if (!out.length && outS > 0.002) out.push(tl('Tout fonctionne dans l’application : le son, bend compris, est bien envoyé à Windows. Si vous n’entendez rien, il est coupé après l’application (périphérique de sortie, volume de « Guitar Lab » dans le mélangeur de Windows).'));
  if (!out.length) out.push(tl('Résultat incomplet : copiez le rapport tel quel.'));
  return out;
}

export function SoundDiagnosticDialog() {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const run = async () => {
    setRunning(true);
    setCopied(false);
    const st = useApp.getState();
    const track = getEditor().song.tracks[getEditor().cursor.track];
    const lines: string[] = [];
    lines.push(tl('=== Diagnostic du son — Guitar Lab ==='));
    lines.push(`Version : ${__APP_VERSION__}`);
    lines.push(`Environnement : ${isTauri() ? tl('application Windows / desktop') : isPreview() ? tl('aperçu web') : 'navigateur'}`);
    lines.push(tl('Navigateur intégré : {0}', [navigator.userAgent]));
    lines.push(tl('Lecteur prêt : {0} · lecture en cours : {1}', [st.player.ready ? tl('oui') : tl('non'), st.player.playing ? tl('oui') : tl('non')]));
    lines.push(tl('Banque de base (SONiVOX) : {0} · événements de chargement : {1}', [player.soundStatus.base, player.soundStatus.loadedEvents]));
    lines.push(tl('Instruments MuseScore : {0} · chargés : {1} · absents : {2}', [basicSoundsOnly() ? tl('désactivés') : tl('activés'), player.soundStatus.musescore.join(', ') || '—', player.soundStatus.musescoreMissing.join(', ') || '—']));
    lines.push(tl('Effets : {0} · réverbération du morceau : {1} %', [effectsBypassed() ? tl('contournés') : 'actifs', Math.round((getEditor().song.reverb ?? 0.25) * 100)]));
    lines.push(`Sortie : ${player.outputInfo()}`);
    lines.push(tl('Piste courante : {0} · son {1} ({2}) · volume {3} %{4}{5}', [track.name, GM_PROGRAMS[track.program] ?? track.program, track.program, Math.round(track.volume * 100), track.mute ? tl(' · MUETTE') : '', track.solo ? tl(' · solo') : '']));
    lines.push(tl('Entendre les notes à la saisie : {0}', [st.auditionNotes ? tl('activé') : tl('DÉSACTIVÉ')]));
    lines.push('');

    // 1. Avant toute note : la sortie est-elle déjà bloquée ? Les effets laissent-ils passer un son pur ?
    const probe = await probeEffects();
    if (!probe) lines.push(tl('Effets : aucune sortie audio ouverte avant le test (le son n’a pas encore été lancé dans cette séance).'));
    else {
      lines.push(tl('--- Avant le test (au repos)'));
      lines.push(tl('  Entrée des effets : {0} · sortie vers la carte son : {1}', [fmtLevel(probe.idleIn), fmtLevel(probe.idleOut)]));
      lines.push(tl('  Son pur 440 Hz injecté dans les effets → sortie : {0}', [fmtLevel(probe.tone)]));
    }
    // 2. Notes de test avec le son de la piste (déjà préparé par le lecteur), puis le début du morceau.
    const program = track.kind === 'drums' ? 27 : track.program;
    const simple = await runTest(tl('Note simple, son de la piste ({0}), corde 3 frette 7', [program]), program, false);
    const bend = await runTest(tl('Note avec bend d’un ton, son de la piste ({0})', [program]), program, true);
    const song = await measureDuring(
      tl('Lecture du morceau depuis la mesure 1 (2 s)'),
      () => {
        if (!st.player.ready) return tl('lecteur pas prêt');
        player.playFrom({ ...getEditor().cursor, bar: 0, beat: 0 });
        return null;
      },
      2000,
      () => player.stop(),
    );
    for (const r of [simple, bend, song]) {
      lines.push(`--- ${r.label}`);
      if (r.error) {
        lines.push(`  ✗ ${r.error}`);
        continue;
      }
      lines.push(tl('  Niveau produit par le synthétiseur : {0}', [fmtLevel(peak(r.samples, 'input'))]));
      lines.push(tl('  Niveau envoyé à la carte son     : {0}', [fmtLevel(peak(r.samples, 'output'))]));
      const p = pitches(r.samples);
      lines.push(tl('  Hauteur au départ de la note : {0} Hz · 0,4 s plus tard : {1} Hz (sans bend ≈ 294 Hz, bend d’un ton ≈ 330 Hz)', [p.start || '—', p.held || '—']));
      lines.push(tl('  Mesures : {0}', [r.samples.map((x) => `${x.t}ms:${Number.isNaN(x.output) ? 'NaN' : x.output.toFixed(3)}/${x.pitch}Hz`).join(' ')]));
    }
    lines.push('');
    lines.push(tl('Sorties audio après le test : {0}', [audioContextsInfo().join(' | ') || tl('aucune (le son n’a jamais été lancé)')]));
    for (const v of verdict(probe, simple, bend, song)) lines.push(`>>> ${v}`);
    lines.push('');
    const log = logEntries();
    lines.push(tl('Journal ({0} entrées) :', [log.length]));
    for (const e of log.slice(-30)) lines.push(`  [${(e.t / 1000).toFixed(1)} s] ${e.level === 'error' ? tl('ERREUR') : e.level === 'warn' ? 'alerte' : 'info'} : ${e.text}`);
    if (!log.length) lines.push(tl('  (aucune erreur ni alerte)'));
    setReport(lines.join('\n'));
    setRunning(false);
  };

  const copy = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
    } catch {
      // Presse-papiers refusé : on sélectionne le texte pour un Ctrl+C manuel.
      const el = document.querySelector<HTMLTextAreaElement>('.diag-report');
      el?.select();
    }
  };

  return (
    <Modal
      title={tl('Diagnostic du son')}
      wide
      footer={
        <>
          {report && (
            <button type="button" className="ghost" onClick={() => void copy()}>
              {copied ? tl('Rapport copié ✓') : tl('Copier le rapport')}
            </button>
          )}
          <button type="button" className="primary" disabled={running} onClick={() => void run()}>
            {running ? tl('Test en cours… (8 s)') : report ? tl('Relancer le test') : tl('Lancer le test')}
          </button>
        </>
      }
    >
      <p className="muted">
        {tl('Le test vérifie d’abord la sortie au repos et la réverbération (son pur), puis joue deux notes avec le son de votre piste (simple, puis avec bend) et 2 secondes du début de votre morceau. Il mesure à chaque étape si le son est produit, s’il arrive jusqu’à la carte son, et si sa hauteur monte pendant le bend. Ne touchez à rien pendant le test (environ 8 secondes). Rien n’est modifié.')}</p>
      {report && <textarea className="diag-report" readOnly value={report} rows={18} spellCheck={false} />}
    </Modal>
  );
}
