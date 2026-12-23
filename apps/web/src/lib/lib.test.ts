import { describe, expect, it } from 'vitest';
import { filterCommands } from '../components/CommandPalette';
import { layoutFlow } from './flow';
import { ago, closing, dayName, mainStep, mentions, place, safeUrl, salary, toLocalInput } from './format';
import { href, parseRoute } from './route';
import type { FlowStage } from './types';

describe('routes', () => {
  it('parses views and ids, and falls back to the dashboard', () => {
    expect(parseRoute('#/pipeline/12')).toEqual({ view: 'pipeline', id: 12 });
    expect(parseRoute('#/me')).toEqual({ view: 'me', id: null });
    expect(parseRoute('#/nope/x')).toEqual({ view: 'dashboard', id: null });
    expect(parseRoute('#/pipeline/-1').id).toBeNull();
    expect(parseRoute(href('opportunities', 3, 'c++ & c#'))).toEqual({ view: 'opportunities', id: 3, skill: 'c++ & c#' });
  });
});

describe('format', () => {
  it('only links to web addresses', () => {
    expect(safeUrl('https://a.example')).toBe('https://a.example');
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });
  it('formats pay and place', () => {
    expect(salary({ salaryMin: '80000', salaryMax: '95000', salaryCurrency: 'AUD' })).toBe('AUD 80k to 95k');
    expect(salary({ salaryMin: null, salaryMax: null, salaryCurrency: null })).toBeNull();
    expect(place({ locationRaw: 'Remote, Australia', workMode: 'remote' })).toBe('Remote, Australia');
    expect(place({ locationRaw: 'Sydney', workMode: 'hybrid' })).toBe('Sydney · Hybrid');
  });
  it('describes dates', () => {
    const now = new Date(2026, 11, 16, 23, 30);
    expect(closing('2026-12-16', now)).toEqual({ text: 'Closes today', soon: true });
    expect(closing('2026-12-26', now)).toEqual({ text: 'Closes in 10 days', soon: false });
    expect(closing('2026-12-15', now)?.text).toBe('Closed');
    expect(ago('2026-12-14T00:00:00Z', Date.parse('2026-12-16T01:00:00Z'))).toBe('2 days ago');
  });
  it('round-trips a date field and names nearby days', () => {
    expect(new Date(toLocalInput('2026-12-24T00:30:00Z')).toISOString()).toBe('2026-12-24T00:30:00.000Z');
    expect([dayName('2026-12-23', '2026-12-23'), dayName('2026-12-24', '2026-12-23')]).toEqual(['Today', 'Tomorrow']);
  });
  it('matches skills as whole words, like the API', () => {
    expect(mentions('JavaScript and PostgreSQL', 'java')).toBe(false);
    expect(mentions('JavaScript and PostgreSQL', 'sql')).toBe(false);
    expect(mentions('C++ and SQL', 'c++')).toBe(true);
  });
  it('picks the natural next step', () => {
    expect(mainStep('READY_FOR_REVIEW', ['SUBMITTED', 'PREPARING', 'WITHDRAWN'])).toBe('SUBMITTED');
    expect(mainStep('OFFER', ['ACCEPTED', 'REJECTED'])).toBe('ACCEPTED');
    expect(mainStep('REJECTED', [])).toBeNull();
  });
});

describe('flow layout', () => {
  const stage = (reached: number, advanced: number, open: number, closed: number): FlowStage => ({ key: `${reached}`, label: 'x', reached, advanced, open, closed });
  it('keeps one scale and draws only the branches that exist', () => {
    const nodes = layoutFlow([stage(10, 4, 4, 2), stage(4, 0, 4, 0)], 600, 200);
    expect(nodes[0]!.h / nodes[1]!.h).toBeCloseTo(2.5);
    expect(nodes[0]!.closed).not.toBeNull();
    expect(nodes[1]!.advanced).toBeNull();
    expect(nodes[1]!.closed).toBeNull();
  });
  it('handles an empty pipeline', () => {
    expect(layoutFlow([stage(0, 0, 0, 0)], 600, 200)[0]!.h).toBe(0);
  });
});

describe('command palette', () => {
  it('matches every word across label and hint', () => {
    const c = [{ label: 'Junior Dev, Acme', hint: 'Submitted', run: () => undefined }, { label: 'Pipeline', hint: 'Page', run: () => undefined }];
    expect(filterCommands(c, 'acme sub')).toHaveLength(1);
    expect(filterCommands(c, '')).toHaveLength(2);
  });
});
