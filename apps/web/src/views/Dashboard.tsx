import { useState } from 'react';
import { ArrowRight, CalendarClock, FileCheck2, Handshake, Hourglass, MessagesSquare, Send, Target } from 'lucide-react';
import { PipelineFlow, SkillDemand, WeeklyBars } from '../components/charts';
import { Empty, Loading, Score } from '../components/ui';
import { useLoad } from '../lib/api';
import { ago, pct, place, plural, STATE_LABEL } from '../lib/format';
import { href } from '../lib/route';
import type { Attention, Dashboard as Data } from '../lib/types';

const ICON: Record<Attention['kind'], typeof Send> = {
  offer: Handshake,
  review: FileCheck2,
  interview: MessagesSquare,
  closing: CalendarClock,
  outreach: Send,
  follow_up: Hourglass,
  match: Target,
};

function Start({ data }: { data: Data }) {
  return (
    <section className="panel start">
      <h2>Set up in three steps</h2>
      <ol>
        <li>
          <a href={href('me')}>Add your skills</a>
          <p>They decide which postings show as a fit and which as a gap.</p>
        </li>
        <li className={data.activeProfile ? 'done' : ''}>
          <a href={href('searches')}>Describe what you want</a>
          <p>Keywords, places, pay and how much each one matters.</p>
        </li>
        <li className={data.activeOpportunities ? 'done' : ''}>
          <a href={href('opportunities')}>Bring in some postings</a>
          <p>Search a job source, import a file or add one by hand.</p>
        </li>
      </ol>
    </section>
  );
}

function Compare({ rows, name }: { name: string; rows: { key: number; label: string; submitted: number; interviews: number }[] }) {
  if (!rows.length) return null;
  return (
    <table>
      <thead>
        <tr><th>{name}</th><th>Submitted</th><th>Interviews</th><th>Rate</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td>{r.label}</td>
            <td>{r.submitted}</td>
            <td>{r.interviews}</td>
            <td>{pct(r.submitted ? (r.interviews / r.submitted) * 100 : null)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Dashboard() {
  const { data, error, reload } = useLoad<Data>('/dashboard');
  const [showAll, setShowAll] = useState(false);
  if (!data) return <Loading error={error} retry={reload} />;
  const { summary: sum, attention } = data;
  const started = sum.totals.applications > 0;
  const resumes = sum.byResumeVersion.map((r) => ({ ...r, key: r.resumeVersionId }));
  const profiles = sum.bySearchProfile.filter((r) => r.submitted > 0).map((r) => ({ ...r, key: r.searchProfileId, label: r.name }));
  const headline = attention.length
    ? `${plural(attention.length, 'thing')} ${attention.length === 1 ? 'needs' : 'need'} you`
    : started ? 'Nothing needs you today' : 'Welcome to CareerOps';
  const reply = data.medianDaysToReply === null ? '' : ` Replies usually take ${plural(data.medianDaysToReply, 'day')}.`;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{headline}</h1>
          <p>{started ? `${plural(data.openApplications, 'open application')}.${reply}` : 'Track every application from first look to offer.'}</p>
        </div>
      </header>
      {(!started || !data.activeProfile) && <Start data={data} />}

      <div className="dash">
        {started && (
          <section className="panel flow-panel">
            <div className="panel-head">
              <h2>Where applications go</h2>
              <dl className="stats">
                <div><dt>Submitted</dt><dd>{sum.totals.submitted}</dd></div>
                <div><dt>Response rate</dt><dd>{pct(sum.responseRatePct)}</dd></div>
                <div><dt>Interview rate</dt><dd>{pct(sum.interviewRatePct)}</dd></div>
              </dl>
            </div>
            <PipelineFlow stages={data.flow} />
          </section>
        )}
        {attention.length > 0 && (
          <section className="panel attention">
            <h2>Needs you</h2>
            <ul>
              {(showAll ? attention : attention.slice(0, 5)).map((a) => {
                const Icon = ICON[a.kind];
                return (
                  <li key={`${a.kind}-${a.id}`}>
                    <a href={href(a.view, a.id)}>
                      <Icon size={18} aria-hidden="true" />
                      <span><b>{a.title}</b><small>{a.detail}</small></span>
                      <ArrowRight size={16} aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
            {attention.length > 5 && <button className="more" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${attention.length}`}</button>}
          </section>
        )}
        {data.activeProfile && data.activeOpportunities > 0 && (
          <section className="panel matches">
            <div className="panel-head">
              <h2>Best matches not tracked yet</h2>
              <a href={href('opportunities')}>See all</a>
            </div>
            {data.topMatches.length ? (
              <ul>
                {data.topMatches.map((m) => (
                  <li key={m.id}>
                    <a href={href('opportunities', m.id)}>
                      <Score value={m.score} size={40} />
                      <span><b>{m.title}</b><small>{m.companyName}{place(m) && ` · ${place(m)}`}</small></span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty title="You're tracking everything"><p>Bring in more postings to see new matches here.</p></Empty>
            )}
          </section>
        )}
        {started && (
          <section className="panel weekly">
            <h2>Applications sent each week</h2>
            <WeeklyBars weeks={data.weekly} />
          </section>
        )}
        {data.skillDemand.length > 0 && (
          <section className="panel skills">
            <h2>Skills employers ask for</h2>
            <p className="sub">Across {plural(data.activeOpportunities, 'posting')} you have collected</p>
            <SkillDemand skills={data.skillDemand} />
          </section>
        )}
        {(resumes.length > 0 || profiles.length > 0) && (
          <section className="panel compare">
            <h2>What gets interviews</h2>
            <Compare name="Resume" rows={resumes} />
            <Compare name="Search" rows={profiles} />
            {sum.totals.submitted < 20 && <p className="sub">With {plural(sum.totals.submitted, 'application')} sent, treat differences as a hint, not proof.</p>}
          </section>
        )}
        {data.activity.length > 0 && (
          <section className="panel activity">
            <h2>Recent activity</h2>
            <ul>
              {data.activity.slice(0, 6).map((a) => (
                <li key={a.id}>
                  <a href={href('pipeline', a.applicationId)}>
                    <span><b>{STATE_LABEL[a.toState]}</b><small>{a.title}, {a.companyName}</small></span>
                    <time dateTime={a.at}>{ago(a.at)}</time>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
