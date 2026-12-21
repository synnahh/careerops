import { Fragment, useEffect, useState } from 'react';
import { Outreach, Resumes } from './Outreach';
import { Err, useLoad } from './ui';
import {
  api,
  fmtPct,
  groupByState,
  type Application,
  type Opportunity,
  type SearchProfile,
  type Summary,
} from './api';
import './styles.css';

type Tab = 'dashboard' | 'opportunities' | 'pipeline' | 'profiles' | 'outreach' | 'me';
const TABS: Tab[] = ['dashboard', 'opportunities', 'pipeline', 'profiles', 'outreach', 'me'];

function Dashboard() {
  const { data, error } = useLoad<Summary>('/analytics/summary');
  if (error) return <Err msg={error} />;
  if (!data) return <p>Loadingâ€¦</p>;
  return (
    <section>
      <div className="stats">
        <div><b>{data.totals.applications}</b><span>Applications</span></div>
        <div><b>{data.totals.submitted}</b><span>Submitted</span></div>
        <div><b>{fmtPct(data.responseRatePct)}</b><span>Response rate</span></div>
        <div><b>{fmtPct(data.interviewRatePct)}</b><span>Interview rate</span></div>
      </div>
      <h3>By state</h3>
      <ul>{Object.entries(data.byState).map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>
      {data.byResumeVersion.length > 0 && (
        <>
          <h3>By resume version</h3>
          <ul>{data.byResumeVersion.map((r) => <li key={r.resumeVersionId}>{r.label}: {r.submitted} submitted, {r.interviews} interview(s)</li>)}</ul>
        </>
      )}
      <h3>By search profile</h3>
      {data.bySearchProfile.length === 0 ? <p>No data yet.</p> : (
        <table><thead><tr><th>Profile</th><th>Apps</th><th>Submitted</th><th>Interviews</th></tr></thead>
          <tbody>{data.bySearchProfile.map((r) => (
            <tr key={r.searchProfileId}><td>{r.name}</td><td>{r.applications}</td><td>{r.submitted}</td><td>{r.interviews}</td></tr>
          ))}</tbody></table>
      )}
    </section>
  );
}

function Opportunities() {
  const { data, error, reload } = useLoad<{ opportunities: Opportunity[] }>('/opportunities');
  const [open, setOpen] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ title: '', companyName: '', descriptionText: '' });
  const [query, setQuery] = useState('');

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn();
      setMsg(ok);
      reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <section>
      <Err msg={error} />
      {msg && <p className="note">{msg}</p>}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => api('/opportunities', { method: 'POST', body: form }), 'Opportunity added').then(() =>
            setForm({ title: '', companyName: '', descriptionText: '' }),
          );
        }}
      >
        <input placeholder="Title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <input placeholder="Company" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
        <input placeholder="Description / keywords" value={form.descriptionText} onChange={(e) => setForm({ ...form, descriptionText: e.target.value })} />
        <button>Add manually</button>
      </form>
      <div className="row">
        <input placeholder="Discover remote jobs (query)" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button onClick={() => void run(async () => {
          const r = await api<{ fetched: number; created: number }>('/discovery/run', { method: 'POST', body: { source: 'remotive', query } });
          setMsg(`Fetched ${r.fetched}, ${r.created} new (source: Remotive)`);
        }, '')}>Run discovery</button>
      </div>
      <table>
        <thead><tr><th>Score</th><th>Role</th><th>Company</th><th>Where</th><th /></tr></thead>
        <tbody>
          {data?.opportunities.map((o) => (
            <Fragment key={o.id}>
              <tr>
                <td>{o.match ? o.match.score.toFixed(1) : 'â€”'}</td>
                <td>{o.postingUrl ? <a href={o.postingUrl} target="_blank" rel="noreferrer">{o.title}</a> : o.title}</td>
                <td>{o.companyName}</td>
                <td>{o.workMode ?? o.locationRaw ?? 'â€”'}</td>
                <td>
                  <button onClick={() => setOpen(open === o.id ? null : o.id)}>Why?</button>{' '}
                  <button onClick={() => void run(() => api('/applications', { method: 'POST', body: { opportunityId: o.id } }), 'Added to pipeline')}>Track</button>
                </td>
              </tr>
              {open === o.id && (
                <tr><td colSpan={5}>
                  {o.match ? (
                    <div className="why">
                      <ul>{Object.entries(o.match.breakdown.dimensions).map(([k, d]) => (
                        <li key={k}><b>{k}</b> {(d.value * 100).toFixed(0)}% (weight {d.weight}) â€” {d.reason}</li>
                      ))}</ul>
                      <p>Matched: {o.match.breakdown.matchedTerms.join(', ') || 'â€”'} Â· Missing: {o.match.breakdown.missingTerms.join(', ') || 'â€”'}</p>
                      <p>Skills you have: {o.match.breakdown.skills.have.join(', ') || 'â€”'} Â· Gaps: {o.match.breakdown.skills.gaps.join(', ') || 'â€”'}</p>
                    </div>
                  ) : <p>Activate a search profile to score this.</p>}
                </td></tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      {data?.opportunities.length === 0 && <p>No opportunities yet â€” add one or run discovery.</p>}
    </section>
  );
}

function Pipeline() {
  const apps = useLoad<Application[]>('/applications');
  const transitions = useLoad<Record<string, string[]>>('/applications/transitions');
  const [msg, setMsg] = useState<string | null>(null);
  const resumes = useLoad<{ id: number; label: string }[]>('/resumes');
  const [draftText, setDraftText] = useState<string | null>(null);

  const makeDraft = async (applicationId: number, kind: string) => {
    try {
      const r = await api<{ text: string; warning?: string }>('/drafts', { method: 'POST', body: { applicationId, kind } });
      setDraftText(r.text);
      setMsg(r.warning ?? null);
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const move = async (id: number, to: string) => {
    try {
      await api(`/applications/${id}/transition`, { method: 'POST', body: { to } });
      setMsg(null);
      apps.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };
  const groups = groupByState(apps.data ?? []);
  return (
    <section>
      <Err msg={apps.error ?? transitions.error} />
      {msg && <p className="err">{msg}</p>}
      <p className="note">Submission is a human step: an application must pass READY_FOR_REVIEW before it can be SUBMITTED.</p>
      <div className="board">
        {Object.entries(groups).map(([state, list]) => (
          <div key={state} className="col">
            <h4>{state} ({list.length})</h4>
            {list.map((a) => (
              <div key={a.id} className="card">
                <b>{a.opportunity.title}</b>
                <div>{a.opportunity.companyName}</div>
                <textarea
                  placeholder="Notes"
                  defaultValue={a.notes ?? ''}
                  onBlur={(e) => {
                    if (e.target.value !== (a.notes ?? '')) {
                      api(`/applications/${a.id}`, { method: 'PATCH', body: { notes: e.target.value } }).then(apps.reload).catch((err: Error) => setMsg(err.message));
                    }
                  }}
                />
                <select
                  value={a.resumeVersionId ?? ''}
                  onChange={(e) => {
                    api(`/applications/${a.id}`, { method: 'PATCH', body: { resumeVersionId: e.target.value ? Number(e.target.value) : null } })
                      .then(apps.reload)
                      .catch((err: Error) => setMsg(err.message));
                  }}
                >
                  <option value="">No resume</option>
                  {resumes.data?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
                <div className="moves">
                  <button onClick={() => void makeDraft(a.id, 'cover_letter')}>Draft letter</button>
                  <button onClick={() => void makeDraft(a.id, 'interview_prep')}>Interview prep</button>
                </div>
                <div className="moves">
                  {(transitions.data?.[a.state] ?? []).map((to) => (
                    <button key={to} onClick={() => void move(a.id, to)}>{to}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      {draftText !== null && (
        <div>
          <h3>Draft (copy and edit; not saved)</h3>
          <textarea rows={10} className="wide" value={draftText} onChange={(e) => setDraftText(e.target.value)} />
          <button onClick={() => setDraftText(null)}>Close</button>
        </div>
      )}
      {apps.data?.length === 0 && <p>No applications yet. Track one from Opportunities.</p>}
    </section>
  );
}

function Profiles() {
  const { data, error, reload } = useLoad<SearchProfile[]>('/search-profiles');
  const [name, setName] = useState('');
  const [include, setInclude] = useState('');
  const [exclude, setExclude] = useState('');
  const [regions, setRegions] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);

  return (
    <section>
      <Err msg={error ?? msg} />
      <ul>
        {data?.map((p) => (
          <li key={p.id}>
            {p.name} {p.isActive ? <b>(active)</b> : (
              <button onClick={() => void api(`/search-profiles/${p.id}/activate`, { method: 'POST' }).then(reload).catch((e: Error) => setMsg(e.message))}>Activate</button>
            )}
          </li>
        ))}
      </ul>
      <h3>New search profile</h3>
      <form
        className="col"
        onSubmit={(e) => {
          e.preventDefault();
          api('/search-profiles', {
            method: 'POST',
            body: { name, includeTerms: list(include).map((term) => ({ term })), excludeTerms: list(exclude), regions: list(regions) },
          })
            .then(() => { setName(''); setInclude(''); setExclude(''); setRegions(''); setMsg(null); reload(); })
            .catch((err: Error) => setMsg(err.message));
        }}
      >
        <input placeholder="Name" required value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Include terms (comma separated)" value={include} onChange={(e) => setInclude(e.target.value)} />
        <input placeholder="Exclude terms" value={exclude} onChange={(e) => setExclude(e.target.value)} />
        <input placeholder="Regions" value={regions} onChange={(e) => setRegions(e.target.value)} />
        <button>Create</button>
      </form>
    </section>
  );
}

const LEVELS = ['student', 'graduate', 'junior', 'mid', 'senior'] as const;
const PROF = ['aware', 'working', 'proficient', 'expert'] as const;

function Me() {
  const { data, error, reload } = useLoad<{
    profile: { displayName: string; experienceLevel: string; locationBase: string | null; headline: string | null } | null;
    skills: { name: string; proficiency: string }[];
  }>('/profile');
  const [name, setName] = useState('');
  const [level, setLevel] = useState<string>('graduate');
  const [loc, setLoc] = useState('');
  const [skills, setSkills] = useState<{ name: string; proficiency: string }[]>([]);
  const [skillName, setSkillName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (data?.profile) {
      setName(data.profile.displayName);
      setLevel(data.profile.experienceLevel);
      setLoc(data.profile.locationBase ?? '');
    }
    if (data) setSkills(data.skills);
  }, [data]);

  const save = async () => {
    try {
      await api('/profile', { method: 'PUT', body: { displayName: name, experienceLevel: level, locationBase: loc || null } });
      await api('/profile/skills', { method: 'PUT', body: skills });
      setMsg('Saved — matches rescored');
      reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <section>
      <Err msg={error} />
      {msg && <p className="note">{msg}</p>}
      <div className="row">
        <input placeholder="Display name" value={name} onChange={(e) => setName(e.target.value)} />
        <input placeholder="Base location" value={loc} onChange={(e) => setLoc(e.target.value)} />
        <select value={level} onChange={(e) => setLevel(e.target.value)}>
          {LEVELS.map((l) => <option key={l}>{l}</option>)}
        </select>
      </div>
      <h3>Skills</h3>
      <ul>
        {skills.map((k, i) => (
          <li key={k.name}>
            {k.name}{' '}
            <select value={k.proficiency} onChange={(e) => setSkills(skills.map((x, j) => (j === i ? { ...x, proficiency: e.target.value } : x)))}>
              {PROF.map((p) => <option key={p}>{p}</option>)}
            </select>{' '}
            <button onClick={() => setSkills(skills.filter((_, j) => j !== i))}>Remove</button>
          </li>
        ))}
      </ul>
      <div className="row">
        <input placeholder="Add skill" value={skillName} onChange={(e) => setSkillName(e.target.value)} />
        <button onClick={() => {
          const n = skillName.trim().toLowerCase();
          if (n && !skills.some((k) => k.name === n)) setSkills([...skills, { name: n, proficiency: 'working' }]);
          setSkillName('');
        }}>Add</button>
      </div>
      <button disabled={!name.trim()} onClick={() => void save()}>Save</button>
    </section>
  );
}

export function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  return (
    <main>
      <header>
        <h1>CareerOps</h1>
        <nav>{TABS.map((t) => (
          <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>
        ))}</nav>
      </header>
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'opportunities' && <Opportunities />}
      {tab === 'pipeline' && <Pipeline />}
      {tab === 'profiles' && <Profiles />}
      {tab === 'outreach' && <Outreach />}
      {tab === 'me' && (
        <>
          <Me />
          <Resumes />
        </>
      )}
    </main>
  );
}
