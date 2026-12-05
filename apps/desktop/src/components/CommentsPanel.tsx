/**
 * Commentaires sur les mesures (« ici on ralentit ? ») : ajout, réponses, résolution.
 * Ils sont enregistrés dans le morceau et voyagent avec le fichier .glab ; une copie
 * reçue d'un musicien du groupe peut être fusionnée (Fichier → Partager).
 */
import { useEffect, useRef, useState } from 'react';
import { addComment, commentBarIndex, deleteComment, editComment, replyToComment, setCommentResolved, setCursor, type SongComment } from '@guitar-lab/core';
import { relativeDate } from '../app/library';
import { askConfirm, useApp, useEditor } from '../app/store';

/** Ouvre le formulaire de nouveau commentaire sur une mesure (menu du clic droit, bulles de la partition). */
export const NEW_COMMENT_EVENT = 'guitarlab:new-comment';
export const FOCUS_COMMENT_EVENT = 'guitarlab:focus-comment';

export function CommentsPanel() {
  const s = useEditor();
  const { edit, nav } = useApp.getState();
  const author = useApp((st) => st.authorName);
  const [draft, setDraft] = useState<{ bar: number; text: string } | null>(null);
  const [name, setName] = useState(author);
  const [showResolved, setShowResolved] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [reply, setReply] = useState<{ id: string; text: string } | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const ref = useRef<HTMLElement>(null);
  const comments = s.song.comments ?? [];
  const open = comments.filter((c) => !c.resolved);
  const shown = (showResolved ? comments : open)
    .map((c) => ({ c, bar: commentBarIndex(s.song, c) }))
    .sort((a, b) => (a.bar < 0 ? 1e9 : a.bar) - (b.bar < 0 ? 1e9 : b.bar) || a.c.at - b.c.at);

  useEffect(() => {
    const onNew = (e: Event) => {
      const bar = (e as CustomEvent<{ bar: number }>).detail.bar;
      setDraft({ bar, text: '' });
      ref.current?.scrollIntoView({ block: 'nearest' });
    };
    const onFocus = (e: Event) => {
      const bar = (e as CustomEvent<{ bar: number }>).detail.bar;
      setFocus(bar);
      ref.current?.scrollIntoView({ block: 'nearest' });
      window.setTimeout(() => ref.current?.querySelector(`[data-bar="${bar}"]`)?.scrollIntoView({ block: 'nearest' }), 30);
    };
    window.addEventListener(NEW_COMMENT_EVENT, onNew);
    window.addEventListener(FOCUS_COMMENT_EVENT, onFocus);
    return () => {
      window.removeEventListener(NEW_COMMENT_EVENT, onNew);
      window.removeEventListener(FOCUS_COMMENT_EVENT, onFocus);
    };
  }, []);

  const who = () => {
    const n = name.trim() || 'Moi';
    if (n !== author) useApp.getState().setPrefs({ authorName: n });
    return n;
  };

  const submit = () => {
    if (!draft?.text.trim()) return;
    const track = s.song.tracks[s.cursor.track];
    edit((st) => addComment(st, draft.bar, draft.text, who(), track?.id));
    setFocus(draft.bar);
    setDraft(null);
  };

  const go = (bar: number) => bar >= 0 && nav((st) => setCursor(st, { bar, beat: 0 }));

  const item = ({ c, bar }: { c: SongComment; bar: number }) => (
    <li key={c.id} data-bar={bar} className={`comment${c.resolved ? ' resolved' : ''}${focus === bar ? ' focus' : ''}`}>
      <button type="button" className="comment-bar" onClick={() => go(bar)} title={bar >= 0 ? `Aller à la mesure ${bar + 1}` : 'Cette mesure a été supprimée'}>
        {bar >= 0 ? `m. ${bar + 1}` : 'mesure supprimée'}
      </button>
      <div className="comment-body">
        <div className="comment-head">
          <strong>{c.author}</strong> <span className="hint">{relativeDate(c.at)}</span>
        </div>
        {editing?.id === c.id ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              edit((st) => editComment(st, c.id, editing.text));
              setEditing(null);
            }}
          >
            <textarea rows={2} autoFocus value={editing.text} onChange={(e) => setEditing({ id: c.id, text: e.target.value })} aria-label="Modifier le commentaire" />
            <div className="comment-actions">
              <button type="submit" className="small">OK</button>
              <button type="button" className="ghost small" onClick={() => setEditing(null)}>Annuler</button>
            </div>
          </form>
        ) : (
          <p className="comment-text">{c.text}</p>
        )}
        {(c.replies ?? []).map((r, i) => (
          <div key={i} className="comment-reply">
            <strong>{r.author}</strong> <span className="hint">{relativeDate(r.at)}</span>
            <p className="comment-text">{r.text}</p>
          </div>
        ))}
        {reply?.id === c.id ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              edit((st) => replyToComment(st, c.id, reply.text, who()));
              setReply(null);
            }}
          >
            <textarea rows={2} autoFocus value={reply.text} onChange={(e) => setReply({ id: c.id, text: e.target.value })} placeholder="Votre réponse…" aria-label="Réponse" />
            <div className="comment-actions">
              <button type="submit" className="small" disabled={!reply.text.trim()}>Répondre</button>
              <button type="button" className="ghost small" onClick={() => setReply(null)}>Annuler</button>
            </div>
          </form>
        ) : (
          editing?.id !== c.id && (
            <div className="comment-actions">
              <button type="button" className="ghost small" onClick={() => setReply({ id: c.id, text: '' })}>Répondre</button>
              <button type="button" className="ghost small" onClick={() => edit((st) => setCommentResolved(st, c.id, !c.resolved))}>{c.resolved ? 'Rouvrir' : 'Résolu ✓'}</button>
              <button type="button" className="ghost small" onClick={() => setEditing({ id: c.id, text: c.text })}>Modifier</button>
              <button
                type="button"
                className="ghost small danger"
                onClick={async () => (await askConfirm('Supprimer ce commentaire et ses réponses ?', 'Supprimer', true)) && edit((st) => deleteComment(st, c.id))}
              >
                Supprimer
              </button>
            </div>
          )
        )}
      </div>
    </li>
  );

  return (
    <section className="panel comments-panel" aria-labelledby="comments-title" ref={ref}>
      <header className="panel-head">
        <h2 id="comments-title">Commentaires{open.length ? ` (${open.length})` : ''}</h2>
        <button type="button" className="ghost small" onClick={() => setDraft({ bar: s.cursor.bar, text: '' })} title={`Commenter la mesure ${s.cursor.bar + 1} (celle du curseur)`}>
          + Commenter
        </button>
      </header>
      {draft && (
        <form
          className="comment-new"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className="hint">Mesure {draft.bar + 1}</label>
          <textarea
            rows={3}
            autoFocus
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit();
              if (e.key === 'Escape') setDraft(null);
            }}
            placeholder="« Ici on ralentit ? », « solo à doubler »…"
            aria-label={`Commentaire sur la mesure ${draft.bar + 1}`}
          />
          <div className="comment-actions">
            <input className="comment-author" value={name} onChange={(e) => setName(e.target.value)} placeholder="Votre nom" aria-label="Votre nom" />
            <button type="submit" className="small primary" disabled={!draft.text.trim()}>Ajouter</button>
            <button type="button" className="ghost small" onClick={() => setDraft(null)}>Annuler</button>
          </div>
        </form>
      )}
      {comments.length === 0 && !draft ? (
        <p className="hint">Aucun commentaire. Clic droit sur une mesure → « Commenter la mesure », ou le bouton ci-dessus. Ils sont enregistrés dans le fichier du morceau.</p>
      ) : (
        <>
          <ul className="comment-list">{shown.map(item)}</ul>
          {comments.length > open.length && (
            <label className="check small">
              <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} /> Afficher les résolus ({comments.length - open.length})
            </label>
          )}
        </>
      )}
    </section>
  );
}
