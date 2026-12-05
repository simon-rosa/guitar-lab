import { describe, expect, it } from 'vitest';
import {
  addComment,
  commentBarIndex,
  commentsByBar,
  createEditorState,
  createSong,
  deleteBars,
  deleteComment,
  deserializeSong,
  duplicateBars,
  insertBarBefore,
  mergeComments,
  moveBars,
  replyToComment,
  serializeSong,
  setCommentResolved,
} from '../src';

const start = () => createEditorState(createSong({ bars: 6 } as never));

describe('commentaires sur les mesures', () => {
  it('suit sa mesure quand on insère ou déplace des mesures', () => {
    let s = start();
    expect(s.song.masterBars.length).toBeGreaterThanOrEqual(6);
    s = addComment(s, 2, 'ici on ralentit ?', 'Simon');
    const c = s.song.comments![0];
    expect(commentBarIndex(s.song, c)).toBe(2);
    s = insertBarBefore(s, 0);
    expect(commentBarIndex(s.song, c)).toBe(3);
    s = moveBars(s, 3, 3, 0);
    expect(commentBarIndex(s.song, c)).toBe(0);
  });

  it('une mesure dupliquée ne copie pas le commentaire ; une mesure supprimée le laisse orphelin', () => {
    let s = addComment(start(), 1, 'solo plus fort', 'Simon');
    s = duplicateBars(s, 1);
    expect([...commentsByBar(s.song).keys()]).toEqual([1]);
    s = deleteBars(s, 1);
    expect(commentBarIndex(s.song, s.song.comments![0])).toBe(-1);
  });

  it('réponses, résolution, suppression, et enregistrement dans le fichier', () => {
    let s = addComment(start(), 0, 'intro trop longue', 'Simon');
    const id = s.song.comments![0].id;
    s = replyToComment(s, id, 'je coupe 2 mesures', 'Léa');
    s = setCommentResolved(s, id, true);
    const back = deserializeSong(serializeSong(s.song));
    expect(back.comments![0]).toMatchObject({ text: 'intro trop longue', resolved: true, replies: [{ author: 'Léa', text: 'je coupe 2 mesures' }] });
    expect(commentBarIndex(back, back.comments![0])).toBe(0);
    s = deleteComment(s, id);
    expect(s.song.comments).toBeUndefined();
  });

  it('fusionne les commentaires d’une copie reçue sans doublons', () => {
    let mine = addComment(start(), 2, 'pont : on garde ?', 'Simon');
    // Le bassiste reçoit le fichier, répond et ajoute un commentaire.
    let theirs = createEditorState(deserializeSong(serializeSong(mine.song)));
    theirs = replyToComment(theirs, theirs.song.comments![0].id, 'oui, mais plus court', 'Léa');
    theirs = addComment(theirs, 4, 'basse en octaves ici', 'Léa');
    const r = mergeComments(mine, theirs.song);
    expect(r.added).toBe(1);
    expect(r.replies).toBe(1);
    mine = r.state;
    expect(mine.song.comments).toHaveLength(2);
    expect(commentBarIndex(mine.song, mine.song.comments![1])).toBe(4);
    // Une seconde fusion n'ajoute rien.
    const again = mergeComments(mine, theirs.song);
    expect(again.added + again.replies).toBe(0);
  });
});
