// Single source of truth for legal Application transitions (ratified state machine).
export const APPLICATION_STATES = [
  'DISCOVERED',
  'REVIEWING',
  'SHORTLISTED',
  'PREPARING',
  'READY_FOR_REVIEW',
  'SUBMITTED',
  'INTERVIEWING',
  'OFFER',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
  'LAPSED',
] as const;

export type ApplicationState = (typeof APPLICATION_STATES)[number];

export const TERMINAL_STATES: readonly ApplicationState[] = ['ACCEPTED', 'REJECTED', 'WITHDRAWN', 'LAPSED'];

const TRANSITIONS: Record<ApplicationState, readonly ApplicationState[]> = {
  DISCOVERED: ['REVIEWING', 'REJECTED', 'LAPSED'],
  REVIEWING: ['SHORTLISTED', 'REJECTED', 'LAPSED'],
  SHORTLISTED: ['PREPARING', 'REJECTED', 'LAPSED'],
  PREPARING: ['READY_FOR_REVIEW', 'WITHDRAWN', 'LAPSED'],
  READY_FOR_REVIEW: ['SUBMITTED', 'PREPARING', 'WITHDRAWN'],
  SUBMITTED: ['INTERVIEWING', 'REJECTED', 'WITHDRAWN', 'LAPSED'],
  INTERVIEWING: ['OFFER', 'REJECTED', 'WITHDRAWN'],
  OFFER: ['ACCEPTED', 'REJECTED', 'WITHDRAWN'],
  ACCEPTED: [],
  REJECTED: [],
  WITHDRAWN: [],
  LAPSED: [],
};

export function canTransition(from: ApplicationState, to: ApplicationState): boolean {
  return TRANSITIONS[from].includes(to);
}

export function nextStates(from: ApplicationState): readonly ApplicationState[] {
  return TRANSITIONS[from];
}
