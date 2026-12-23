import { useState } from 'react';
import { ArrowRight, Bell, CalendarClock, FileCheck2, Handshake, Hourglass, MessagesSquare, Send, Target } from 'lucide-react';
import { PipelineFlow, SkillDemand, WaitingBars, WeeklyBars } from '../components/charts';
import { Empty, Loading, Score } from '../components/ui';
import { useLoad } from '../lib/api';
import { ago, dayName, midSentence, pct, place, plural, STATE_LABEL, when } from '../lib/format';
import { href } from '../lib/route';
import type { Attention, Dashboard as Data, Upcoming } from '../lib/types';

const ICON: Record<Attention['kind'], typeof Send> = {
  offer: Handshake,
  review: FileCheck2,
  interview: MessagesSquare,
  event: Bell,
  closing: CalendarClock,
  outreach: Send,
  follow_up: Hourglass,
  match: Target,
};

const LEAD_ACTION: Record<Attention['kind'], string> = {
  offer: 'Open the offer',
  review: 'Review it now',
  interview: 'Open the application',
  event: 'Open the application',
  closing: 'Work on it',
  outreach: 'Open the message',
  follow_up: 'Open the application',
  match: 'See the posting',
};
const SHOWN = 4;

// The most urgent thing gets its own block, so there is always one obvious place to start.
function NeedsYou({ items }: { items: Attention[] }) {
  const [showAll, setShowAll] = useState(false);
  const [first, ...rest] = items;
  if (!first) {
    return (
      <section className="panel attention">
        <h2>Needs you</h2>
        <Empty title="You're up to date"><p>Offers, interviews, closing dates and follow-ups show here when they need you.</p></Empty>
      </section>
    );
  }
  const Lead = ICON[first.kind];
  return (
    <section className="panel attention">
      <h2>Needs you</h2>
      <a className="lead" href={href(first.view, first.id)}>
        <Lead size={22} aria-hidden="true" />
        <span>
          <b>{first.title}</b>
          <small>{first.detail}</small>
          {first.at && <small className="at">{when(first.at)}</small>}
        </span>
        <span className="cta">{LEAD_ACTION[first.kind]}<ArrowRight size={16} aria-hidden="true" /></span>
      </a>
      <ul>
        {(showAll ? rest : rest.slice(0, SHOWN)).map((a) => {
          const Icon = ICON[a.kind];
          return (
            <li key={`${a.kind}-${a.id}`}>
              <a href={href(a.view, a.id)}>
                <Icon size={18} aria-hidden="true" />
                <span>
                  <b>{a.title}</b>
                  <small>{a.detail}</small>
                  {a.at ? <small className="at">{when(a.at)}</small> : a.kind === 'interview' && <small className="at">Add the date to see it here</small>}
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </a>
            </li>
          );
        })}
      </ul>
      {rest.length > SHOWN && <button className="more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show ${rest.length - SHOWN} more`}</button>}
    </section>
  );
}

const UPCOMING_SHOWN = 5;
function ComingUp({ items, today }: { items: Upcoming[]; today: string }) {
  const [showAll, setShowAll] = useState(false);
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.parse(today) + i * 86_400_000).toISOString().slice(0, 10));
  const list = showAll ? items : items.slice(0, UPCOMING_SHOWN);
  return (
    <section className="panel upcoming">
      <h2>Next two weeks</h2>
      <div className="days" aria-hidden="true">
        {days.map((d) => {
          const on = items.filter((u) => u.date === d);
          return (
            <div key={d} className={[d === today && 'today', on.length > 0 && 'busy'].filter(Boolean).join(' ')}>
              <span>{new Date(`${d}T00:00`).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
              <b>{Number(d.slice(8))}</b>
              <i>{on.slice(0, 3).map((u) => <em key={`${u.kind}-${u.id}`} className={u.kind === 'match' ? 'match' : ''} />)}</i>
            </div>
          );
        })}
      </div>
      {items.length === 0 ? (
        <p className="sub quiet-note">Nothing booked and nothing closing. Add a next step to an application and it shows here.</p>
      ) : (
        <ul>
          {list.map((u, i) => (
            <li key={`${u.kind}-${u.id}`}>
              <a href={href(u.view, u.id)}>
                <time dateTime={u.at ?? u.date}>{list[i - 1]?.date === u.date ? <span className="sr">{dayName(u.date, today)}</span> : dayName(u.date, today)}</time>
                <span><b>{u.title}</b><small>{u.detail}</small></span>
                {u.at && <small className="hour">{new Date(u.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small>}
              </a>
            </li>
          ))}
        </ul>
      )}
      {items.length > UPCOMING_SHOWN && <button className="more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show ${items.length - UPCOMING_SHOWN} more`}</button>}
    </section>
  );
}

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
        <tr><th>{name}</th><th>Sent</th><th>Interviews</th><th>Rate</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key}>
            <td>{r.label}</td>
            <td>{r.submitted}</td>
            <td>{r.interviews}</td>
            <td><span className="rate"><span className="hbar" aria-hidden="true"><i className="have" style={{ width: `${r.submitted ? (r.interviews / r.submitted) * 100 : 0}%` }} /></span>{pct(r.submitted ? (r.interviews / r.submitted) * 100 : null)}</span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Dashboard() {
  const { data, error, reload } = useLoad<Data>('/dashboard');
  if (!data) return <Loading error={error} retry={reload} />;
  const { summary: sum, attention } = data;
  const started = sum.totals.applications > 0;
  const resumes = sum.byResumeVersion.map((r) => ({ ...r, key: r.resumeVersionId }));
  const profiles = sum.bySearchProfile.filter((r) => r.submitted > 0).map((r) => ({ ...r, key: r.searchProfileId, label: r.name }));
  const headline = attention.length
    ? `${plural(attention.length, 'thing')} ${attention.length === 1 ? 'needs' : 'need'} you`
    : started ? 'Nothing needs you today' : 'Welcome to CareerOps';
  const next = data.upcoming.find((u) => u.at && Date.parse(u.at) > Date.now());

  return (
    <>
      <header className="page-head">
        <div>
          <h1>{headline}</h1>
          <p>{started ? `${plural(data.openApplications, 'open application')}.${next ? ` Next up: ${next.title}, ${midSentence(when(next.at!))}.` : ''}` : 'Track every application from first look to offer.'}</p>
        </div>
      </header>
      {(!started || !data.activeProfile) && <Start data={data} />}

      <div className="dash">
        {(started || attention.length > 0) && <NeedsYou items={attention} />}
        {started && <ComingUp items={data.upcoming} today={data.today} />}
        {started && (
          <section className="panel flow-panel">
            <h2>Where applications go</h2>
            <PipelineFlow stages={data.flow} />
          </section>
        )}
        {started && (
          <section className="panel waiting">
            <h2>Waiting to hear back</h2>
            <dl className="stats">
              <div><dt>Response rate</dt><dd>{pct(sum.responseRatePct)}</dd></div>
              <div><dt>Interview rate</dt><dd>{pct(sum.interviewRatePct)}</dd></div>
              <div><dt>Typical reply</dt><dd>{data.medianDaysToReply === null ? '–' : plural(data.medianDaysToReply, 'day')}</dd></div>
            </dl>
            {data.waiting.length
              ? <WaitingBars rows={data.waiting} typical={data.medianDaysToReply} followUp={data.followUpDays} />
              : <Empty title="No replies pending"><p>Applications you've submitted wait here until you hear back.</p></Empty>}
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
            <h2>Your last 12 weeks</h2>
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
