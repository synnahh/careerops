import { describe, expect, it } from 'vitest';
import { scoreOpportunity, type MatchOpportunity, type MatchProfile } from '../src/matching.js';

const now = new Date('2026-12-01T00:00:00Z');
const opp = (o: Partial<MatchOpportunity> = {}): MatchOpportunity => ({
  title: 'Graduate TypeScript Developer',
  descriptionText: 'React, Node and PostgreSQL',
  locationRaw: 'Sydney NSW',
  locationNormalized: 'sydney nsw',
  workMode: 'hybrid',
  salaryMin: 70000,
  salaryMax: 80000,
  experienceLevel: 'graduate',
  postedAt: new Date('2026-11-28T00:00:00Z'),
  ...o,
});
const profile = (p: Partial<MatchProfile> = {}): MatchProfile => ({
  includeTerms: [
    { term: 'typescript', weight: 2 },
    { term: 'react', weight: 1 },
    { term: 'golang', weight: 1 },
  ],
  excludeTerms: ['senior'],
  regions: ['sydney'],
  workModes: ['hybrid', 'remote'],
  salaryFloor: 70000,
  experienceLevelTarget: 'graduate',
  weights: { keywords: 1, location: 1, salary: 1, experience: 1, recency: 1 },
  ...p,
});

describe('scoreOpportunity', () => {
  it('weights terms and explains each dimension', () => {
    const r = scoreOpportunity(opp(), profile(), undefined, now);
    expect(r.matchedTerms).toEqual(['typescript', 'react']);
    expect(r.missingTerms).toEqual(['golang']);
    expect(r.dimensions.keywords!.value).toBeCloseTo(0.75);
    expect(r.score).toBeCloseTo(95, 0);
    expect(r.dimensions.location!.reason).toMatch(/target region/);
  });

  it('zeroes an excluded posting and says why', () => {
    const r = scoreOpportunity(opp({ title: 'Senior TypeScript Developer' }), profile(), undefined, now);
    expect(r.excluded).toBe(true);
    expect(r.score).toBe(0);
    expect(r.excludedBy).toEqual(['senior']);
  });

  it('treats unknown salary/location as neutral, not a failure', () => {
    const r = scoreOpportunity(opp({ salaryMin: null, salaryMax: null, locationRaw: null, locationNormalized: null }), profile(), undefined, now);
    expect(r.dimensions.salary!.value).toBe(0.5);
    expect(r.dimensions.location!.value).toBe(0.5);
  });

  it('penalises unwanted work mode and low salary', () => {
    const r = scoreOpportunity(opp({ workMode: 'onsite', salaryMax: 35000 }), profile(), undefined, now);
    expect(r.dimensions.location!.value).toBe(0);
    expect(r.dimensions.salary!.value).toBeCloseTo(0.5);
  });

  it('decays recency and honours dimension weights', () => {
    const old = opp({ postedAt: new Date('2026-08-01T00:00:00Z') });
    expect(scoreOpportunity(old, profile(), undefined, now).dimensions.recency!.value).toBe(0);
    const heavy = profile({ weights: { keywords: 10, location: 0, salary: 0, experience: 0, recency: 0 } });
    expect(scoreOpportunity(opp(), heavy, undefined, now).score).toBeCloseTo(75, 0);
  });

  it('reports skill gaps from the catalogue', () => {
    const r = scoreOpportunity(opp(), profile(), { have: ['react'], catalogue: ['react', 'node', 'rust'] }, now);
    expect(r.skills).toEqual({ have: ['react'], gaps: ['node'] });
  });
});
