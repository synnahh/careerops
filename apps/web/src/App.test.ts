import { describe, expect, it } from 'vitest';
import { App } from './App';
import { fmtPct, groupByState, type Application } from './api';

const app = (id: number, state: string): Application => ({
  id,
  state,
  notes: null,
  resumeVersionId: null,
  opportunity: { id, title: 't', companyName: 'c', postingUrl: null },
});

describe('App', () => {
  it('is a component', () => {
    expect(typeof App).toBe('function');
  });
  it('groups applications by state', () => {
    const g = groupByState([app(1, 'DISCOVERED'), app(2, 'OFFER'), app(3, 'DISCOVERED')]);
    expect(g.DISCOVERED).toHaveLength(2);
    expect(g.OFFER).toHaveLength(1);
  });
  it('formats missing percentages', () => {
    expect(fmtPct(null)).toBe('—');
    expect(fmtPct(50)).toBe('50%');
  });
});
