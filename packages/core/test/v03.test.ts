import { describe, expect, it } from 'vitest';
import {
  applyChord,
  CHORD_QUALITIES,
  createEditorState,
  createSong,
  duplicateBars,
  findVoicings,
  playbackBarOrder,
  setCursor,
  setFret,
  setNoteEffect,
  songToAlphaTex,
  updateMasterBar,
  voicingLabel,
  type EditorState,
} from '../src';

const q = (id: string) => CHORD_QUALITIES.find((x) => x.id === id)!;
const STD = [64, 59, 55, 50, 45, 40];

describe('bibliothèque d’accords', () => {
  it('propose d’abord les accords ouverts classiques en accordage standard', () => {
    expect(voicingLabel(findVoicings(STD, 'C', q('maj'))[0].frets)).toBe('x32010');
    expect(voicingLabel(findVoicings(STD, 'A', q('m'))[0].frets)).toBe('x02210');
    expect(voicingLabel(findVoicings(STD, 'E', q('5'))[0].frets)).toBe('022xxx');
  });

  it('chaque doigté calculé contient toutes les notes obligatoires, fondamentale à la basse', () => {
    for (const quality of CHORD_QUALITIES) {
      const voicings = findVoicings(STD, 'Bb', quality);
      expect(voicings.length).toBeGreaterThan(0);
      for (const v of voicings) {
        const played = v.frets.map((f, i) => (f >= 0 ? (STD[i] + f) % 12 : -1)).filter((p) => p >= 0);
        const lowest = v.frets.map((f, i) => ({ f, i })).filter((x) => x.f >= 0).at(-1)!;
        expect((STD[lowest.i] + lowest.f) % 12).toBe(10); // Si♭
        const optional = new Set((quality.optional ?? []).map((i) => (10 + i) % 12));
        for (const iv of quality.intervals) {
          const pc = (10 + iv) % 12;
          if (!optional.has(pc)) expect(played).toContain(pc);
        }
      }
    }
  });

  it('fonctionne avec d’autres accordages (drop D, basse, 7 cordes)', () => {
    expect(findVoicings([64, 59, 55, 50, 45, 38], 'D', q('5')).length).toBeGreaterThan(0);
    expect(findVoicings([43, 38, 33, 28], 'A', q('5')).length).toBeGreaterThan(0);
    expect(findVoicings([64, 59, 55, 50, 45, 40, 35], 'G', q('maj')).length).toBeGreaterThan(0);
  });

  it('applyChord pose toutes les notes et le nom de l’accord', () => {
    let s = createEditorState(createSong({ bars: 2 }));
    s = applyChord(s, [0, 1, 0, 2, 3, -1], 'C');
    const beat = s.song.tracks[0].bars[0].voices[0].beats[0];
    expect(beat.notes.map((n) => `${n.string}:${n.fret}`)).toEqual(['1:0', '2:1', '3:0', '4:2', '5:3']);
    expect(beat.effects.chord).toBe('C');
    expect(s.song.tracks[0].chords[0].name).toBe('C');
    expect(s.cursor.string).toBe(5);
    expect(songToAlphaTex(s.song)).toContain('ch "C"');
  });
});

describe('techniques fines', () => {
  it('bend : amplitude et type réglables', () => {
    let s = setFret(createEditorState(createSong({ bars: 1 })), 7);
    s = setNoteEffect(s, 'bend', { type: 'pre-bend-release', semitones: 3 });
    expect(songToAlphaTex(s.song)).toContain('be prebendrelease (0 6 24 0 60 0)');
    s = setNoteEffect(s, 'bend', { type: 'bend', semitones: 1 });
    expect(songToAlphaTex(s.song)).toContain('be bend (0 0 10 2 60 2)');
    s = setNoteEffect(s, 'bend', undefined);
    expect(s.song.tracks[0].bars[0].voices[0].beats[0].notes[0].effects.bend).toBeUndefined();
  });

  it('slide : direction', () => {
    let s = setFret(createEditorState(createSong({ bars: 1 })), 5);
    s = setNoteEffect(s, 'slide', 'in-below');
    expect(songToAlphaTex(s.song)).toContain('sib');
    s = setNoteEffect(s, 'slide', 'out-up');
    expect(songToAlphaTex(s.song)).toContain('sou');
  });
});

describe('duplication de mesures', () => {
  it('copie les notes de toutes les pistes juste après, avec de nouveaux identifiants', () => {
    let s: EditorState = createEditorState(createSong({ bars: 3 }));
    s = setFret(s, 3);
    s = updateMasterBar(s, 0, { section: { marker: 'A', text: 'Intro' }, repeat: { start: true } });
    s = duplicateBars(s, 0);
    expect(s.song.masterBars).toHaveLength(4);
    const [b0, b1] = s.song.tracks[0].bars;
    expect(b1.voices[0].beats[0].notes[0].fret).toBe(3);
    expect(b1.voices[0].beats[0].id).not.toBe(b0.voices[0].beats[0].id);
    expect(s.song.masterBars[1].section).toBeUndefined();
    expect(s.song.masterBars[1].repeat).toBeUndefined();
    expect(s.cursor.bar).toBe(1);
  });

  it('duplique une plage de mesures', () => {
    let s = createEditorState(createSong({ bars: 4 }));
    s = setFret(setCursor(s, { bar: 2 }), 9);
    s = duplicateBars(s, 1, 2);
    expect(s.song.masterBars).toHaveLength(6);
    expect(s.song.tracks[0].bars[4].voices[0].beats[0].notes[0].fret).toBe(9);
  });
});

describe('renvois D.C. / D.S. / Coda', () => {
  const song = (dirs: Record<number, string[]>, bars = 6) => {
    let s = createEditorState(createSong({ bars }));
    for (const [i, d] of Object.entries(dirs)) s = updateMasterBar(s, Number(i), { directions: d as never });
    return s.song;
  };

  it('D.C. al Fine', () => {
    expect(playbackBarOrder(song({ 1: ['fine'], 3: ['da-capo-al-fine'] }, 4))).toEqual([0, 1, 2, 3, 0, 1]);
  });

  it('D.S. al Coda avec To Coda', () => {
    const order = playbackBarOrder(song({ 1: ['segno'], 2: ['to-coda'], 3: ['dal-segno-al-coda'], 4: ['coda'] }, 6));
    expect(order).toEqual([0, 1, 2, 3, 1, 2, 4, 5]);
  });

  it('D.C. simple : rejoue tout une fois', () => {
    expect(playbackBarOrder(song({ 2: ['da-capo'] }, 3))).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it('exporte les renvois en alphaTex', () => {
    const tex = songToAlphaTex(song({ 1: ['segno'], 3: ['dal-segno-al-coda'] }, 4));
    expect(tex).toContain('\\jump Segno');
    expect(tex).toContain('\\jump DalSegnoAlCoda');
  });
});

describe('insérer une note au milieu', () => {
  it('insertBeatAfter ajoute un emplacement vide à droite et décale la suite', async () => {
    const { insertBeatAfter, moveRightFree, moveLeft } = await import('../src');
    let s = createEditorState(createSong({ bars: 1 }));
    for (const f of [1, 2, 3]) s = moveRightFree(setFret(s, f));
    // Curseur sur la note « 2 » (2e temps), insertion à droite.
    s = moveLeft(moveLeft(s));
    s = insertBeatAfter(s);
    expect(s.cursor.beat).toBe(2);
    s = setFret(s, 9);
    const frets = s.song.tracks[0].bars[0].voices[0].beats.map((b) => b.notes[0]?.fret);
    expect(frets).toEqual([1, 2, 9, 3]);
  });
});

describe('compte des temps de la mesure', () => {
  it('affiche les temps remplis sur le total', async () => {
    const { barFillInfo, formatBeats, setDuration, moveRightFree } = await import('../src');
    expect(formatBeats(3.5)).toBe('3½');
    expect(formatBeats(0.25)).toBe('¼');
    expect(formatBeats(2 + 1 / 3)).toBe('2⅓');
    let s = createEditorState(createSong({ bars: 1 }));
    s = moveRightFree(setFret(s, 1));
    s = moveRightFree(setFret(s, 2));
    s = setDuration(setFret(s, 3), 8);
    let info = barFillInfo(s.song.tracks[0].bars[0], s.song.masterBars[0]);
    expect(info.text).toBe('2½ / 4 temps');
    expect(info.detail).toBe('il manque 1½ temps');
    s = updateMasterBar(s, 0, { timeSignature: [6, 8] });
    info = barFillInfo(s.song.tracks[0].bars[0], s.song.masterBars[0]);
    expect(info.text).toBe('5 / 6 croches');
  });
});

describe('déplacer des mesures', () => {
  const frets = (s: EditorState) => s.song.tracks[0].bars.map((b) => b.voices[0].beats[0]?.notes[0]?.fret ?? '-').join(' ');
  const build = async () => {
    const { moveRightFree } = await import('../src');
    let s = createEditorState(createSong({ bars: 5 }));
    for (let i = 0; i < 5; i++) s = setFret(setCursor(s, { bar: i, beat: 0 }), i + 1);
    s = updateMasterBar(s, 1, { section: { marker: 'B', text: 'Refrain' } });
    void moveRightFree;
    return s;
  };
  it('vers la droite et vers la gauche, avec la section', async () => {
    const { moveBars } = await import('../src');
    let s = await build();
    s = moveBars(s, 1, 1, 4); // mesure 2 avant la mesure 5
    expect(frets(s)).toBe('1 3 4 2 5');
    expect(s.song.masterBars[3].section?.text).toBe('Refrain');
    s = moveBars(s, 3, 3, 0); // et tout au début
    expect(frets(s)).toBe('2 1 3 4 5');
    expect(s.cursor.bar).toBe(0);
  });
  it('un bloc de mesures, jusqu’à la fin', async () => {
    const { moveBars } = await import('../src');
    let s = await build();
    s = moveBars(s, 0, 1, 5);
    expect(frets(s)).toBe('3 4 5 1 2');
    expect(moveBars(s, 1, 2, 2)).toBe(s); // déposé sur place : rien ne change
  });
});

describe('mesures complétées par des silences', () => {
  it('ajoute les silences qui manquent, alignés sur les temps', async () => {
    const { completeBars, moveRightFree } = await import('../src');
    let s = createEditorState(createSong({ bars: 2 }));
    s = completeBars(s);
    // Mesure vide : une pause (ronde).
    expect(s.song.tracks[0].bars[0].voices[0].beats.map((b) => `${b.duration}${b.autoRest ? 'r' : ''}`)).toEqual(['1r']);
    // Une noire écrite sur le silence : noire + silences (noire, blanche).
    s = completeBars(setFret(s, 5));
    let beats = s.song.tracks[0].bars[0].voices[0].beats;
    expect(beats.map((b) => (b.notes.length ? `${b.duration}` : `${b.duration}r`))).toEqual(['4', '4r', '2r']);
    // Note suivante : elle prend la place du premier silence.
    s = completeBars(setFret(moveRightFree(s), 7));
    beats = s.song.tracks[0].bars[0].voices[0].beats;
    expect(beats.map((b) => (b.notes.length ? `${b.duration}` : `${b.duration}r`))).toEqual(['4', '4', '2r']);
    expect(s.cursor.beat).toBe(1);
  });
  it('une insertion au milieu raccourcit les silences de fin', async () => {
    const { completeBars, insertBeatAfter, setCursor: sc } = await import('../src');
    let s = createEditorState(createSong({ bars: 1 }));
    s = completeBars(setFret(s, 5));
    s = completeBars(setFret(sc(s, { beat: 1 }), 7));
    s = completeBars(setFret(insertBeatAfter(sc(s, { beat: 0 })), 9));
    const beats = s.song.tracks[0].bars[0].voices[0].beats;
    expect(beats.map((b) => (b.notes.length ? `${b.notes[0].fret}` : `${b.duration}r`))).toEqual(['5', '9', '7', '4r']);
    expect(s.cursor.beat).toBe(1);
  });
});

describe('copier-coller de plusieurs mesures', () => {
  const sig = (s: EditorState, from: number, to: number) =>
    s.song.tracks[0].bars.slice(from, to + 1).map((b) => b.voices[0].beats.map((x) => (x.notes.length ? x.notes.map((n) => n.fret).join('+') : `r${x.duration}`)).join(' ')).join(' | ');
  const build = async (bars: number, filled: number) => {
    const { completeBars, setCursor: sc } = await import('../src');
    let s = completeBars(createEditorState(createSong({ bars })));
    for (let b = 0; b < filled; b++) {
      for (let k = 0; k < 4; k++) s = completeBars(setFret(sc(s, { bar: b, beat: k }), b + k));
    }
    return s;
  };
  it('8 mesures copiées puis collées dans une mesure vide occupent 8 mesures', async () => {
    const { completeBars, copySelection, pasteBeats, setCursor: sc } = await import('../src');
    let s = await build(16, 8);
    s = sc(sc(s, { bar: 0, beat: 0 }), { bar: 7, beat: 3 }, true);
    const clip = copySelection(s);
    s = completeBars(pasteBeats(sc(s, { bar: 8, beat: 0 }), clip));
    expect(s.song.masterBars).toHaveLength(16);
    expect(sig(s, 8, 15)).toBe(sig(s, 0, 7));
    expect(s.cursor.bar).toBe(15);
  });
  it('coller devant de la musique existante la décale de mesures entières', async () => {
    const { completeBars, copySelection, pasteBeats, setCursor: sc } = await import('../src');
    let s = await build(4, 3);
    const before = sig(s, 1, 2);
    s = sc(sc(s, { bar: 0, beat: 0 }), { bar: 0, beat: 3 }, true);
    const clip = copySelection(s);
    s = completeBars(pasteBeats(sc(s, { bar: 1, beat: 0 }), clip));
    expect(sig(s, 1, 1)).toBe(sig(s, 0, 0));
    expect(sig(s, 2, 3)).toBe(before);
  });
  it('les silences de complément copiés gardent le rythme', async () => {
    const { completeBars, copySelection, pasteBeats, setCursor: sc } = await import('../src');
    let s = completeBars(createEditorState(createSong({ bars: 4 })));
    s = completeBars(setFret(s, 5)); // mesure 1 : 5 + silences
    s = completeBars(setFret(sc(s, { bar: 1, beat: 0 }), 7)); // mesure 2 : 7 + silences
    s = sc(sc(s, { bar: 0, beat: 0 }), { bar: 1, beat: 2 }, true);
    const clip = copySelection(s);
    s = completeBars(pasteBeats(sc(s, { bar: 2, beat: 0 }), clip));
    expect(sig(s, 2, 3)).toBe(sig(s, 0, 1));
  });
});

describe('insérer une mesure dans une seule piste', () => {
  it('décale seulement cette piste ; les autres gagnent une mesure vide à la fin', async () => {
    const { insertBarInTrack, addTrack, setCursor: sc } = await import('../src');
    let s = createEditorState(createSong({ bars: 3 }));
    s = addTrack(s, { kind: 'bass' } as never);
    for (const t of [0, 1]) for (let b = 0; b < 3; b++) s = setFret(sc(s, { track: t, bar: b, beat: 0, string: 1 }), 10 * t + b + 1);
    const frets = (t: number) => s.song.tracks[t].bars.map((b) => b.voices[0].beats[0]?.notes[0]?.fret ?? '-').join(' ');
    s = insertBarInTrack(s, 0, 0);
    expect(frets(0)).toBe('1 - 2 3');
    expect(frets(1)).toBe('11 12 13 -');
    expect(s.song.masterBars).toHaveLength(4);
    // Dernière mesure vide dans la piste modifiée : pas de mesure en plus.
    s = insertBarInTrack(s, 1, 0);
    expect(frets(1)).toBe('11 - 12 13');
    expect(s.song.masterBars).toHaveLength(4);
  });
});
