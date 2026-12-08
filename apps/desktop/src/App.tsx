import { useEffect, useRef } from 'react';
import { featureStats } from '@guitar-lab/features';
import { restoreAutosave, startAutosave } from './app/autosave';
import { installKeyboard } from './app/keyboard';
import { useApp, useEditor } from './app/store';
import { BarDialog } from './components/BarDialog';
import { CommandPalette } from './components/CommandPalette';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Fretboard } from './components/Fretboard';
import { HelpDialog } from './components/HelpDialog';
import { ChordDialog } from './components/ChordDialog';
import { LibraryDialog } from './components/LibraryDialog';
import { AudioExportDialog } from './components/AudioExportDialog';
import { SoundDiagnosticDialog } from './components/SoundDiagnosticDialog';
import { MenuBar } from './components/MenuBar';
import { Modal } from './components/Modal';
import { RoadmapDialog } from './components/RoadmapDialog';
import { ScoreArea } from './components/SplitView';
import { SectionsPanel } from './components/SectionsPanel';
import { CommentsPanel } from './components/CommentsPanel';
import { ShortcutsDialog } from './components/ShortcutsDialog';
import { SongDialog } from './components/SongDialog';
import { Toolbar } from './components/Toolbar';
import { TrackDialog } from './components/TrackDialog';
import { TrackPanel } from './components/TrackPanel';
import { TranscribeDialog } from './components/TranscribeDialog';
import { VersionsDialog } from './components/VersionsDialog';
import { ShareDialog } from './components/ShareDialog';
import { CoEditDialog } from './components/CoEditDialog';
import { CoChip } from './components/CoChip';
import { readInviteFromUrl, useCollab } from './app/collab';
import { AssembleDialog } from './components/AssembleDialog';
import { Transport } from './components/Transport';
import { TunerDialog } from './components/TunerDialog';
import { tl } from '@guitar-lab/core';

function Toast() {
  const toast = useApp((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => useApp.setState({ toast: null }), toast.kind === 'error' ? 7000 : 3000);
    return () => clearTimeout(id);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
      {toast.text}
    </div>
  );
}

function About() {
  const s = featureStats().all;
  return (
    <Modal title={tl('Guitar Lab')}>
      <p>{tl('Éditeur de tablatures et partitions pour guitaristes, bassistes et musiciens professionnels.')}</p>
      <p className="hint">{tl('Version {0} · {1} fonctionnalités faites, {2} partielles, {3} en squelette sur {4}. Rendu et lecture : alphaTab (MPL-2.0), police Bravura (SIL OFL), sons SONiVOX et MuseScore General (MIT, S. Christian Collins, Frank Wen et autres).', [__APP_VERSION__, s.done, s.partial, s.skeleton, s.total])}</p>
      <p className="hint">
        {tl('Logiciel libre sous licence GNU AGPL v3 : vous pouvez lire, modifier et partager le code source (')}<a href="https://github.com/simon-rosa/guitar-lab" target="_blank" rel="noreferrer">{tl('github.com/simon-rosa/guitar-lab')}</a>
        {tl('). Copyright © 2026 Simon Rosa.')}</p>
    </Modal>
  );
}

export function App() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const theme = useApp((s) => s.theme);
  const dialog = useApp((s) => s.dialog);
  const showFretboard = useApp((s) => s.showFretboard);
  const dirty = useApp((s) => s.dirty);
  const fileName = useApp((s) => s.fileName);
  const title = useEditor().song.meta.title;
  const playing = useApp((s) => s.player.playing);

  useEffect(() => {
    restoreAutosave();
    if (!useApp.getState().welcomeDone) useApp.getState().openDialog('help');
    const stopSave = startAutosave();
    const stopKeys = installKeyboard(() => scrollRef.current);
    // Quelle que soit la façon de fermer le guide (bouton, ✕, Échap), il ne se rouvre plus tout seul.
    const stopWelcome = useApp.subscribe((s, prev) => {
      if (prev.dialog === 'help' && s.dialog !== 'help' && !s.welcomeDone) s.setPrefs({ welcomeDone: true });
    });
    return () => {
      stopSave();
      stopKeys();
      stopWelcome();
    };
  }, []);

  useEffect(() => {
    const invite = readInviteFromUrl();
    if (invite) {
      useCollab.setState({ pendingInvite: invite });
      useApp.getState().openDialog('coedit');
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.title = tl('{0}{1} — Guitar Lab', [dirty ? '• ' : '', title]);
  }, [dirty, title]);

  return (
    <div className={`app${playing ? ' playing' : ''}`}>
      <MenuBar
        right={
          <>
            <CoChip />
          <button type="button" className="doc-title" onClick={() => useApp.getState().openDialog('song')} title={tl('Informations du morceau')}>
            {title}
            {fileName && <span className="file">{fileName}</span>}
            {dirty && <span className="dirty" aria-label={tl('modifications non enregistrées')}>●</span>}
          </button>
          </>
        }
      />
      <Toolbar />
      <div className="workspace">
        <aside className="sidebar">
          <TrackPanel />
          <SectionsPanel />
          <CommentsPanel />
        </aside>
        <main className="center">
          <ScoreArea scrollRef={scrollRef} />
          {showFretboard && <Fretboard />}
        </main>
      </div>
      <Transport />
      {dialog === 'bar' && <BarDialog />}
      {dialog === 'track' && <TrackDialog />}
      {dialog === 'song' && <SongDialog />}
      {dialog === 'shortcuts' && <ShortcutsDialog />}
      {dialog === 'palette' && <CommandPalette />}
      {dialog === 'tuner' && <TunerDialog />}
      {dialog === 'transcribe' && <TranscribeDialog />}
      {dialog === 'versions' && <VersionsDialog />}
      {dialog === 'share' && <ShareDialog />}
      {dialog === 'coedit' && <CoEditDialog />}
      {dialog === 'assemble' && <AssembleDialog />}
      {dialog === 'roadmap' && <RoadmapDialog />}
      {dialog === 'about' && <About />}
      {dialog === 'help' && <HelpDialog />}
      {dialog === 'chord' && <ChordDialog />}
      {dialog === 'library' && <LibraryDialog />}
      {dialog === 'audio' && <AudioExportDialog />}
      {dialog === 'soundDiag' && <SoundDiagnosticDialog />}
      <ConfirmDialog />
      <Toast />
    </div>
  );
}
