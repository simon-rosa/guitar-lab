/**
 * Co-rédaction : écrire le même morceau à plusieurs, en temps réel.
 * Un serveur de co-rédaction (packages/collab/server.mjs) relaie les modifications.
 */
import { useState } from 'react';
import { tl } from '@guitar-lab/core';
import { useApp } from '../app/store';
import { inviteLink, inviteOf, joinSession, startSession, stop, useCollab } from '../app/collab';
import { parseInvite } from '@guitar-lab/collab';
import { Modal } from './Modal';

export function CoEditDialog() {
  const co = useCollab();
  const song = useApp((s) => s.history.present.song);
  const [server, setServer] = useState(co.server);
  const [name, setName] = useState(co.name || useApp.getState().authorName);
  const [invite, setInvite] = useState(co.pendingInvite ?? '');
  const [copied, setCopied] = useState(false);
  const close = () => useApp.getState().openDialog(null);
  const active = co.status !== null;
  const currentInvite = active ? inviteOf(co) : '';
  const web = location.protocol.startsWith('http');
  const shareText = web && currentInvite ? inviteLink(currentInvite) : currentInvite;
  const validServer = /^wss?:\/\/[^\s/]+(:\d+)?$/.test(server.trim().replace(/\/+$/, ''));
  const trackName = (id?: string) => song.tracks.find((t) => t.id === id)?.name;

  const rememberName = () => {
    const n = name.trim();
    if (n && n !== useApp.getState().authorName) useApp.getState().setPrefs({ authorName: n });
    return n;
  };

  const start = () => {
    const n = rememberName();
    if (!n || !validServer) return;
    startSession(server.trim(), n);
  };

  const join = () => {
    const n = rememberName();
    const text = invite.trim().replace(/^.*#co=/, '');
    const decoded = (() => { try { return decodeURIComponent(text); } catch { return text; } })();
    if (!n || !parseInvite(decoded)) return;
    joinSession(decoded, n);
    useCollab.setState({ pendingInvite: null });
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
    } catch {
      useApp.getState().notify(tl('Copie impossible : sélectionnez l’invitation et copiez-la à la main.'), 'error');
    }
  };

  return (
    <Modal title={tl('Co-rédaction')} wide>
      <div className="share">
        {active ? (
          <>
            <section>
              <h3>
                {co.status === 'connected' ? tl('Session en cours') : co.status === 'connecting' ? tl('Connexion…') : tl('Connexion perdue')}
              </h3>
              {co.error && <p className="hint" role="status">{co.error}</p>}
              <p className="hint">{tl('Envoyez cette invitation aux musiciens : ils la collent dans Fichier → Co-rédaction pour rejoindre le morceau. Toute personne qui a l’invitation peut le modifier.')}</p>
              <input className="comment-author" readOnly value={shareText} aria-label={tl('Invitation')} onFocus={(e) => e.currentTarget.select()} style={{ width: '100%' }} />
              <div className="row">
                <button type="button" className="primary" onClick={() => void copy()}>{copied ? tl('Copié ✓') : tl('Copier l’invitation')}</button>
                <button type="button" onClick={stop}>{tl('Quitter la session')}</button>
              </div>
            </section>
            <section>
              <h3>{tl('Participants ({0})', [co.peers.length])}</h3>
              <ul className="peers">
                {co.peers.map((p) => (
                  <li key={p.id}>
                    <span className="peer-dot" style={{ background: p.color }} aria-hidden="true" />
                    <strong>{p.name}</strong>{p.self ? ` ${tl('(vous)')}` : ''}
                    {p.bar !== undefined && <span className="hint"> {tl('mesure {0}', [p.bar + 1])}{trackName(p.trackId) ? ` · ${trackName(p.trackId)}` : ''}</span>}
                  </li>
                ))}
              </ul>
              <p className="hint">{tl('Chacun écrit dans ses mesures sans gêner les autres. Si deux personnes modifient la même mesure en même temps, la dernière modification l’emporte. Pendant une session, l’historique Annuler / Rétablir repart de zéro quand quelqu’un d’autre modifie le morceau.')}</p>
            </section>
          </>
        ) : (
          <>
            <section>
              <h3>{tl('Votre nom')}</h3>
              <input className="comment-author" value={name} onChange={(e) => setName(e.target.value)} placeholder={tl('Votre nom')} aria-label={tl('Votre nom')} maxLength={40} />
            </section>
            <section>
              <h3>{tl('Démarrer avec ce morceau')}</h3>
              <p className="hint">{tl('Le morceau ouvert est envoyé au serveur de co-rédaction. Les autres le rejoignent avec l’invitation.')}</p>
              <input className="comment-author" value={server} onChange={(e) => setServer(e.target.value)} placeholder="wss://serveur.exemple.org" aria-label={tl('Adresse du serveur')} style={{ width: '100%' }} spellCheck={false} />
              {server && !validServer && <p className="hint" role="alert">{tl('L’adresse doit ressembler à wss://serveur.exemple.org ou ws://localhost:1234.')}</p>}
              <div className="row">
                <button type="button" className="primary" disabled={!name.trim() || !validServer} onClick={start}>{tl('Démarrer la session')}</button>
              </div>
              <p className="hint">{tl('Pas de serveur ? Lancez le vôtre : « node packages/collab/server.mjs » (voir le README).')}</p>
            </section>
            <section>
              <h3>{tl('Rejoindre une session')}</h3>
              <p className="hint">{tl('Attention : le morceau ouvert sera remplacé par celui de la session. Enregistrez-le d’abord si besoin.')}</p>
              <input className="comment-author" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder={tl('Collez l’invitation')} aria-label={tl('Invitation')} style={{ width: '100%' }} spellCheck={false} />
              <div className="row">
                <button type="button" className="primary" disabled={!name.trim() || !parseInvite((() => { const t = invite.trim().replace(/^.*#co=/, ''); try { return decodeURIComponent(t); } catch { return t; } })())} onClick={join}>{tl('Rejoindre')}</button>
              </div>
            </section>
          </>
        )}
        <div className="row">
          <button type="button" onClick={close}>{tl('Fermer')}</button>
        </div>
      </div>
    </Modal>
  );
}
