/**
 * Moteur de rendu et de lecture, adossé à alphaTab.
 * Un seul AlphaTabApi pour toute l'application : il dessine la partition
 * (Song → alphaTex → Score) et joue le MIDI généré avec les instruments MuseScore (MS Basic, MIT).
 */
import * as alphaTab from '@coderline/alphatab';
import { AlphaTexError, cursorFromAlphaTabBeat, findAlphaTabBeat, playWrittenLength, stringFromAlphaTabNote, toAlphaTabScore } from '@guitar-lab/alphatab-bridge';
import { createBeat, createNote, createSong, overfullBars, type Cursor, type ReverbType, type Song } from '@guitar-lab/core';
import { useApp } from '../app/store';
import { isPreview } from '../app/platform';
import { bypassEffects, effectsBypassed, installOutputEffects, outputLevels } from './fx';
import { DEFAULT_REVERB, reverbConfig, sendReverb } from './synthReverb';
import { tl } from '@guitar-lab/core';
import { MSBASIC_DRUMS_FILE, MSBASIC_DRUMS_GAIN, MSBASIC_FILES, MSBASIC_PROGRAM_FILE, MSBASIC_PROGRAM_GAIN } from './msBasic';

installOutputEffects();

/** Fichier chargé en premier (guitare acoustique) : il sert de base, les autres instruments s'y ajoutent à la demande. */
const BASE_BANK = MSBASIC_PROGRAM_FILE[25];
const BASE_PATH = `soundfont/msbasic/${MSBASIC_FILES[BASE_BANK]}`;

/** Banque SoundFont complète et intacte : en-tête RIFF « sfbk » et taille exacte. */
function isValidBank(b: Uint8Array): boolean {
  if (b.length < 12) return false;
  const tag = (o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
  const size = b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24);
  return tag(0) === 'RIFF' && tag(8) === 'sfbk' && size + 8 === b.length;
}

/** Lit un fichier de sons livré avec l'app (en base64 dans l'aperçu web, qui ne sert pas les banques). */
async function fetchBank(path: string): Promise<Uint8Array> {
  if (!isPreview()) {
    const res = await fetch(new URL(path, document.baseURI).href);
    if (!res.ok) throw new Error(`${path} : ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }
  const res = await fetch(new URL(`${path}.b64.txt`, document.baseURI).href);
  if (!res.ok) throw new Error(`${path} : ${res.status}`);
  const bin = atob((await res.text()).replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

type Api = alphaTab.AlphaTabApi;

export interface RenderOptions {
  tracks: number[];
  zoom: number;
  layout: 'page' | 'horizontal';
  dark: boolean;
  /** Thème affiché : la partition prend l'encre du thème (palissandre, porcelaine, scène). */
  theme?: 'dark' | 'light' | 'stage';
  /** Portées affichées pour les instruments à cordes. */
  notation: 'tab' | 'both' | 'score';
}

/** Espacement des lignes de tablature (alphaTab : 13 par défaut) : plus aéré, plus facile à viser. */
const TAB_LINE_SPACING = 20;
const TAB_FONT_SIZE = 17;
/** Hauteur réservée (avant zoom) au-dessus de chaque ligne pour l'avertissement de mesure. */
const BAR_TOOL_ROOM = 24;
/**
 * Espace libre (avant zoom) entre la barre de mesure et le bord gauche d'un nombre à deux
 * chiffres sur la première note : alphaTab le fixe à environ 15,5 et aucun réglage ne le change.
 * Les boutons + / − de la mesure tiennent dedans.
 */
export const BAR_START_ROOM = 15;

// Réglages appliqués en direct, sans redessiner. Le panoramique n'en fait pas partie :
// le lecteur ne sait pas le changer en direct, il est donc inscrit dans la partition.
const MIXER_KEYS = new Set(['volume', 'mute', 'solo', 'reverb', 'amp', 'ampGain']);

/** Volume par défaut d'une piste (curseur à 80 %) et volume de base fixe inscrit dans la partition (0-16). */
export const DEFAULT_TRACK_VOLUME = 0.8;
const BASE_TRACK_VOLUME = Math.round(DEFAULT_TRACK_VOLUME * 16);

/** Coefficient qui égalise le niveau de l'instrument de la piste avec celui des autres (voir MSBASIC_PROGRAM_GAIN). */
export function instrumentGain(t: { kind: string; program: number }): number {
  return t.kind === 'drums' ? MSBASIC_DRUMS_GAIN : MSBASIC_PROGRAM_GAIN[t.program] ?? 1;
}

/** Vrai si seuls les réglages de mixage diffèrent (immer garde l'identité du reste). */
function onlyMixerChanged(a: Song, b: Song): boolean {
  if (a.meta !== b.meta || a.masterBars !== b.masterBars || a.tempo !== b.tempo || a.tracks.length !== b.tracks.length) return false;
  return a.tracks.every((ta, i) => {
    const tb = b.tracks[i];
    if (ta === tb) return true;
    return (Object.keys(ta) as Array<keyof typeof ta>).every((k) => MIXER_KEYS.has(k) || ta[k] === tb[k]);
  });
}

/** Encre de la partition selon le thème (mêmes valeurs que --score-ink / --score-soft dans styles.css). */
const SCORE_INK = {
  dark: { ink: '#f4ecdc', soft: '#9a8c7c' },
  light: { ink: '#231b17', soft: '#7a6e63' },
  stage: { ink: '#ffffff', soft: '#bdbdbd' },
} as const;

class Player {
  api: Api | null = null;
  score: alphaTab.model.Score | null = null;
  private lastSong: Song | null = null;
  /**
   * Note à faire entendre. Chaque modification recharge la musique du morceau,
   * et ce rechargement commence par un « stop » qui couperait la note : on
   * attend donc la fin du rechargement (événement midiLoaded) pour la jouer.
   */
  private pendingAudition: { cursor: Cursor; at: number; wholeBeat: boolean } | null = null;
  private unlockAudio = () => {
    // Le navigateur garde le son en veille tant qu'il n'a pas été réveillé
    // pendant un geste de l'utilisateur (clic ou touche).
    try {
      this.api?.player?.output.activate();
    } catch {
      /* lecteur pas encore prêt */
    }
  };
  private lastOpts = '';
  private loopLastTick = 0;
  private onRendered: Array<() => void> = [];

  /**
   * `audio` : ce moteur joue le morceau (un seul dans l'application). Sans son, il ne fait que
   * dessiner (volet droit de l'écran partagé) ; le repérage des clics et des mesures est le même.
   */
  constructor(readonly audio = true) {}

  mount(element: HTMLElement, scrollElement: HTMLElement) {
    if (this.api) this.destroy();
    if (!this.audio) return this.mountDisplayOnly(element);
    const settings = new alphaTab.Settings();
    // Chemins relatifs à la page : fonctionne à la racine (Tauri, dev) comme dans un sous-dossier (aperçu en ligne).
    settings.core.fontDirectory = new URL('font/', document.baseURI).href;
    settings.core.includeNoteBounds = true;
    settings.core.logLevel = alphaTab.LogLevel.Warning;
    settings.player.playerMode = alphaTab.PlayerMode.EnabledSynthesizer;
    // L'aperçu en ligne ne sert pas les .sf2 : la banque y est livrée en base64 (.txt) et décodée ici.
    if (!isPreview()) settings.player.soundFont = new URL(BASE_PATH, document.baseURI).href;
    settings.player.scrollElement = scrollElement;
    // Défilement pendant la lecture : on garde visible la rangée au-dessus de la ligne
    // (compte des temps, poignées ⠿ de déplacement des mesures).
    settings.player.scrollOffsetY = -44;
    // Durée de la montée d'un bend (le reste de la note tient la hauteur atteinte).
    settings.player.songBookBendDuration = 160;
    settings.player.enableCursor = true;
    settings.player.enableAnimatedBeatCursor = true;
    // Les clics servent à l'édition, pas à déplacer la tête de lecture.
    settings.player.enableUserInteraction = false;
    settings.display.padding = [20, 20, 20, 20];
    const api = new alphaTab.AlphaTabApi(element, settings);
    this.api = api;
    // Accès de débogage (outils de test), uniquement en développement.
    if (import.meta.env.DEV) (window as unknown as { __guitarLab: unknown }).__guitarLab = { player: this, alphaTab, store: useApp };

    if (isPreview()) void this.loadPreviewSoundFont(api);
    this.soundStatus.base = isPreview() ? tl('téléchargement (aperçu, base64)') : tl('téléchargement ({0})', [settings.player.soundFont]);
    api.player?.soundFontLoadFailed?.on((e) => {
      this.soundStatus.errors.push(tl('Banque de sons : {0}', [(e as Error)?.message ?? e]));
      console.error('Banque de sons non chargée', e);
    });
    api.soundFontLoaded.on(() => {
      this.soundStatus.loadedEvents++;
      if (this.soundStatus.loadedEvents === 1) {
        this.soundStatus.base = tl('chargée');
        this.soundStatus.musescore.push(MSBASIC_FILES[BASE_BANK].split('.')[0]);
        if (this.lastSong) this.ensureMsBanks(this.lastSong);
      }
      window.dispatchEvent(new CustomEvent('guitarlab:sounds-ready'));
    });
    api.soundFontLoad.on((e) => useApp.getState().setPlayer({ loadingSoundFont: e.total ? e.loaded / e.total : 0 }));
    api.midiLoaded.on(() => {
      // Après chaque mise à jour de la partition : volume, muet et solo de chaque piste.
      if (this.lastSong) {
        this.updateMixer(this.lastSong);
        this.applyReverb(this.lastSong, true);
      }
      this.flushAudition();
    });
    window.addEventListener('keydown', this.unlockAudio, true);
    window.addEventListener('pointerdown', this.unlockAudio, true);
    api.playerReady.on(() => useApp.getState().setPlayer({ ready: true, loadingSoundFont: 1 }));
    // Position de reprise : notée au clic sur pause / ⏮ (voir playPause, stop), ou à la fin
    // du morceau. Jamais à l'annonce d'arrêt du lecteur, qui peut arriver après un clic sur une note.
    api.playerFinished.on(() => this.rememberStopCursor());
    api.playerStateChanged.on((e) => {
      const playing = e.state === alphaTab.synth.PlayerState.Playing;
      if (this.intent === playing) this.intent = null; // ordre confirmé
      useApp.getState().setPlayer({ playing });
      if (!playing && this.pendingStart) {
        const start = this.pendingStart;
        this.pendingStart = null;
        start();
      }
    });
    api.playerPositionChanged.on((e) => {
      const st = useApp.getState();
      st.setPlayer({ currentTime: e.currentTime, endTime: e.endTime });
      // Boucle progressive : à chaque retour en début de boucle, +5 %.
      if (st.player.looping && st.player.progressiveLoop && e.currentTick < this.loopLastTick - 10) {
        const speed = Math.min(1, Math.round((st.player.speed + 0.05) * 100) / 100);
        this.setSpeed(speed);
      }
      this.loopLastTick = e.currentTick;
    });
    api.playedBeatChanged.on((beat) => {
      useApp.getState().setPlayer({ playingBeat: cursorFromAlphaTabBeat(beat) });
      this.expectSound(beat);
    });
    api.playerStateChanged.on((e) => {
      if (e.state === alphaTab.synth.PlayerState.Playing) this.startWatchdog();
      else this.stopWatchdog();
    });
    api.postRenderFinished.on(() => {
      const cbs = this.onRendered;
      this.onRendered = [];
      cbs.forEach((cb) => cb());
      window.dispatchEvent(new CustomEvent('guitarlab:rendered'));
    });
    api.error.on((e) => useApp.getState().notify(`Rendu : ${e.message}`, 'error'));
  }

  /** Moteur d'affichage seul : pas de lecteur, pas de sons, mêmes réglages de dessin. */
  private mountDisplayOnly(element: HTMLElement) {
    const settings = new alphaTab.Settings();
    settings.core.fontDirectory = new URL('font/', document.baseURI).href;
    settings.core.includeNoteBounds = true;
    settings.core.logLevel = alphaTab.LogLevel.Warning;
    settings.player.playerMode = alphaTab.PlayerMode.Disabled;
    settings.display.padding = [20, 20, 20, 20];
    const api = new alphaTab.AlphaTabApi(element, settings);
    this.api = api;
    if (import.meta.env.DEV) (window as unknown as { __guitarLabSide: unknown }).__guitarLabSide = this;
    api.postRenderFinished.on(() => {
      const cbs = this.onRendered;
      this.onRendered = [];
      cbs.forEach((cb) => cb());
      window.dispatchEvent(new CustomEvent('guitarlab:rendered'));
    });
    api.error.on((e) => useApp.getState().notify(tl('Rendu (volet droit) : {0}', [e.message]), 'error'));
  }

  private async loadPreviewSoundFont(api: Api) {
    try {
      api.loadSoundFont(await fetchBank(BASE_PATH), false);
    } catch (e) {
      useApp.getState().notify(tl('Sons indisponibles : {0}', [(e as Error).message]), 'error');
    }
  }

  /** Fichiers MuseScore déjà demandés (index dans MSBASIC_FILES), pour ne les charger qu'une fois. */
  private msRequested = new Set<number>([BASE_BANK]);

  /**
   * Ajoute à la banque de base les instruments MuseScore (MS Basic) utilisés par le morceau :
   * un fichier par groupe d'instruments, chargé seulement quand une piste en a besoin.
   * Dans l'aperçu web, les trois fichiers de cordes d'orchestre (trop lourds) ne sont pas servis.
   */
  private ensureMsBanks(song: Song) {
    const api = this.api;
    if (!api || !this.audio || this.soundStatus.loadedEvents === 0 ) return;
    const wanted = new Set<number>();
    for (const t of song.tracks) wanted.add(t.kind === 'drums' ? MSBASIC_DRUMS_FILE : MSBASIC_PROGRAM_FILE[t.program] ?? -1);
    const missing = [...wanted].filter((i) => i >= 0 && !this.msRequested.has(i));
    if (!missing.length) return;
    missing.forEach((i) => this.msRequested.add(i));
    void Promise.all(
      missing.map(async (i) => {
        try {
          const bytes = await fetchBank(`soundfont/msbasic/${MSBASIC_FILES[i]}`);
          return { i, bytes: isValidBank(bytes) ? bytes : null };
        } catch {
          return { i, bytes: null };
        }
      }),
    ).then((list) => {
      if (this.api !== api) return;
      for (const { i, bytes } of list) {
        if (bytes) {
          api.loadSoundFont(bytes, true);
          this.soundStatus.musescore.push(MSBASIC_FILES[i].split('.')[0]);
        } else this.soundStatus.musescoreMissing.push(MSBASIC_FILES[i].split('.')[0]);
      }
    });
  }

  /** État du chargement des sons, pour le diagnostic. */
  soundStatus = {
    base: tl('pas encore demandée'),
    musescore: [] as string[],
    musescoreMissing: [] as string[],
    loadedEvents: 0,
    errors: [] as string[],
  };

  /**
   * Diagnostic : joue une note isolée (corde 3, frette 7, ronde), avec ou sans bend d'un ton,
   * en passant par exactement le même chemin que le morceau (Song → alphaTex → alphaTab).
   */
  playTestNote(program: number, bend: boolean): string | null {
    const api = this.api;
    if (!api) return tl('lecteur non créé');
    if (!useApp.getState().player.ready) return tl('lecteur pas prêt (sons non chargés)');
    this.unlockAudio();
    const song = createSong({ bars: 1 });
    const t = song.tracks[0];
    t.program = program;
    t.bars[0].voices[0].beats = [{ ...createBeat(1), notes: [{ ...createNote(3, 7), effects: bend ? { bend: { type: 'bend', semitones: 2 } } : {} }] }];
    try {
      const score = toAlphaTabScore(song);
      const note = score.tracks[0].staves[0].bars[0].voices[0].beats[0].notes[0];
      if (bend && !note.hasBend) return tl('le bend n’a pas été transmis au lecteur');
      api.playNote(note);
      return null;
    } catch (e) {
      return tl('erreur : {0}', [(e as Error).message]);
    }
  }

  /** Volume général et état du contexte audio de sortie. */
  outputInfo(): string {
    const api = this.api;
    const out = api?.player?.output as unknown as { context?: AudioContext } | undefined;
    const ctx = out?.context;
    return tl('volume général {0} %, sortie {1}, mode {2}', [Math.round((api?.masterVolume ?? 0) * 100), ctx ? `${ctx.state}, ${ctx.sampleRate} Hz` : tl('non ouverte'), api?.actualPlayerMode ?? '?']);
  }

  destroy() {
    window.removeEventListener('keydown', this.unlockAudio, true);
    window.removeEventListener('pointerdown', this.unlockAudio, true);
    this.api?.destroy();
    this.api = null;
    this.score = null;
    this.lastSong = null;
  }

  /** Redessine si le morceau ou les options ont changé. */
  render(song: Song, opts: RenderOptions) {
    const api = this.api;
    if (!api) return;
    const optsKey = JSON.stringify(opts);
    if (song === this.lastSong && optsKey === this.lastOpts) return;
    const songChanged = song !== this.lastSong && !(this.lastSong && onlyMixerChanged(this.lastSong, song));
    if (!songChanged && optsKey === this.lastOpts) {
      // Seul le mixeur a bougé : pas de re-rendu, mise à jour live.
      this.lastSong = song;
      if (this.audio) {
        this.updateMixer(song);
        this.applyReverb(song);
      }
      return;
    }
    this.lastSong = song;
    this.lastOpts = optsKey;
    this.ensureMsBanks(song);
    try {
      if (songChanged || !this.score) {
        this.score = toAlphaTabScore(song, api.settings);
        // Une mesure plus longue que sa signature est jouée en entier (voir playWrittenLength).
        playWrittenLength(this.score, overfullBars(song));
        // Numéro au-dessus de chaque mesure (et pas seulement en début de ligne).
        this.score.stylesheet.barNumberDisplay = alphaTab.model.BarNumberDisplay.AllBars;
        if (this.audio) this.applyMixer(song, this.score);
      }
      if (this.audio) {
        this.applyReverb(song);
        useApp.getState().setRenderError(null);
      }
    } catch (e) {
      const msg = e instanceof AlphaTexError ? `${e.message}\n${e.diagnostics.join('\n')}` : String(e);
      if (this.audio) useApp.getState().setRenderError(msg);
      console.error(msg, e instanceof AlphaTexError ? e.tex : '');
      return;
    }
    // Les nuances ne s'affichent que si le morceau en contient (sinon alphaTab montre un « f » par défaut).
    const usesDynamics = song.tracks.some((t) => t.bars.some((b) => b.voices.some((v) => v.beats.some((x) => x.effects.dynamic))));
    api.settings.notation.elements.set(alphaTab.NotationElement.EffectDynamics, usesDynamics);
    // Tablature seule / partition seule / les deux (la batterie garde sa portée).
    for (const t of this.score!.tracks) {
      const st = t.staves[0];
      if (st.isPercussion) continue;
      st.showTablature = opts.notation !== 'score';
      st.showStandardNotation = opts.notation !== 'tab';
    }
    const eng = api.settings.display.resources.engravingSettings;
    eng.tabLineSpacing = TAB_LINE_SPACING;
    api.settings.display.resources.tablatureFont = new alphaTab.model.Font('Arial', TAB_FONT_SIZE, alphaTab.model.FontStyle.Plain, alphaTab.model.FontWeight.Bold);
    // De la place au-dessus et en dessous de chaque ligne pour les boutons − / + des mesures.
    // Un peu de place au-dessus de chaque ligne pour l'avertissement « Trop longue / Incomplète ».
    api.settings.display.systemPaddingTop = 10;
    api.settings.display.systemPaddingBottom = 10 + BAR_TOOL_ROOM;
    api.settings.display.firstSystemPaddingTop = BAR_TOOL_ROOM;
    api.settings.display.lastSystemPaddingBottom = 5;
    api.settings.display.scale = opts.zoom;
    api.settings.display.layoutMode = opts.layout === 'page' ? alphaTab.LayoutMode.Page : alphaTab.LayoutMode.Horizontal;
    const res = api.settings.display.resources;
    const palette = SCORE_INK[opts.theme ?? (opts.dark ? 'dark' : 'light')];
    const ink = alphaTab.model.Color.fromJson(palette.ink)!;
    const soft = alphaTab.model.Color.fromJson(palette.soft)!;
    res.mainGlyphColor = ink;
    res.secondaryGlyphColor = soft;
    res.scoreInfoColor = ink;
    res.staffLineColor = soft;
    res.barSeparatorColor = soft;
    res.barNumberColor = soft;
    api.updateSettings();
    api.renderScore(this.score!, opts.tracks.filter((t) => t < this.score!.tracks.length));
  }

  /**
   * Fait entendre la note écrite à cette position. `immediate` : la partition
   * n'a pas changé (même frette réécrite), aucun rechargement n'aura lieu.
   */
  audition(c: Cursor, immediate = false) {
    if (!useApp.getState().auditionNotes) return;
    this.unlockAudio();
    if (immediate) this.playAuditionNote(c, false);
    else this.pendingAudition = { cursor: { ...c }, at: performance.now(), wholeBeat: false };
  }

  /** Fait entendre tout le temps (un accord) après la prochaine mise à jour de la partition. */
  auditionBeat(c: Cursor) {
    if (!useApp.getState().auditionNotes) return;
    this.unlockAudio();
    this.pendingAudition = { cursor: { ...c }, at: performance.now(), wholeBeat: true };
  }

  private flushAudition() {
    const pending = this.pendingAudition;
    this.pendingAudition = null;
    // Une demande trop ancienne ne correspond plus au geste de l'utilisateur.
    if (pending && performance.now() - pending.at < 2000) this.playAuditionNote(pending.cursor, pending.wholeBeat);
  }

  private playAuditionNote(c: Cursor, wholeBeat: boolean) {
    const api = this.api;
    const st = useApp.getState();
    if (!api || !this.score || !st.player.ready || st.player.playing) return;
    const beat = findAlphaTabBeat(this.score, c);
    if (!beat || beat.index !== c.beat) return;
    const note = beat.voice.bar.staff.isPercussion ? beat.notes[0] : beat.notes.find((n) => stringFromAlphaTabNote(n) === c.string);
    try {
      if (wholeBeat && beat.notes.length) api.playBeat(beat);
      else if (note) api.playNote(note);
    } catch {
      /* lecteur pas prêt : on ignore */
    }
  }

  // ------------------------------------------------------------ contrôle du son

  /**
   * Pendant la lecture, on vérifie qu'un temps joué avec des notes produit bien du son.
   * Sinon : effets retirés si ce sont eux qui bloquent, sinon message d'erreur. Une fois le son constaté, on arrête de surveiller.
   */
  private soundHealthy = false;
  private watchdog: number | null = null;
  private expectedSince: number | null = null;
  private levelsSeen = { input: 0, output: 0 };

  private expectSound(beat: alphaTab.model.Beat) {
    if (this.soundHealthy || this.expectedSince !== null || beat.isRest || beat.notes.length === 0) return;
    const pi = beat.voice.bar.staff.track.playbackInfo;
    if (pi.isMute || pi.volume === 0) return;
    this.expectedSince = performance.now();
    this.levelsSeen = { input: 0, output: 0 };
  }

  private startWatchdog() {
    if (this.soundHealthy || this.watchdog !== null) return;
    this.watchdog = window.setInterval(() => this.checkSound(), 150);
  }

  private stopWatchdog() {
    if (this.watchdog !== null) window.clearInterval(this.watchdog);
    this.watchdog = null;
    this.expectedSince = null;
  }

  private checkSound() {
    const lv = outputLevels();
    const ctxRunning = (this.api?.player?.output as unknown as { context?: AudioContext } | undefined)?.context?.state === 'running';
    if (!lv || this.expectedSince === null || !ctxRunning) return;
    const seen = this.levelsSeen;
    seen.input = Number.isNaN(lv.input) || Number.isNaN(seen.input) ? Number.NaN : Math.max(seen.input, lv.input);
    seen.output = Number.isNaN(lv.output) || Number.isNaN(seen.output) ? Number.NaN : Math.max(seen.output, lv.output);
    const AUDIBLE = 0.002;
    if (seen.output > AUDIBLE) {
      this.soundHealthy = true;
      this.stopWatchdog();
      return;
    }
    if (performance.now() - this.expectedSince < 1500) return;
    // Plus d'une seconde de notes jouées sans aucun son en sortie : on cherche la cause.
    this.expectedSince = null;
    const notify = useApp.getState().notify;
    if (!effectsBypassed() && (Number.isNaN(seen.output) || seen.input > AUDIBLE || Number.isNaN(seen.input))) {
      bypassEffects();
      notify(tl('Le son était bloqué par la réverbération : elle est désactivée pour cette séance.'), 'error');
      return;
    }
    this.stopWatchdog();
    this.soundHealthy = true;
    notify(tl('Aucun son ne sort : vérifie le volume de l’ordinateur et la sortie audio du navigateur, puis recharge la page.'), 'error');
  }

  whenRendered(cb: () => void) {
    this.onRendered.push(cb);
  }

  /** Volume / pan / mute / solo : appliqués au Score avant la génération MIDI. */
  private applyMixer(song: Song, score: alphaTab.model.Score) {
    song.tracks.forEach((t, i) => {
      const pi = score.tracks[i]?.playbackInfo;
      if (!pi) return;
      // Volume de base fixe (maximum) : le curseur de volume s'applique en direct, comme un
      // coefficient (updateMixer). Inscrire ici le volume de la piste faisait qu'une piste
      // redessinée à 0 restait muette pour toujours (0 × coefficient = 0).
      pi.volume = BASE_TRACK_VOLUME;
      pi.balance = Math.round((t.pan + 1) * 8);
      pi.isMute = t.mute;
      pi.isSolo = t.solo;
      // Un seul kit de batterie (standard) : la banque MuseScore n'en a pas d'autre.
      pi.program = t.kind === 'drums' ? 0 : t.program;
    });
  }

  /** Effets du morceau (amplis, salle, quantité de réverbération, part de chaque piste) envoyés au synthétiseur. */
  applyReverb(song: Song, force = false) {
    if (!this.audio) return;
    sendReverb(this.api, reverbConfig(song.reverb ?? DEFAULT_REVERB, song.reverbType ?? 'hall', song, this.score), force);
  }

  /** Essai en direct pendant qu'on bouge le curseur (le morceau est mis à jour au relâchement). */
  previewReverb(amount: number, type: ReverbType) {
    if (this.lastSong) sendReverb(this.api, reverbConfig(amount, type, this.lastSong, this.score));
  }

  /** Essai en direct de la part de réverbération d'une piste. */
  previewTrackReverb(track: number, value: number) {
    const song = this.lastSong;
    if (!song) return;
    const tracks = song.tracks.map((t, i) => (i === track ? { ...t, reverb: value } : t));
    sendReverb(this.api, reverbConfig(song.reverb ?? DEFAULT_REVERB, song.reverbType ?? 'hall', { ...song, tracks }, this.score));
  }

  /** Mise à jour live du mixeur sans re-rendu. */
  updateMixer(song: Song) {
    if (!this.audio || !this.api || !this.score) return;
    const tracks = this.score.tracks;
    song.tracks.forEach((t, i) => {
      const at = tracks[i];
      if (!at) return;
      this.api!.changeTrackMute([at], t.mute);
      this.api!.changeTrackSolo([at], t.solo);
      this.api!.changeTrackVolume([at], (t.volume / DEFAULT_TRACK_VOLUME) * instrumentGain(t));
    });
  }

  // ------------------------------------------------------------ transport

  /** Position du curseur d'édition quand la lecture s'est arrêtée (pause, stop ou fin). */
  private resumeKey: string | null = null;
  /**
   * Dernier ordre donné (lecture / arrêt), valable jusqu'à ce que le lecteur le confirme :
   * son annonce arrive avec un léger retard, et un double appui rapide ne doit pas s'annuler.
   */
  private intent: boolean | null = null;

  /** Départ demandé pendant qu'une pause est encore en cours : lancé dès qu'elle est confirmée. */
  private pendingStart: (() => void) | null = null;

  /** Lecture en cours, en tenant compte d'un ordre (pause / lecture) pas encore confirmé. */
  isPlayingNow(): boolean {
    return this.intent ?? useApp.getState().player.playing;
  }

  private static cursorKey(c: Cursor): string {
    return `${c.track}:${c.bar}:${c.voice}:${c.beat}`;
  }

  /** Mémorise la position d'édition au moment où la lecture s'arrête. */
  rememberStopCursor() {
    const s = useApp.getState().history.present;
    this.resumeKey = Player.cursorKey(s.anchor ?? s.cursor) + (s.anchor ? `>${Player.cursorKey(s.cursor)}` : '');
  }

  /**
   * ▶ : si une note a été choisie depuis l'arrêt (clic, flèches, sélection), la lecture
   * part de cette note (ou du début de la sélection) ; sinon elle reprend où elle s'était arrêtée.
   */
  playPause() {
    const api = this.api;
    if (!api) return;
    if (this.isPlayingNow()) {
      this.rememberStopCursor();
      this.intent = false;
      this.pendingStart = null;
      api.pause();
      return;
    }
    const s = useApp.getState().history.present;
    const key = Player.cursorKey(s.anchor ?? s.cursor) + (s.anchor ? `>${Player.cursorKey(s.cursor)}` : '');
    const go = () => {
      if (key !== this.resumeKey) {
        const start = s.anchor && (s.anchor.bar < s.cursor.bar || (s.anchor.bar === s.cursor.bar && s.anchor.beat < s.cursor.beat)) ? s.anchor : s.cursor;
        this.playFrom({ ...s.cursor, bar: start.bar, beat: start.beat });
        return;
      }
      this.intent = true;
      api.play();
    };
    // La pause précédente n'est pas encore confirmée par le lecteur : un déplacement fait
    // maintenant serait écrasé par sa position. On part dès la confirmation.
    if (useApp.getState().player.playing) {
      this.intent = true;
      this.pendingStart = go;
      return;
    }
    go();
  }

  stop() {
    // Après ⏮, ▶ repart du début tant qu'on ne choisit pas une autre note.
    this.rememberStopCursor();
    this.intent = false;
    this.api?.stop();
  }

  playFrom(c: Cursor) {
    const api = this.api;
    if (!api || !this.score) return;
    const beat = findAlphaTabBeat(this.score, { ...c, beat: Math.min(c.beat, Math.max(0, this.beatCount(c) - 1)) });
    if (beat) api.tickPosition = this.playTick(beat);
    this.intent = true;
    api.play();
  }

  /** Pendant la lecture : saute à la note sans interrompre la musique. */
  seekTo(c: Cursor) {
    const api = this.api;
    if (!api || !this.score) return;
    const beat = findAlphaTabBeat(this.score, { ...c, beat: Math.min(c.beat, Math.max(0, this.beatCount(c) - 1)) });
    if (!beat) return;
    api.tickPosition = this.playTick(beat);
  }

  /**
   * Position de lecture réelle d'un temps, en ticks MIDI. Avec des reprises, la musique jouée
   * est plus longue que la partition écrite : la position « écrite » (absolutePlaybackStart)
   * tomberait dans un passage de reprise. alphaTab donne la position du premier passage.
   */
  private playTick(beat: alphaTab.model.Beat): number {
    try {
      return this.api?.tickCache?.getBeatStart(beat) ?? beat.absolutePlaybackStart;
    } catch {
      return beat.absolutePlaybackStart;
    }
  }

  private beatCount(c: Cursor): number {
    const bar = useApp.getState().history.present.song.tracks[c.track]?.bars[c.bar];
    return bar?.voices[c.voice]?.beats.length ?? 0;
  }

  setSpeed(speed: number) {
    if (this.api) this.api.playbackSpeed = speed;
    useApp.getState().setPlayer({ speed });
  }

  setMetronome(on: boolean) {
    if (this.api) this.api.metronomeVolume = on ? 1 : 0;
    useApp.getState().setPlayer({ metronome: on });
  }

  setCountIn(on: boolean) {
    if (this.api) this.api.countInVolume = on ? 1 : 0;
    useApp.getState().setPlayer({ countIn: on });
  }

  /** Boucle entre deux positions (bornes incluses). */
  setLoop(from: Cursor | null, to: Cursor | null) {
    const api = this.api;
    if (!api) return;
    if (!from || !to || !this.score) {
      api.playbackRange = null;
      api.isLooping = false;
      useApp.getState().setPlayer({ looping: false });
      return;
    }
    const a = findAlphaTabBeat(this.score, from);
    const b = findAlphaTabBeat(this.score, to);
    if (!a || !b) return;
    const range = new alphaTab.synth.PlaybackRange();
    const ta = this.playTick(a);
    const tb = this.playTick(b);
    range.startTick = Math.min(ta, tb);
    range.endTick = Math.max(ta + a.playbackDuration, tb + b.playbackDuration);
    api.playbackRange = range;
    api.isLooping = true;
    api.tickPosition = range.startTick;
    useApp.getState().setPlayer({ looping: true });
  }

  print() {
    if (isPreview()) {
      useApp.getState().notify(tl('L’impression et l’export PDF sont disponibles dans l’application desktop.'), 'error');
      return;
    }
    this.api?.print(undefined, { display: { scale: 0.9 } });
  }

  /**
   * Position d'édition sous la souris : temps (ou emplacement d'ajout en fin de mesure)
   * et corde, déduite de la ligne de tablature la plus proche.
   * `x`, `y` sont relatifs au conteneur alphaTab.
   */
  hitTest(x: number, y: number, song: Song): (Omit<Cursor, 'string'> & { string?: number }) | null {
    const api = this.api;
    const lookup = api?.boundsLookup;
    if (!api || !lookup || !this.score) return null;
    const beat = lookup.getBeatAtPos(x, y);
    if (!beat) return null;
    const base = cursorFromAlphaTabBeat(beat);
    const all = lookup.findBeats(beat) ?? [];
    const modelBeats = song.tracks[base.track]?.bars[base.bar]?.voices[base.voice]?.beats ?? [];
    // Une mesure vide du modèle est dessinée avec des silences de remplissage : on vise le début.
    let beatIndex = modelBeats.length === 0 ? 0 : Math.min(base.beat, modelBeats.length);
    const right = Math.max(...all.map((b) => b.realBounds.x + b.realBounds.w));
    if (modelBeats.length > 0 && base.beat === modelBeats.length - 1 && x > right) beatIndex = modelBeats.length;
    // Corde : portée de tablature contenant le clic (la plus basse du système).
    const staff = beat.voice.bar.staff;
    let string: number | undefined;
    if (staff.showTablature && !staff.isPercussion) {
      const n = staff.tuning.length;
      for (const bb of all) {
        const r = bb.barBounds.realBounds;
        const sp = n > 1 ? r.h / (n - 1) : r.h;
        if (y >= r.y - sp * 0.8 && y <= r.y + r.h + sp * 0.8) {
          string = Math.max(1, Math.min(n, Math.round((y - r.y) / sp) + 1));
        }
      }
    }
    return { ...base, beat: beatIndex, string };
  }

  /**
   * Rectangle d'une mesure (toutes portées de la piste), relatif au conteneur alphaTab,
   * et étendue verticale de tout ce qui est dessiné sur sa ligne (`top`, `bottom`).
   */
  barRect(
    track: number,
    bar: number,
  ): { x: number; y: number; w: number; h: number; top: number; bottom: number; staffY: number; staffH: number; lines: number } | null {
    const lookup = this.api?.boundsLookup;
    const first = this.score?.tracks[track]?.staves[0]?.bars[bar]?.voices[0]?.beats[0];
    if (!lookup || !first) return null;
    const all = lookup.findBeats(first);
    if (!all?.length) return null;
    const rs = all.map((b) => b.barBounds.realBounds);
    const x = Math.min(...rs.map((r) => r.x));
    const y = Math.min(...rs.map((r) => r.y));
    // La ligne (système) couvre tout ce qui est dessiné — tempo, effets, queues de rythme.
    // Dans les limites d'alphaTab, sa marge basse est incluse (pas sa marge haute) : on la retire.
    const mb = all[0].barBounds.masterBarBounds;
    const sys = mb.realBounds;
    const systems = lookup.staffSystems;
    const display = this.api!.settings.display;
    // La dernière ligne n'inclut pas sa marge basse dans ses limites.
    const isLast = mb.staffSystemBounds === systems[systems.length - 1];
    const padBottom = isLast ? 0 : display.systemPaddingBottom * display.scale;
    // Portée la plus basse (la tablature quand elle est affichée) : ses lignes servent de repère.
    const lowest = [...rs].sort((a, b) => a.y - b.y).at(-1)!;
    const staff = first.voice.bar.staff;
    const lines = staff.showTablature && !staff.isPercussion ? staff.tuning.length : 5;
    return {
      x,
      y,
      w: Math.max(...rs.map((r) => r.x + r.w)) - x,
      h: Math.max(...rs.map((r) => r.y + r.h)) - y,
      top: sys.y,
      bottom: sys.y + sys.h - padBottom,
      staffY: lowest.y,
      staffH: lowest.h,
      lines,
    };
  }

  /** Rectangle (relatif au conteneur alphaTab) du temps et de la note sous le curseur. */
  cursorBounds(c: Cursor): { beat: alphaTab.rendering.Bounds; note?: alphaTab.rendering.Bounds; bar?: alphaTab.rendering.Bounds; stringY?: number } | null {
    const api = this.api;
    if (!api || !this.score) return null;
    const lookup = api.boundsLookup;
    if (!lookup) return null;
    const bar = this.score.tracks[c.track]?.staves[0]?.bars[c.bar];
    if (!bar) return null;
    // Voix absente du rendu (voix 2 vide) : on se cale sur la voix 1.
    const voice = bar.voices[c.voice] ?? bar.voices[0];
    const beats = voice.beats;
    const append = c.beat >= beats.length;
    const beat = beats[Math.min(c.beat, beats.length - 1)];
    // Un temps a des bornes par portée (partition, tablature) : on les réunit.
    const all = beat ? lookup.findBeats(beat) ?? [] : [];
    if (all.length === 0) return null;
    const union = (rs: alphaTab.rendering.Bounds[]) => {
      const x = Math.min(...rs.map((r) => r.x));
      const y = Math.min(...rs.map((r) => r.y));
      return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y } as alphaTab.rendering.Bounds;
    };
    const beatRect = union(all.map((b) => b.realBounds));
    const barBounds = union(all.map((b) => b.barBounds.realBounds));
    if (append) {
      const x = beatRect.x + beatRect.w;
      return { beat: { x, y: beatRect.y, w: Math.max(14, Math.min(40, barBounds.x + barBounds.w - x - 4)), h: beatRect.h } as alphaTab.rendering.Bounds, bar: barBounds, stringY: this.stringY(c, beats, lookup) };
    }
    // Note : de préférence la frette sur la tablature (dernière portée).
    let noteBounds: alphaTab.rendering.Bounds | undefined;
    for (const bb of all) {
      const nb = bb.notes?.find((n) => stringFromAlphaTabNote(n.note) === c.string)?.noteHeadBounds;
      if (nb) noteBounds = nb;
    }
    return { beat: beatRect, note: noteBounds, bar: barBounds, stringY: this.stringY(c, beats, lookup) };
  }

  /** Ordonnée de la corde du curseur sur la portée de tablature (la plus basse du système). */
  private stringY(c: Cursor, beats: alphaTab.model.Beat[], lookup: alphaTab.rendering.BoundsLookup): number | undefined {
    const staff = this.score?.tracks[c.track]?.staves[0];
    if (!staff || !staff.showTablature || staff.isPercussion || beats.length === 0) return undefined;
    const all = lookup.findBeats(beats[Math.min(c.beat, beats.length - 1)]);
    if (!all?.length) return undefined;
    const r = [...all].sort((a, b) => a.barBounds.realBounds.y - b.barBounds.realBounds.y).at(-1)!.barBounds.realBounds;
    const n = staff.tuning.length;
    return r.y + ((c.string - 1) * r.h) / Math.max(1, n - 1);
  }
}

export const player = new Player();
/** Volet droit de l'écran partagé : dessin seulement, la lecture reste au moteur principal. */
export const sidePlayer = new Player(false);
