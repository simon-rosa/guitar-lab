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
import { audioContextsInfo, effectsBypassed, measureOutput } from '../audio/fx';
import { player } from '../audio/player';
import { Modal } from './Modal';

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

/** Joue une note de test et mesure pendant 1,4 s. */
async function runTest(label: string, program: number, bend: boolean): Promise<TestResult> {
  const error = player.playTestNote(program, bend);
  const samples: Sample[] = [];
  if (!error) {
    const t0 = performance.now();
    while (performance.now() - t0 < 1400) {
      await wait(70);
      const m = measureOutput();
      samples.push({ t: Math.round(performance.now() - t0), ...m });
    }
  }
  await wait(400);
  return { label, error, samples };
}

const peak = (s: Sample[], k: 'input' | 'output') => s.reduce((m, x) => (Number.isNaN(x[k]) ? Number.NaN : Math.max(m, x[k])), 0);
const fmtLevel = (v: number) => (Number.isNaN(v) ? 'signal corrompu (NaN)' : v < 0.002 ? `silence (${v.toFixed(4)})` : `${v.toFixed(3)}`);
/** Hauteur au démarrage de la note (première mesure audible) et une fois le bend terminé (0,4 s après). */
function pitches(s: Sample[]): { start: number; held: number } {
  const first = s.find((x) => x.pitch > 0);
  if (!first) return { start: 0, held: 0 };
  const later = s.filter((x) => x.t >= first.t + 400 && x.pitch > 0).map((x) => x.pitch).sort((a, b) => a - b);
  return { start: first.pitch, held: later.length ? later[Math.floor(later.length / 2)] : 0 };
}

function verdict(simple: TestResult, bend: TestResult): string {
  if (simple.error) return `Le lecteur refuse de jouer une note : ${simple.error}.`;
  const inS = peak(simple.samples, 'input');
  const outS = peak(simple.samples, 'output');
  if (Number.isNaN(inS) || Number.isNaN(outS)) return 'Le signal audio est corrompu (valeurs invalides) : le son ne peut pas sortir.';
  if (inS < 0.002) return 'Le synthétiseur ne produit aucun son : le problème est avant la sortie (banque de sons ou moteur de lecture).';
  if (outS < 0.002) return 'Le synthétiseur produit du son, mais il est perdu dans la chaîne d’effets (réverbération / compresseur) avant la carte son.';
  const { start: p0, held: p1 } = pitches(bend.samples);
  const ratio = p0 && p1 ? p1 / p0 : 0;
  if (bend.error) return `Le son sort, mais la note avec bend ne peut pas être jouée : ${bend.error}.`;
  if (!(ratio > 1.07)) return `Le son sort, mais la hauteur ne monte pas pendant le bend (${p0 || '?'} Hz → ${p1 || '?'} Hz) : le problème est dans le jeu du bend.`;
  return 'L’application envoie bien le son à Windows, bend compris. Si vous n’entendez rien, le son est coupé après l’application : périphérique de sortie, volume de « Guitar Lab » dans le mélangeur de volume de Windows, casque ou haut-parleurs.';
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
    lines.push('=== Diagnostic du son — Guitar Lab ===');
    lines.push(`Version : ${__APP_VERSION__}`);
    lines.push(`Environnement : ${isTauri() ? 'application Windows / desktop' : isPreview() ? 'aperçu web' : 'navigateur'}`);
    lines.push(`Navigateur intégré : ${navigator.userAgent}`);
    lines.push(`Lecteur prêt : ${st.player.ready ? 'oui' : 'non'} · lecture en cours : ${st.player.playing ? 'oui' : 'non'}`);
    lines.push(`Banque de base (SONiVOX) : ${player.soundStatus.base} · événements de chargement : ${player.soundStatus.loadedEvents}`);
    lines.push(`Instruments réalistes : ${player.soundStatus.realistic}`);
    lines.push(`Effets : ${effectsBypassed() ? 'contournés' : 'actifs'} · réverbération du morceau : ${Math.round((getEditor().song.reverb ?? 0.25) * 100)} %`);
    lines.push(`Sortie : ${player.outputInfo()}`);
    lines.push(`Piste courante : ${track.name} · son ${GM_PROGRAMS[track.program] ?? track.program} (${track.program}) · volume ${Math.round(track.volume * 100)} %${track.mute ? ' · MUETTE' : ''}${track.solo ? ' · solo' : ''}`);
    lines.push(`Entendre les notes à la saisie : ${st.auditionNotes ? 'activé' : 'DÉSACTIVÉ'}`);
    lines.push('');

    const simple = await runTest('Note simple (guitare clean, corde 3 frette 7)', 27, false);
    const bend = await runTest('Note avec bend d’un ton (guitare clean)', 27, true);
    const own = track.kind !== 'drums' && track.program !== 27 ? await runTest(`Note avec bend, son de la piste (${track.program})`, track.program, true) : null;
    for (const r of [simple, bend, own].filter(Boolean) as TestResult[]) {
      lines.push(`--- ${r.label}`);
      if (r.error) {
        lines.push(`  ✗ ${r.error}`);
        continue;
      }
      lines.push(`  Niveau produit par le synthétiseur : ${fmtLevel(peak(r.samples, 'input'))}`);
      lines.push(`  Niveau envoyé à la carte son     : ${fmtLevel(peak(r.samples, 'output'))}`);
      const p = pitches(r.samples);
      lines.push(`  Hauteur au départ de la note : ${p.start || '—'} Hz · 0,4 s plus tard : ${p.held || '—'} Hz (sans bend ≈ 294 Hz, bend d’un ton ≈ 330 Hz)`);
      lines.push(`  Mesures : ${r.samples.map((x) => `${x.t}ms:${Number.isNaN(x.output) ? 'NaN' : x.output.toFixed(3)}/${x.pitch}Hz`).join(' ')}`);
    }
    lines.push('');
    lines.push(`Sorties audio après le test : ${audioContextsInfo().join(' | ') || 'aucune (le son n’a jamais été lancé)'}`);
    lines.push(`>>> Conclusion : ${verdict(simple, bend)}`);
    lines.push('');
    const log = logEntries();
    lines.push(`Journal (${log.length} entrées) :`);
    for (const e of log.slice(-30)) lines.push(`  [${(e.t / 1000).toFixed(1)} s] ${e.level === 'error' ? 'ERREUR' : e.level === 'warn' ? 'alerte' : 'info'} : ${e.text}`);
    if (!log.length) lines.push('  (aucune erreur ni alerte)');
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
      title="Diagnostic du son"
      wide
      footer={
        <>
          {report && (
            <button type="button" className="ghost" onClick={() => void copy()}>
              {copied ? 'Rapport copié ✓' : 'Copier le rapport'}
            </button>
          )}
          <button type="button" className="primary" disabled={running} onClick={() => void run()}>
            {running ? 'Test en cours… (3 notes)' : report ? 'Relancer le test' : 'Lancer le test'}
          </button>
        </>
      }
    >
      <p className="muted">
        Le test joue trois notes (une note simple, puis deux notes avec bend) et mesure à chaque étape si le son est produit, s’il
        arrive jusqu’à la carte son, et si sa hauteur monte pendant le bend. Montez un peu le volume : vous devriez entendre les notes.
        Rien n’est modifié.
      </p>
      {report && <textarea className="diag-report" readOnly value={report} rows={18} spellCheck={false} />}
    </Modal>
  );
}
