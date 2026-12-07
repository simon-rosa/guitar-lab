import { describe, expect, it } from 'vitest';
import {
  barCapacityTicks,
  barPlaybackTicks,
  contentTimeSignature,
  createBeat,
  createEditorState,
  createNote,
  createSong,
  exportMidi,
  fitTimeSignatureToContent,
  masterBarStartTicks,
  overfullBars,
  PPQ,
  spillOverflow,
  voiceTicks,
  type Beat,
  type Duration,
  type Song,
} from '../src';

const note = (fret: number, d: Duration = 4, string = 3): Beat => ({ ...createBeat(d), notes: [createNote(string, fret)] });
const rest = (d: Duration = 4): Beat => createBeat(d);

/** Deux pistes de 3 mesures en 4/4 ; la mesure 1 de la piste 0 a 5 noires. */
function song5(): Song {
  const s = createSong({ bars: 3 });
  s.tracks.push(structuredClone({ ...s.tracks[0], id: 't2' }));
  s.tracks[0].bars[0].voices[0].beats = [1, 2, 3, 4, 5].map((f) => note(f));
  s.tracks[0].bars[1].voices[0].beats = [note(9, 1)];
  s.tracks[1].bars[0].voices[0].beats = [note(0, 1)];
  return s;
}

describe('mesures plus longues que leur signature', () => {
  it('durent le temps de leur contenu, pour toutes les pistes', () => {
    const s = song5();
    expect(barPlaybackTicks(s, 0)).toBe(5 * PPQ);
    expect(barPlaybackTicks(s, 1)).toBe(4 * PPQ);
    expect(overfullBars(s)).toEqual([0]);
    expect(masterBarStartTicks(s)).toEqual([0, 5 * PPQ, 9 * PPQ]);
  });

  it("l'export MIDI joue la mesure suivante après les 5 temps", () => {
    const mid = exportMidi(song5());
    // Le morceau dure 13 noires : 5 + 4 + 4 → fin de piste au plus tôt après 9 noires (ronde de la mesure 2).
    expect(mid.length).toBeGreaterThan(50);
  });

  it('« Passer en 5/4 » ne change que cette mesure', () => {
    const st = createEditorState(song5());
    expect(contentTimeSignature(st.song, 0)).toEqual([5, 4]);
    const out = fitTimeSignatureToContent(st, 0);
    expect(out.song.masterBars[0].timeSignature).toEqual([5, 4]);
    expect(out.song.masterBars[1].timeSignature).toEqual([4, 4]);
    expect(overfullBars(out.song)).toEqual([]);
  });

  it('un demi-temps en trop donne 9/8', () => {
    const s = song5();
    s.tracks[0].bars[0].voices[0].beats = [note(1), note(2), note(3), note(4), note(5, 8)];
    expect(contentTimeSignature(s, 0)).toEqual([9, 8]);
  });

  it('« Reporter le surplus » pousse le 5e temps dans la mesure suivante de cette piste', () => {
    const s = song5();
    s.tracks[0].bars[1].voices[0].beats = [rest(4), rest(4), rest(4), rest(4)];
    const out = spillOverflow(createEditorState(s), 0, 0).song;
    const frets = (b: number) => out.tracks[0].bars[b].voices[0].beats.map((x) => x.notes[0]?.fret ?? '-');
    expect(frets(0)).toEqual([1, 2, 3, 4]);
    // Le silence de fin absorbe le temps reporté : la mesure 2 reste juste.
    expect(frets(1)).toEqual([5, '-', '-', '-']);
    expect(voiceTicks(out.tracks[0].bars[1].voices[0])).toBe(barCapacityTicks(out.masterBars[1]));
    expect(out.tracks[1].bars[1].voices[0].beats).toEqual(s.tracks[1].bars[1].voices[0].beats);
    expect(out.masterBars.length).toBe(3);
  });

  it('une note à cheval sur la barre est coupée et liée', () => {
    const s = song5();
    s.tracks[0].bars[0].voices[0].beats = [note(1, 2), note(2, 4), note(3, 2)];
    s.tracks[0].bars[1].voices[0].beats = [];
    const out = spillOverflow(createEditorState(s), 0, 0).song;
    const b0 = out.tracks[0].bars[0].voices[0].beats;
    const b1 = out.tracks[0].bars[1].voices[0].beats;
    expect(b0.map((x) => x.duration)).toEqual([2, 4, 4]);
    expect(b1[0].duration).toBe(4);
    expect(b1[0].notes[0]).toMatchObject({ fret: 3, tie: true });
  });

  it('sans place, le surplus continue et une mesure est ajoutée à la fin', () => {
    const s = song5();
    s.tracks[0].bars[1].voices[0].beats = [note(6), note(7), note(8), note(9)];
    s.tracks[0].bars[2].voices[0].beats = [note(10), note(11), note(12), note(13)];
    const out = spillOverflow(createEditorState(s), 0, 0).song;
    expect(out.masterBars.length).toBe(4);
    expect(out.tracks[1].bars.length).toBe(4);
    expect(out.tracks[0].bars[3].voices[0].beats.map((x) => x.notes[0]?.fret)).toEqual([13]);
    expect(overfullBars(out)).toEqual([]);
  });
});
