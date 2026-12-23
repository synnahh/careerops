// Fictional data for demos. Every company, person and address here is invented.
import type { ApplicationState } from './applicationState.js';
import * as s from './db/schema.js';
import type { Db } from './db/types.js';
import type { Level } from './matching.js';
import { localDate } from './insights.js';
import { rescore } from './services.js';

const DAY = 86_400_000;
type Mode = 'onsite' | 'hybrid' | 'remote';
type Step = [ApplicationState, number]; // state, days ago

interface Demo {
  title: string;
  company: string;
  loc: string;
  mode: Mode;
  pay?: [number, number];
  level: Level;
  posted: number;
  closes?: number;
  text: string;
  path?: Step[];
  resume?: 0 | 1;
  notes?: string;
  next?: [string, number, number]; // what, days from now, hour
}

const upTo = (state: ApplicationState, days: number[]): Step[] => {
  const order: ApplicationState[] = ['DISCOVERED', 'REVIEWING', 'SHORTLISTED', 'PREPARING', 'READY_FOR_REVIEW', 'SUBMITTED', 'INTERVIEWING', 'OFFER'];
  return order.slice(0, order.indexOf(state) + 1).map((st, i) => [st, days[Math.min(i, days.length - 1)]!]);
};

const JOBS: Demo[] = [
  { title: 'Graduate Software Engineer', company: 'Tidewater Labs', loc: 'Sydney NSW', mode: 'hybrid', pay: [82000, 92000], level: 'graduate', posted: 38, text: 'TypeScript, React and Node services on PostgreSQL. You will ship features in your first month with a mentor.', path: upTo('OFFER', [36, 35, 34, 33, 31, 30, 17, 1]), resume: 1, notes: 'Offer call went well. Ask about the learning budget and start date.', next: ['Reply to the offer', 3, 17] },
  { title: 'Junior Full Stack Developer', company: 'Paperbark Health', loc: 'Sydney NSW', mode: 'hybrid', pay: [78000, 88000], level: 'junior', posted: 25, text: 'React and TypeScript front end, Node API, PostgreSQL. Testing culture and CI matter to us.', path: upTo('INTERVIEWING', [23, 22, 21, 19, 18, 17, 3]), resume: 1, notes: 'Technical interview: pair programming on a small React app.', next: ['Technical interview', 1, 10] },
  { title: 'Associate Engineer, Platform', company: 'Northline Rail', loc: 'Sydney NSW', mode: 'onsite', pay: [85000, 95000], level: 'graduate', posted: 30, text: 'Python and Docker tooling, AWS deployments, Linux.', path: upTo('INTERVIEWING', [28, 27, 26, 25, 23, 22, 6]), resume: 0, next: ['Phone interview', -1, 14] },
  { title: 'Graduate Developer Program', company: 'Kestrel Mutual', loc: 'Sydney NSW', mode: 'hybrid', pay: [76000, 80000], level: 'graduate', posted: 40, text: 'Rotations across web, data and cloud. Java, SQL and TypeScript.', path: upTo('SUBMITTED', [37, 36, 35, 30, 27, 26]), resume: 0 },
  { title: 'Frontend Developer', company: 'Lumen & Oak', loc: 'Remote, Australia', mode: 'remote', pay: [80000, 95000], level: 'junior', posted: 14, text: 'React, TypeScript, accessibility and design systems.', path: upTo('SUBMITTED', [12, 11, 10, 9, 8, 7]), resume: 1 },
  { title: 'Junior Web Engineer', company: 'Harbourside Tickets', loc: 'Sydney NSW', mode: 'hybrid', pay: [75000, 85000], level: 'junior', posted: 11, text: 'Node, React, PostgreSQL and Docker. High traffic on sale days.', path: upTo('SUBMITTED', [9, 8, 7, 5, 4, 3]), resume: 1 },
  { title: 'Graduate Backend Engineer', company: 'Fathom Freight', loc: 'Sydney NSW', mode: 'hybrid', pay: [84000, 94000], level: 'graduate', posted: 8, closes: 5, text: 'TypeScript and Node services, PostgreSQL, Docker, some AWS.', path: upTo('READY_FOR_REVIEW', [7, 6, 5, 3, 1]), resume: 1, notes: 'Letter is drafted. Check the paragraph about logistics.' },
  { title: 'Software Engineer, Early Career', company: 'Wattle Energy', loc: 'Sydney NSW', mode: 'hybrid', pay: [86000, 98000], level: 'graduate', posted: 9, closes: 3, text: 'React dashboards over energy data. TypeScript, Python, SQL.', path: upTo('PREPARING', [6, 5, 4, 2]), resume: 1 },
  { title: 'Junior Developer', company: 'Quill Studio', loc: 'Melbourne VIC', mode: 'remote', pay: [72000, 80000], level: 'junior', posted: 6, text: 'React sites for publishers. TypeScript and accessibility.', path: upTo('SHORTLISTED', [4, 3, 2]) },
  { title: 'Web Application Developer', company: 'Bluegum Tools', loc: 'Sydney NSW', mode: 'onsite', level: 'junior', posted: 5, text: 'Node and React for internal tools.', path: upTo('REVIEWING', [3, 2]) },
  { title: 'Graduate Cloud Engineer', company: 'Stratum Nine', loc: 'Sydney NSW', mode: 'hybrid', pay: [88000, 96000], level: 'graduate', posted: 4, text: 'AWS, Docker, Kubernetes and Python.', path: upTo('DISCOVERED', [2]) },
  { title: 'Junior Software Engineer', company: 'Banksia Bank', loc: 'Sydney NSW', mode: 'hybrid', pay: [80000, 90000], level: 'junior', posted: 70, text: 'Java and SQL services.', path: [...upTo('SUBMITTED', [68, 67, 66, 64, 63, 62]), ['REJECTED', 47]], resume: 0 },
  { title: 'Graduate Engineer', company: 'Copper Coast Robotics', loc: 'Adelaide SA', mode: 'onsite', pay: [78000, 84000], level: 'graduate', posted: 66, text: 'C++ and Python on Linux.', path: [...upTo('SUBMITTED', [64, 63, 62, 60, 56, 55]), ['REJECTED', 45]], resume: 0 },
  { title: 'Junior React Developer', company: 'Magpie Media', loc: 'Sydney NSW', mode: 'hybrid', pay: [74000, 82000], level: 'junior', posted: 58, text: 'React, TypeScript and GraphQL.', path: [...upTo('INTERVIEWING', [56, 55, 54, 52, 50, 48, 38]), ['REJECTED', 29]], resume: 1, notes: 'Feedback: good code, wanted more GraphQL.' },
  { title: 'Integration Developer', company: 'Saltbush Systems', loc: 'Sydney NSW', mode: 'hybrid', level: 'junior', posted: 52, text: 'Node, SQL and AWS integrations.', path: [...upTo('SUBMITTED', [50, 49, 48, 46, 42, 41]), ['LAPSED', 11]], resume: 0 },
  { title: 'Trainee Developer', company: 'Civic Ledger Co', loc: 'Canberra ACT', mode: 'onsite', pay: [68000, 74000], level: 'graduate', posted: 48, text: 'Java and SQL for government systems.', path: [...upTo('PREPARING', [46, 45, 44, 42]), ['WITHDRAWN', 40]] },
  { title: 'Support Engineer', company: 'Pelican Cloud', loc: 'Sydney NSW', mode: 'onsite', pay: [65000, 70000], level: 'junior', posted: 34, text: 'Customer support, Linux and SQL.', path: [['DISCOVERED', 32], ['REVIEWING', 31], ['REJECTED', 31]] },
  { title: 'Graduate Product Engineer', company: 'Brightwater AI', loc: 'Sydney NSW', mode: 'hybrid', pay: [90000, 105000], level: 'graduate', posted: 1, closes: 12, text: 'Own features end to end in TypeScript, React, Node and PostgreSQL. Docker and AWS help.' },
  { title: 'Junior TypeScript Developer', company: 'Ferrymans', loc: 'Sydney NSW', mode: 'remote', pay: [82000, 90000], level: 'graduate', posted: 2, closes: 9, text: 'TypeScript across the stack: React, Node, GraphQL.' },
  { title: 'Graduate Full Stack Engineer', company: 'Redgum Analytics', loc: 'Parramatta, Sydney NSW', mode: 'hybrid', pay: [80000, 88000], level: 'graduate', posted: 3, text: 'React, Python and PostgreSQL. Data heavy interfaces.' },
  { title: 'Associate Web Developer', company: 'Spinnaker Travel', loc: 'Sydney NSW', mode: 'hybrid', pay: [70000, 78000], level: 'junior', posted: 6, text: 'React and accessibility. Some GraphQL.' },
  { title: 'Junior DevOps Engineer', company: 'Ironbark Hosting', loc: 'Remote, Australia', mode: 'remote', pay: [85000, 95000], level: 'junior', posted: 4, text: 'Kubernetes, Docker, AWS, Linux and Python.' },
  { title: 'Graduate Data Engineer', company: 'Estuary Data', loc: 'Melbourne VIC', mode: 'hybrid', pay: [84000, 92000], level: 'graduate', posted: 7, text: 'Python, SQL and AWS pipelines.' },
  { title: 'Junior Java Developer', company: 'Meridian Claims', loc: 'Brisbane QLD', mode: 'onsite', pay: [75000, 83000], level: 'junior', posted: 13, text: 'Java, SQL and Docker.' },
  { title: 'Senior Frontend Engineer', company: 'Coral & Co', loc: 'Sydney NSW', mode: 'hybrid', pay: [150000, 170000], level: 'senior', posted: 3, text: 'Lead React and TypeScript work.' },
];

const SKILLS: [string, 'aware' | 'working' | 'proficient' | 'expert' | null][] = [
  ['typescript', 'proficient'], ['react', 'proficient'], ['node', 'working'], ['postgresql', 'working'], ['python', 'working'], ['sql', 'working'], ['accessibility', 'aware'],
  ['docker', null], ['aws', null], ['java', null], ['graphql', null], ['kubernetes', null],
];

export async function seedDemo(db: Db, now = new Date()): Promise<void> {
  if ((await db.select().from(s.opportunity).limit(1)).length) return;
  const at = (daysAgo: number, order = 0) => new Date(now.getTime() - daysAgo * DAY - 3_600_000 + order * 60_000);
  const date = (daysAgo: number) => localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo));

  const [me] = await db.insert(s.candidateProfile).values({ displayName: 'Demo Candidate', locationBase: 'Sydney NSW', experienceLevel: 'graduate', headline: 'Graduate full stack developer' }).returning();
  for (const [name, proficiency] of SKILLS) {
    const [k] = await db.insert(s.skill).values({ name }).returning();
    if (proficiency) await db.insert(s.candidateSkill).values({ candidateProfileId: me!.id, skillId: k!.id, proficiency });
  }
  const resumes = await db.insert(s.resumeVersion).values([
    { label: 'General 2026', content: 'Demo resume.\n\nGraduate developer with web and data projects.' },
    { label: 'Full stack focus', content: 'Demo resume.\n\nLeads with TypeScript, React and Node project work.' },
  ]).returning();
  const profiles = await db.insert(s.searchProfile).values([
    { name: 'Graduate full stack', isActive: true, experienceLevelTarget: 'graduate', workModes: ['hybrid', 'remote'], salaryFloor: '75000', weightKeywords: '2' },
    { name: 'Cloud and platform', experienceLevelTarget: 'graduate', salaryFloor: '80000', weightKeywords: '2' },
  ]).returning();
  const [web, cloud] = [profiles[0]!.id, profiles[1]!.id];
  await db.insert(s.searchProfileTerm).values([
    { searchProfileId: web, kind: 'INCLUDE', term: 'typescript', weight: '2' },
    { searchProfileId: web, kind: 'INCLUDE', term: 'react', weight: '2' },
    { searchProfileId: web, kind: 'INCLUDE', term: 'node', weight: '1' },
    { searchProfileId: web, kind: 'INCLUDE', term: 'postgresql', weight: '1' },
    { searchProfileId: web, kind: 'EXCLUDE', term: 'senior' },
    { searchProfileId: cloud, kind: 'INCLUDE', term: 'aws', weight: '2' },
    { searchProfileId: cloud, kind: 'INCLUDE', term: 'docker', weight: '2' },
    { searchProfileId: cloud, kind: 'INCLUDE', term: 'kubernetes', weight: '1' },
    { searchProfileId: cloud, kind: 'EXCLUDE', term: 'senior' },
  ]);
  await db.insert(s.searchProfileRegion).values([{ searchProfileId: web, region: 'sydney' }, { searchProfileId: cloud, region: 'sydney' }]);

  const appIds: number[] = [];
  for (const [i, j] of JOBS.entries()) {
    const [o] = await db.insert(s.opportunity).values({
      title: j.title, companyName: j.company, locationRaw: j.loc, locationNormalized: j.loc.toLowerCase(), workMode: j.mode,
      salaryMin: j.pay ? String(j.pay[0]) : null, salaryMax: j.pay ? String(j.pay[1]) : null, salaryCurrency: j.pay ? 'AUD' : null,
      experienceLevel: j.level, descriptionText: j.text, source: 'DEMO', sourceJobId: `demo-${i}`, firstSeenAt: at(j.posted),
      postedDate: date(j.posted), closingDate: j.closes === undefined ? null : date(-j.closes),
    }).returning();
    if (!j.path) continue;
    const submitted = j.path.find(([st]) => st === 'SUBMITTED');
    const [a] = await db.insert(s.application).values({
      opportunityId: o!.id, searchProfileId: /cloud|platform/i.test(j.title) ? cloud : web, state: j.path.at(-1)![0],
      resumeVersionId: j.resume === undefined ? null : resumes[j.resume]!.id, notes: j.notes ?? null,
      nextStep: j.next?.[0] ?? null,
      nextStepAt: j.next ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + j.next[1], j.next[2]) : null,
      submittedAt: submitted ? at(submitted[1]) : null, createdAt: at(j.path[0]![1]),
    }).returning();
    appIds.push(a!.id);
    await db.insert(s.applicationStateChange).values(
      j.path.map(([toState, days], n) => ({ applicationId: a!.id, fromState: n ? j.path![n - 1]![0] : null, toState, changedAt: at(days, n), actor: 'USER' as const })),
    );
  }

  const contacts = await db.insert(s.contact).values([
    { name: 'Priya Example', companyName: 'Fathom Freight', role: 'Engineering manager', channel: 'email', handle: 'priya@fathom.example' },
    { name: 'Tom Example', companyName: 'Kestrel Mutual', role: 'Graduate program lead', channel: 'linkedin', handle: 'tom-example' },
    { name: 'Mei Example', companyName: 'Paperbark Health', role: 'Senior engineer', channel: 'email', handle: 'mei@paperbark.example' },
  ]).returning();
  const messages = await db.insert(s.outreachMessage).values([
    { contactId: contacts[0]!.id, applicationId: appIds[6], body: "Hi Priya,\n\nI'm applying for the Graduate Backend Engineer role. I have built Node and PostgreSQL services and would like to hear how your team works.\n\nThanks", status: 'APPROVED' as const, approvedAt: at(1) },
    { contactId: contacts[1]!.id, applicationId: appIds[3], body: 'Hi Tom,\n\nI applied to the graduate program last month. Is there anything else I can send you?\n\nThanks', status: 'DRAFT' as const },
    { contactId: contacts[2]!.id, applicationId: appIds[1], body: 'Hi Mei,\n\nThanks for talking through the team at the meetup.', status: 'SENT' as const, approvedAt: at(5), sentAt: at(5) },
  ]).returning();
  await db.insert(s.outreachEvent).values([
    { messageId: messages[0]!.id, event: 'CREATED', at: at(1) }, { messageId: messages[0]!.id, event: 'APPROVED', at: at(1, 5) },
    { messageId: messages[1]!.id, event: 'CREATED', at: at(1) },
    { messageId: messages[2]!.id, event: 'CREATED', at: at(5) }, { messageId: messages[2]!.id, event: 'APPROVED', at: at(5, 5) }, { messageId: messages[2]!.id, event: 'SENT', at: at(5, 9) },
  ]);
  await rescore(db, web);
  await rescore(db, cloud);
}
