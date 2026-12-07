import { tl } from '@guitar-lab/core';
/** Erreur levée par les modules encore à l'état de squelette. */
export class NotImplementedError extends Error {
  constructor(readonly featureId: string) {
    super(tl('Fonctionnalité « {0} » pas encore implémentée (voir packages/features/src/registry.ts).', [featureId]));
  }
}

export function notImplemented(featureId: string): never {
  throw new NotImplementedError(featureId);
}
