// Desk registry. Add a desk: write src/desks/<name>.ts and list it here.
import { archDesk } from './arch';
import { goliveDesk } from './golive/index.ts';
import type { Desk } from './types';

export const desks: Record<Desk['id'], Desk> = {
  arch: archDesk,
  golive: goliveDesk,
};

export const getDesk = (id: unknown): Desk | null =>
  typeof id === 'string' && id in desks ? desks[id as Desk['id']] : null;
