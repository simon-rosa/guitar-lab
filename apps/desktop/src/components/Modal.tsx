import { useEffect, useRef, type ReactNode } from 'react';
import { useApp } from '../app/store';
import { Icon } from './Icon';
import { tl } from '@guitar-lab/core';

export function Modal({ title, children, footer, wide }: { title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const close = () => useApp.getState().openDialog(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Le focus va au premier champ du contenu (on peut taper tout de suite), sinon au bouton Fermer.
    const first =
      ref.current?.querySelector<HTMLElement>('.modal-body input:not([type=hidden]), .modal-body select, .modal-body textarea') ??
      ref.current?.querySelector<HTMLElement>('.modal-close');
    first?.focus();
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="modal-close" aria-label={tl('Fermer')} title={tl('Fermer (Échap)')} onClick={close}>
            <Icon name="close" size={16} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}
