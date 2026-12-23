// Ratified model: see Obsidian CareerOps/Build/Core Data Model + ADR 2026-10-28.
import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  index,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity();
const fk = (name: string) => bigint(name, { mode: 'number' });
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const experienceLevel = pgEnum('experience_level', ['student', 'graduate', 'junior', 'mid', 'senior']);
export const workMode = pgEnum('work_mode', ['onsite', 'hybrid', 'remote']);
export const skillProficiency = pgEnum('skill_proficiency', ['aware', 'working', 'proficient', 'expert']);
export const termKind = pgEnum('term_kind', ['INCLUDE', 'EXCLUDE']);
export const opportunityStatus = pgEnum('opportunity_status', ['ACTIVE', 'EXPIRED', 'CLOSED', 'REMOVED']);
export const actor = pgEnum('actor', ['USER', 'SYSTEM']);
export const applicationState = pgEnum('application_state', [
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
]);

export const candidateProfile = pgTable('candidate_profile', {
  id: id(),
  displayName: text('display_name').notNull(),
  locationBase: text('location_base'),
  willingToRelocate: boolean('willing_to_relocate').notNull().default(false),
  workAuthorization: text('work_authorization'),
  experienceLevel: experienceLevel('experience_level').notNull(),
  headline: text('headline'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const skill = pgTable(
  'skill',
  {
    id: id(),
    name: text('name').notNull(), // normalised (lowercase, trimmed) in the app layer
    category: text('category'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex('skill_name_uq').on(t.name)],
);

export const candidateSkill = pgTable(
  'candidate_skill',
  {
    candidateProfileId: fk('candidate_profile_id')
      .notNull()
      .references(() => candidateProfile.id),
    skillId: fk('skill_id')
      .notNull()
      .references(() => skill.id),
    proficiency: skillProficiency('proficiency').notNull(),
    yearsExperience: numeric('years_experience'),
    evidence: text('evidence'),
  },
  (t) => [primaryKey({ columns: [t.candidateProfileId, t.skillId] })],
);

export const roleType = pgTable(
  'role_type',
  { id: id(), name: text('name').notNull() },
  (t) => [uniqueIndex('role_type_name_uq').on(t.name)],
);

export const searchProfile = pgTable(
  'search_profile',
  {
    id: id(),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(false),
    description: text('description'),
    experienceLevelTarget: experienceLevel('experience_level_target'),
    workModes: workMode('work_modes').array().notNull().default(sql`'{}'`),
    salaryFloor: numeric('salary_floor'),
    salaryCurrency: text('salary_currency').notNull().default('AUD'),
    weightKeywords: numeric('weight_keywords').notNull().default('1.0'),
    weightLocation: numeric('weight_location').notNull().default('1.0'),
    weightSalary: numeric('weight_salary').notNull().default('1.0'),
    weightExperience: numeric('weight_experience').notNull().default('1.0'),
    weightRecency: numeric('weight_recency').notNull().default('1.0'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('search_profile_name_uq').on(t.name),
    // At most one active profile.
    uniqueIndex('search_profile_one_active').on(t.isActive).where(sql`${t.isActive}`),
  ],
);

export const searchProfileTerm = pgTable('search_profile_term', {
  id: id(),
  searchProfileId: fk('search_profile_id')
    .notNull()
    .references(() => searchProfile.id),
  kind: termKind('kind').notNull(),
  term: text('term').notNull(),
  weight: numeric('weight').notNull().default('1.0'),
});

export const searchProfileRegion = pgTable('search_profile_region', {
  id: id(),
  searchProfileId: fk('search_profile_id')
    .notNull()
    .references(() => searchProfile.id),
  region: text('region').notNull(),
});

export const searchProfileRoleType = pgTable(
  'search_profile_role_type',
  {
    searchProfileId: fk('search_profile_id')
      .notNull()
      .references(() => searchProfile.id),
    roleTypeId: fk('role_type_id')
      .notNull()
      .references(() => roleType.id),
  },
  (t) => [primaryKey({ columns: [t.searchProfileId, t.roleTypeId] })],
);

export const opportunity = pgTable(
  'opportunity',
  {
    id: id(),
    title: text('title').notNull(),
    companyName: text('company_name').notNull(),
    locationRaw: text('location_raw'),
    locationNormalized: text('location_normalized'),
    workMode: workMode('work_mode'),
    salaryMin: numeric('salary_min'),
    salaryMax: numeric('salary_max'),
    salaryCurrency: text('salary_currency'), // nullable, no default: unknown stays unknown
    salaryRaw: text('salary_raw'),
    experienceLevel: experienceLevel('experience_level'),
    descriptionText: text('description_text'),
    postingUrl: text('posting_url'),
    source: text('source').notNull(), // includes 'MANUAL'
    sourceJobId: text('source_job_id').notNull(), // hash fallback when a source has no ID
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    postedDate: date('posted_date'),
    closingDate: date('closing_date'),
    status: opportunityStatus('status').notNull().default('ACTIVE'),
    canonicalOpportunityId: fk('canonical_opportunity_id'), // affordance; cross-source dedup deferred
    rawPayload: jsonb('raw_payload'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('opportunity_source_job_uq').on(t.source, t.sourceJobId),
    check(
      'opportunity_salary_range',
      sql`${t.salaryMax} IS NULL OR ${t.salaryMin} IS NULL OR ${t.salaryMax} >= ${t.salaryMin}`,
    ),
  ],
);

export const opportunitySnapshot = pgTable('opportunity_snapshot', {
  id: id(),
  opportunityId: fk('opportunity_id')
    .notNull()
    .references(() => opportunity.id),
  capturedAt: timestamp('captured_at', { withTimezone: true }).notNull().defaultNow(),
  changedFields: text('changed_fields').array().notNull(),
  rawPayload: jsonb('raw_payload'),
});

export const opportunityMatch = pgTable(
  'opportunity_match',
  {
    opportunityId: fk('opportunity_id')
      .notNull()
      .references(() => opportunity.id),
    searchProfileId: fk('search_profile_id')
      .notNull()
      .references(() => searchProfile.id),
    score: numeric('score').notNull(),
    scoreBreakdown: jsonb('score_breakdown').notNull(),
    computedAt: timestamp('computed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.opportunityId, t.searchProfileId] })],
);

export const application = pgTable(
  'application',
  {
    id: id(),
    opportunityId: fk('opportunity_id')
      .notNull()
      .references(() => opportunity.id),
    searchProfileId: fk('search_profile_id').references(() => searchProfile.id),
    resumeVersionId: fk('resume_version_id').references(() => resumeVersion.id),
    state: applicationState('state').notNull().default('DISCOVERED'),
    priority: bigint('priority', { mode: 'number' }),
    notes: text('notes'),
    externalRef: text('external_ref'),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    // The next dated thing: an interview, a call, a reminder to follow up.
    nextStep: text('next_step'),
    nextStepAt: timestamp('next_step_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // At most one non-terminal application per opportunity.
    uniqueIndex('application_one_open_per_opportunity')
      .on(t.opportunityId)
      .where(sql`${t.state} NOT IN ('ACCEPTED','REJECTED','WITHDRAWN','LAPSED')`),
    index('application_state_idx').on(t.state),
  ],
);

export const applicationStateChange = pgTable('application_state_change', {
  id: id(),
  applicationId: fk('application_id')
    .notNull()
    .references(() => application.id),
  fromState: applicationState('from_state'),
  toState: applicationState('to_state').notNull(),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
  reason: text('reason'),
  actor: actor('actor').notNull(),
});

// ---------- Resume versions (Phase 3) ----------
export const resumeVersion = pgTable(
  'resume_version',
  {
    id: id(),
    label: text('label').notNull(),
    content: text('content').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('resume_version_label_uq').on(t.label)],
);

// ---------- Outreach (Phase 4): a CRM with a review queue. Nothing here sends. ----------
export const outreachStatus = pgEnum('outreach_status', ['DRAFT', 'APPROVED', 'SENT', 'DISCARDED']);

export const contact = pgTable('contact', {
  id: id(),
  name: text('name').notNull(),
  companyName: text('company_name').notNull(),
  role: text('role'),
  channel: text('channel').notNull(), // email, linkedin, other
  handle: text('handle').notNull(),
  notes: text('notes'),
  doNotContact: boolean('do_not_contact').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex('contact_channel_handle_uq').on(t.channel, t.handle)]);

export const outreachMessage = pgTable(
  'outreach_message',
  {
    id: id(),
    contactId: fk('contact_id')
      .notNull()
      .references(() => contact.id),
    applicationId: fk('application_id').references(() => application.id),
    subject: text('subject'),
    body: text('body').notNull(),
    status: outreachStatus('status').notNull().default('DRAFT'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // Duplicate prevention: one unsent message per contact.
    uniqueIndex('outreach_one_pending_per_contact')
      .on(t.contactId)
      .where(sql`${t.status} IN ('DRAFT','APPROVED')`),
    check('outreach_sent_needs_approval', sql`${t.status} <> 'SENT' OR (${t.approvedAt} IS NOT NULL AND ${t.sentAt} IS NOT NULL)`),
  ],
);

export const outreachEvent = pgTable('outreach_event', {
  id: id(),
  messageId: fk('message_id')
    .notNull()
    .references(() => outreachMessage.id),
  event: text('event').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
});
