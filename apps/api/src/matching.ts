// Deterministic, explainable match scoring (Phase 2). No model involved: every
// number in the breakdown can be traced to a rule below.
export type Level = 'student' | 'graduate' | 'junior' | 'mid' | 'senior';
const LEVELS: Level[] = ['student', 'graduate', 'junior', 'mid', 'senior'];

export interface MatchOpportunity {
  title: string;
  descriptionText: string | null;
  locationRaw: string | null;
  locationNormalized: string | null;
  workMode: 'onsite' | 'hybrid' | 'remote' | null;
  salaryMin: number | null;
  salaryMax: number | null;
  experienceLevel: Level | null;
  postedAt: Date;
}

export interface MatchProfile {
  includeTerms: { term: string; weight: number }[];
  excludeTerms: string[];
  regions: string[];
  workModes: ('onsite' | 'hybrid' | 'remote')[];
  salaryFloor: number | null;
  experienceLevelTarget: Level | null;
  weights: { keywords: number; location: number; salary: number; experience: number; recency: number };
}

export interface MatchResult {
  score: number; // 0-100
  excluded: boolean;
  dimensions: Record<string, { value: number; weight: number; reason: string }>;
  matchedTerms: string[];
  missingTerms: string[];
  excludedBy: string[];
  skills: { have: string[]; gaps: string[] };
}

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const has = (haystack: string, needle: string) => haystack.includes(needle.trim().toLowerCase());

export function scoreOpportunity(
  opp: MatchOpportunity,
  profile: MatchProfile,
  skills: { have: string[]; catalogue: string[] } = { have: [], catalogue: [] },
  now: Date = new Date(),
): MatchResult {
  const text = `${opp.title}\n${opp.descriptionText ?? ''}`.toLowerCase();
  const dims: MatchResult['dimensions'] = {};

  // Keywords
  const matchedTerms = profile.includeTerms.filter((t) => has(text, t.term)).map((t) => t.term);
  const missingTerms = profile.includeTerms.filter((t) => !has(text, t.term)).map((t) => t.term);
  const totalW = profile.includeTerms.reduce((s, t) => s + t.weight, 0);
  const hitW = profile.includeTerms.filter((t) => has(text, t.term)).reduce((s, t) => s + t.weight, 0);
  const excludedBy = profile.excludeTerms.filter((t) => has(text, t));
  dims.keywords = {
    value: totalW === 0 ? 1 : clamp(hitW / totalW),
    weight: profile.weights.keywords,
    reason: totalW === 0 ? 'No include terms configured' : `Matched ${matchedTerms.length}/${profile.includeTerms.length} terms`,
  };

  // Location / work mode
  const loc = `${opp.locationNormalized ?? ''} ${opp.locationRaw ?? ''}`.toLowerCase();
  const modeOk = profile.workModes.length === 0 || opp.workMode === null || profile.workModes.includes(opp.workMode);
  let locValue: number;
  let locReason: string;
  if (!modeOk) {
    locValue = 0;
    locReason = `Work mode ${opp.workMode} not wanted`;
  } else if (opp.workMode === 'remote' || profile.regions.length === 0) {
    locValue = 1;
    locReason = opp.workMode === 'remote' ? 'Remote' : 'No regions configured';
  } else if (loc.trim() === '') {
    locValue = 0.5;
    locReason = 'Location unknown';
  } else if (profile.regions.some((r) => has(loc, r))) {
    locValue = 1;
    locReason = 'In a target region';
  } else {
    locValue = 0;
    locReason = 'Outside target regions';
  }
  dims.location = { value: locValue, weight: profile.weights.location, reason: locReason };

  // Salary
  const top = opp.salaryMax ?? opp.salaryMin;
  if (profile.salaryFloor === null) {
    dims.salary = { value: 1, weight: profile.weights.salary, reason: 'No salary floor set' };
  } else if (top === null) {
    dims.salary = { value: 0.5, weight: profile.weights.salary, reason: 'Salary not disclosed' };
  } else {
    dims.salary = {
      value: clamp(top / profile.salaryFloor),
      weight: profile.weights.salary,
      reason: top >= profile.salaryFloor ? 'Meets floor' : `Top of range ${top} below floor ${profile.salaryFloor}`,
    };
  }

  // Experience
  if (profile.experienceLevelTarget === null) {
    dims.experience = { value: 1, weight: profile.weights.experience, reason: 'No target level' };
  } else if (opp.experienceLevel === null) {
    dims.experience = { value: 0.5, weight: profile.weights.experience, reason: 'Level not stated' };
  } else {
    const d = Math.abs(LEVELS.indexOf(opp.experienceLevel) - LEVELS.indexOf(profile.experienceLevelTarget));
    dims.experience = {
      value: d === 0 ? 1 : d === 1 ? 0.5 : 0,
      weight: profile.weights.experience,
      reason: d === 0 ? 'Level matches' : `${d} level(s) from target`,
    };
  }

  // Recency: 1 within a week, linearly to 0 at 60 days.
  const days = Math.max(0, (now.getTime() - opp.postedAt.getTime()) / 86_400_000);
  dims.recency = {
    value: days <= 7 ? 1 : clamp(1 - (days - 7) / 53),
    weight: profile.weights.recency,
    reason: `${Math.floor(days)} day(s) old`,
  };

  const wSum = Object.values(dims).reduce((s, d) => s + d.weight, 0);
  const weighted = wSum === 0 ? 0 : Object.values(dims).reduce((s, d) => s + d.value * d.weight, 0) / wSum;
  const excluded = excludedBy.length > 0;

  // Skill gap: catalogue skills the posting mentions, split by whether Rob has them.
  const mentioned = skills.catalogue.filter((s) => has(text, s));
  const haveSet = new Set(skills.have.map((s) => s.toLowerCase()));

  return {
    score: excluded ? 0 : Math.round(weighted * 1000) / 10,
    excluded,
    dimensions: dims,
    matchedTerms,
    missingTerms,
    excludedBy,
    skills: {
      have: mentioned.filter((s) => haveSet.has(s.toLowerCase())),
      gaps: mentioned.filter((s) => !haveSet.has(s.toLowerCase())),
    },
  };
}
