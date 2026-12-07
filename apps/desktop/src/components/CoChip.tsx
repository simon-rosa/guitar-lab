/** Pastilles des participants de la session de co-rédaction (barre du haut). */
import { tl } from '@guitar-lab/core';
import { useApp } from '../app/store';
import { useCollab } from '../app/collab';

export function CoChip() {
  const { status, peers, error } = useCollab();
  if (!status) return null;
  const label = status === 'connected' ? tl('Co-rédaction : {0} participant(s)', [peers.length]) : status === 'connecting' ? tl('Co-rédaction : connexion…') : tl('Co-rédaction : connexion perdue');
  return (
    <button type="button" className={`co-chip ${status}`} onClick={() => useApp.getState().openDialog('coedit')} title={error ?? label} aria-label={label}>
      {peers.slice(0, 5).map((p) => (
        <span key={p.id} className="peer-dot" style={{ background: p.color }} title={p.name} aria-hidden="true" />
      ))}
      <span className="co-count">{status === 'connected' ? peers.length : '…'}</span>
    </button>
  );
}
