// Desk registry. Add a desk: write src/desks/<name>.ts and list it here.
import { archDesk } from './arch';
import { cloudDesk } from './cloud';
import { partnerDesk } from './partner';
import type { Desk } from './types';

export const desks: Record<Desk['id'], Desk> = {
  cloud: cloudDesk,
  arch: archDesk,
  partner: partnerDesk,
};

export const getDesk = (id: unknown): Desk | null =>
  typeof id === 'string' && id in desks ? desks[id as Desk['id']] : null;
