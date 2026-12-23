export const STATES = [
  'DISCOVERED', 'REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW', 'SUBMITTED', 'INTERVIEWING', 'OFFER',
  'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'LAPSED',
] as const;
export type State = (typeof STATES)[number];
export type WorkMode = 'onsite' | 'hybrid' | 'remote';
export type Level = 'student' | 'graduate' | 'junior' | 'mid' | 'senior';
export const LEVELS: Level[] = ['student', 'graduate', 'junior', 'mid', 'senior'];
export const WORK_MODES: WorkMode[] = ['hybrid', 'remote', 'onsite'];

export interface Sources { sources: { id: string; ready: boolean }[]; search: { words: string[]; where: string } }
export interface Meta { mode: 'postgres' | 'local' | 'demo'; draftingModel: string | null }
export interface Breakdown {
  score: number;
  excluded: boolean;
  dimensions: Record<string, { value: number; weight: number; reason: string }>;
  matchedTerms: string[];
  missingTerms: string[];
  skills: { have: string[]; gaps: string[] };
}
export interface JobFacts {
  title: string;
  companyName: string;
  postingUrl: string | null;
  locationRaw: string | null;
  workMode: WorkMode | null;
  salaryMin: string | null;
  salaryMax: string | null;
  salaryCurrency: string | null;
  closingDate: string | null;
}
export interface Opportunity extends JobFacts {
  id: number;
  source: string;
  status: 'ACTIVE' | 'EXPIRED' | 'CLOSED' | 'REMOVED';
  salaryRaw: string | null;
  experienceLevel: Level | null;
  descriptionText: string | null;
  postedDate: string | null;
  firstSeenAt: string;
  match: { score: number; breakdown: Breakdown } | null;
  application: { id: number; state: State } | null;
}
export interface Application {
  id: number;
  state: State;
  notes: string | null;
  resumeVersionId: number | null;
  submittedAt: string | null;
  nextStep: string | null;
  nextStepAt: string | null;
  lastChangeAt: string;
  score: number | null;
  opportunity: JobFacts & { id: number };
}
export interface HistoryItem { id: number; toState: State; changedAt: string; reason: string | null }
export interface Attention {
  kind: 'offer' | 'review' | 'interview' | 'event' | 'closing' | 'follow_up' | 'outreach' | 'match';
  title: string;
  detail: string;
  view: 'pipeline' | 'opportunities' | 'outreach';
  id: number;
  at?: string;
}
export interface Upcoming { kind: 'event' | 'closing' | 'match'; date: string; at?: string; title: string; detail: string; view: 'pipeline' | 'opportunities'; id: number }
export interface Waiting { id: number; title: string; companyName: string; days: number }
export interface FlowStage { key: string; label: string; reached: number; advanced: number; open: number; closed: number }
export interface Dashboard {
  summary: {
    totals: { applications: number; submitted: number };
    responseRatePct: number | null;
    interviewRatePct: number | null;
    bySearchProfile: { searchProfileId: number; name: string; submitted: number; interviews: number }[];
    byResumeVersion: { resumeVersionId: number; label: string; submitted: number; interviews: number }[];
  };
  medianDaysToReply: number | null;
  openApplications: number;
  activeOpportunities: number;
  activeProfile: { id: number; name: string } | null;
  attention: Attention[];
  upcoming: Upcoming[];
  waiting: Waiting[];
  followUpDays: number;
  today: string;
  flow: FlowStage[];
  weekly: { weekStart: string; submitted: number; interviews: number }[];
  skillDemand: { name: string; have: boolean; postings: number }[];
  topMatches: { id: number; title: string; companyName: string; locationRaw: string | null; workMode: WorkMode | null; score: number }[];
  activity: { id: number; applicationId: number; toState: State; at: string; title: string; companyName: string }[];
}
export interface Term { term: string; weight: number }
export interface SearchProfileSummary { id: number; name: string; isActive: boolean }
export interface SearchProfile extends SearchProfileSummary {
  description: string | null;
  experienceLevelTarget: Level | null;
  workModes: WorkMode[];
  salaryFloor: string | null;
  salaryCurrency: string;
  weightKeywords: string;
  weightLocation: string;
  weightSalary: string;
  weightExperience: string;
  weightRecency: string;
  includeTerms: Term[];
  excludeTerms: string[];
  regions: string[];
  roleTypes: string[];
}
export interface Preview { total: number; excluded: number; top: { id: number; title: string; companyName: string; score: number }[] }
export interface Contact { id: number; name: string; companyName: string; role: string | null; channel: 'email' | 'linkedin' | 'other'; handle: string; doNotContact: boolean }
export interface Message { id: number; contactId: number; subject: string | null; body: string; status: 'DRAFT' | 'APPROVED' | 'SENT' | 'DISCARDED'; sentAt: string | null; createdAt: string; contact: Contact }
export type Proficiency = 'aware' | 'working' | 'proficient' | 'expert';
export interface Skill { name: string; proficiency: Proficiency; category?: string | null; yearsExperience?: string | null; evidence?: string | null }
export interface Me {
  profile: { displayName: string; experienceLevel: Level; locationBase: string | null; headline: string | null; willingToRelocate: boolean; workAuthorization: string | null } | null;
  skills: Skill[];
}
export interface Resume { id: number; label: string; content: string; createdAt: string }
