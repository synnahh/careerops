import { ArrowLeft, Check, ExternalLink, FileUp, Plus, RotateCcw, Search, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Empty, Field, Loading, Modal, Score, useAction, useToast } from '../components/ui';
import { send, useLoad } from '../lib/api';
import { ago, capital, closing, mentions, MODE_LABEL, place, plural, safeUrl, salary, skillName, STATE_LABEL } from '../lib/format';
import { go, href } from '../lib/route';
import { LEVELS, WORK_MODES, type Meta, type Opportunity, type Sources } from '../lib/types';

const DIMENSION: Record<string, string> = { keywords: 'Keywords', location: 'Location', salary: 'Pay', experience: 'Level', recency: 'Freshness' };

export function AddOpportunity({ onClose }: { onClose: () => void }) {
  const { run, busy } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim() || null;
    const num = (k: string) => (text(k) ? Number(text(k)) : null);
    void run(async () => {
      const r = await send<{ id: number }>('POST', '/opportunities', {
        title: text('title'),
        companyName: text('companyName'),
        locationRaw: text('locationRaw'),
        workMode: text('workMode'),
        experienceLevel: text('experienceLevel'),
        salaryMin: num('salaryMin'),
        salaryMax: num('salaryMax'),
        salaryCurrency: num('salaryMin') || num('salaryMax') ? 'AUD' : null,
        closingDate: text('closingDate'),
        postingUrl: text('postingUrl'),
        descriptionText: text('descriptionText'),
      });
      onClose();
      go('opportunities', r.id);
    }, 'Opportunity added');
  };
  return (
    <Modal title="Add an opportunity" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="two">
          <Field label="Job title"><input name="title" maxLength={200} required autoFocus /></Field>
          <Field label="Company"><input name="companyName" maxLength={200} required /></Field>
        </div>
        <Field label="Description" hint="Paste the posting. Scoring and skill gaps are read from this text."><textarea name="descriptionText" maxLength={100000} rows={6} /></Field>
        <div className="two">
          <Field label="Location"><input name="locationRaw" maxLength={200} /></Field>
          <Field label="Work mode">
            <select name="workMode">
              <option value="">Not stated</option>
              {WORK_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
            </select>
          </Field>
          <Field label="Pay from (AUD a year)"><input name="salaryMin" type="number" min={0} /></Field>
          <Field label="Pay to (AUD a year)"><input name="salaryMax" type="number" min={0} /></Field>
          <Field label="Level">
            <select name="experienceLevel">
              <option value="">Not stated</option>
              {LEVELS.map((l) => <option key={l} value={l}>{capital(l)}</option>)}
            </select>
          </Field>
          <Field label="Closing date"><input name="closingDate" type="date" /></Field>
        </div>
        <Field label="Link to the posting"><input name="postingUrl" maxLength={2000} type="url" placeholder="https://" /></Field>
        <footer>
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy}>Add opportunity</button>
        </footer>
      </form>
    </Modal>
  );
}

interface Found { created: number; updated: number; unchanged: number; total?: number }

function AdzunaSetup({ demo }: { demo: boolean }) {
  return (
    <section className="form setup">
      <h3>Australian jobs</h3>
      <p>CareerOps can search Adzuna for jobs near you. It needs a free key, which stays in a file on this computer.</p>
      <ol>
        <li><a href="https://developer.adzuna.com/signup" target="_blank" rel="noopener noreferrer">Register with Adzuna</a> to get an app ID and an app key.</li>
        <li>{navigator.userAgent.includes('Electron') ? <>In the menu at the top, choose <b>CareerOps</b>, then <b>Job search key</b>. Fill in both lines and save:</> : <>Add both to <code>apps/api/.env</code> (create the file if it isn't there):</>}<pre>{'ADZUNA_APP_ID=your app ID\nADZUNA_APP_KEY=your app key'}</pre></li>
        <li>{demo ? <>Close this demo and open the CareerOps app. The demo never uses your key.</> : 'Close CareerOps and open it again.'}</li>
      </ol>
    </section>
  );
}

function FindJobs({ onClose }: { onClose: () => void }) {
  const { data, error, reload } = useLoad<Sources>('/discovery/sources');
  if (data) return <FindJobsForm {...data} onClose={onClose} />;
  return error ? <Modal title="Find jobs" onClose={onClose}><Loading error={error} retry={reload} /></Modal> : null;
}

function FindJobsForm({ sources, search: { words, where: near }, onClose }: Sources & { onClose: () => void }) {
  const { run, busy } = useAction();
  const toast = useToast();
  const { data: meta } = useLoad<Meta>('/meta');
  const [what, setWhat] = useState('');
  const [where, setWhere] = useState(capital(near));
  const [query, setQuery] = useState('');
  const report = (r: Found) => {
    const seen = r.created + r.updated + r.unchanged;
    if (!seen) return toast('Nothing found. Try fewer words or a wider area.');
    toast(`${plural(r.created, 'new posting')}, ${r.updated} updated, ${r.unchanged} already here${r.total ? `. These are the newest ${seen} of ${r.total.toLocaleString()}` : ''}`);
    onClose();
  };
  const search = (source: string, body: object) => (e: FormEvent) => {
    e.preventDefault();
    void run(async () => report(await send<Found>('POST', '/discovery/run', { source, ...body })));
  };
  const importFile = (file: File) =>
    run(async () => {
      let items: unknown;
      try {
        items = JSON.parse(await file.text());
      } catch {
        throw new Error("That file isn't valid JSON.");
      }
      if (!Array.isArray(items)) throw new Error('The file needs to contain a list of postings.');
      report(await send<Found>('POST', '/opportunities/import', { source: 'IMPORT', items }));
    });
  return (
    <Modal title="Find jobs" onClose={onClose}>
      {sources.some((s) => s.id === 'adzuna' && s.ready) ? (
        <form className="form" onSubmit={search('adzuna', { query: what.trim() || undefined, where: where.trim() || undefined })}>
          <h3>Australian jobs</h3>
          <div className="two">
            <Field label="What"><input maxLength={200} required={!words.length} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="graduate developer" /></Field>
            <Field label="Where"><input maxLength={200} value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Anywhere in Australia" /></Field>
          </div>
          <p className="sub">
            {words.length ? `Leave What empty to use your active search: ${words.map(skillName).join(', ')}. ` : ''}
            Finds jobs from the last 30 days, within 50 km.
          </p>
          <footer><button className="primary" disabled={busy}>{busy ? 'Searching' : 'Search Adzuna'}</button></footer>
        </form>
      ) : <AdzunaSetup demo={meta?.mode === 'demo'} />}
      <form className="form divided" onSubmit={search('remotive', { query: query.trim() || undefined })}>
        <h3>Remote jobs worldwide</h3>
        <Field label="Keywords" hint="Uses the public Remotive job board. They ask for only a few searches a day.">
          <input maxLength={200} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="typescript" />
        </Field>
        <footer><button disabled={busy}>{busy ? 'Searching' : 'Search Remotive'}</button></footer>
      </form>
      <div className="form divided">
        <h3>From a file</h3>
        <Field label="Import a JSON file" hint='A list of postings. Each needs "title" and "companyName". Add "sourceJobId" to avoid duplicates.'>
          <span className="file">
            <FileUp size={16} aria-hidden="true" />
            <input
              type="file"
              accept="application/json,.json"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void importFile(file);
              }}
            />
          </span>
        </Field>
      </div>
    </Modal>
  );
}

function Detail({ o, skill }: { o: Opportunity; skill?: string }) {
  const { run, busy } = useAction();
  const b = o.match?.breakdown;
  const url = safeUrl(o.postingUrl);
  const close = closing(o.closingDate);
  const pay = salary(o) ?? o.salaryRaw;
  const track = () => run(() => send('POST', '/applications', { opportunityId: o.id }), 'Added to your pipeline');
  const dismiss = () =>
    run(async () => {
      await send('PATCH', `/opportunities/${o.id}`, { status: 'REMOVED' });
      go('opportunities');
    }, `Dismissed ${o.title}. Find it under Show dismissed.`);
  const restore = () => send('PATCH', `/opportunities/${o.id}`, { status: 'ACTIVE' });
  const dismissed = o.status === 'REMOVED';
  return (
    <article className="detail">
      <a className="back" href={href('opportunities', null, skill)}><ArrowLeft size={16} aria-hidden="true" />All opportunities</a>
      <header>
        <div><h2>{o.title}</h2><p>{o.companyName}</p></div>
        <Score value={o.match?.score ?? null} size={72} />
      </header>
      <ul className="facts">
        {place(o) && <li>{place(o)}</li>}
        {pay && <li>{pay}</li>}
        {o.experienceLevel && <li>{capital(o.experienceLevel)} level</li>}
        <li>Posted {ago(o.postedDate ?? o.firstSeenAt)}</li>
        {close && <li className={close.soon ? 'soon' : ''}>{close.text}</li>}
      </ul>
      {dismissed && <p className="sub">You dismissed this posting. Discovery won't bring it back unless you restore it.</p>}
      <div className="actions">
        {dismissed ? (
          <button className="primary" disabled={busy} onClick={() => void run(restore, `Restored ${o.title}`)}><RotateCcw size={16} aria-hidden="true" />Restore</button>
        ) : o.application ? (
          <a className="btn primary" href={href('pipeline', o.application.id)}><Check size={16} aria-hidden="true" />{STATE_LABEL[o.application.state]}: open</a>
        ) : (
          <button className="primary" disabled={busy} onClick={() => void track()}><Plus size={16} aria-hidden="true" />Track this job</button>
        )}
        {url && (
          <a className="btn" href={url} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={16} aria-hidden="true" />{o.source === 'REMOTIVE' ? 'View on Remotive' : 'View posting'}
          </a>
        )}
        {!o.application && !dismissed && <button disabled={busy} onClick={() => void dismiss()}><X size={16} aria-hidden="true" />Dismiss</button>}
      </div>
      {b ? (
        <section>
          <h3>Why it scored {Math.round(o.match!.score)}</h3>
          <ul className="dims">
            {Object.entries(DIMENSION).map(([key, label]) => {
              const d = b.dimensions[key];
              return d && (
                <li key={key} className={d.weight === 0 ? 'off' : ''}>
                  <span>{label}</span>
                  <span className="hbar"><i className="have" style={{ width: `${d.value * 100}%` }} /></span>
                  <span>{d.weight === 0 ? 'Not counted' : d.reason}</span>
                </li>
              );
            })}
          </ul>
          {(b.skills.have.length > 0 || b.skills.gaps.length > 0) && (
            <div className="fit">
              <div>
                <h4>You have</h4>
                <p>{b.skills.have.map((k) => <span key={k} className="chip have">{skillName(k)}</span>)}{!b.skills.have.length && 'None of the listed skills yet'}</p>
              </div>
              <div>
                <h4>To learn or address</h4>
                <p>{b.skills.gaps.map((k) => <span key={k} className="chip gap">{skillName(k)}</span>)}{!b.skills.gaps.length && 'No known gaps'}</p>
              </div>
            </div>
          )}
        </section>
      ) : (
        <p className="sub"><a href={href('searches')}>Choose an active search</a> to score this posting.</p>
      )}
      <section>
        <h3>Description</h3>
        <p className="prose">{o.descriptionText ?? 'No description was saved with this posting.'}</p>
        {o.source === 'ADZUNA' && (
          <p className="sub credit">
            <a href="https://www.adzuna.com.au" target="_blank" rel="noopener noreferrer">Jobs by Adzuna</a>
            Adzuna shares only the start of each ad, so the score is based on that. Open the posting to read the rest.
          </p>
        )}
      </section>
    </article>
  );
}

type Sort = 'match' | 'newest' | 'closing';
const posted = (o: Opportunity) => o.postedDate ?? o.firstSeenAt;
const SORTS: Record<Sort, (a: Opportunity, b: Opportunity) => number> = {
  match: (a, b) => (b.match?.score ?? -1) - (a.match?.score ?? -1),
  newest: (a, b) => posted(b).localeCompare(posted(a)),
  closing: (a, b) => (a.closingDate ?? '9999').localeCompare(b.closingDate ?? '9999'),
};

export function Opportunities({ id, skill }: { id: number | null; skill?: string }) {
  const [showDismissed, setShowDismissed] = useState(false);
  const { data, error, reload } = useLoad<{ opportunities: Opportunity[] }>(showDismissed ? '/opportunities?status=REMOVED&includeExcluded=true' : skill ? '/opportunities?includeExcluded=true' : '/opportunities');
  const [q, setQ] = useState('');
  const [mode, setMode] = useState('');
  const [min, setMin] = useState(0);
  const [sort, setSort] = useState<Sort>('match');
  const [hideTracked, setHideTracked] = useState(false);
  const [dialog, setDialog] = useState<'add' | 'find' | null>(null);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (data?.opportunities ?? [])
      .filter(
        (o) =>
          (!needle || `${o.title} ${o.companyName} ${o.descriptionText ?? ''}`.toLowerCase().includes(needle)) &&
          (!skill || mentions(`${o.title}\n${o.descriptionText ?? ''}`, skill)) &&
          (!mode || o.workMode === mode) &&
          (o.match?.score ?? 0) >= min &&
          !(hideTracked && o.application),
      )
      .sort(SORTS[sort]);
  }, [data, q, skill, mode, min, sort, hideTracked]);

  if (!data) return <Loading error={error} retry={reload} />;
  const all = data.opportunities;
  const selected = id ? all.find((o) => o.id === id) : list[0];
  const clear = () => {
    setQ('');
    setMode('');
    setMin(0);
    setHideTracked(false);
    setShowDismissed(false);
    if (skill) go('opportunities');
  };
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Opportunities</h1>
          <p>{list.length === all.length ? plural(all.length, showDismissed ? 'dismissed posting' : 'posting') : `${list.length} of ${plural(all.length, showDismissed ? 'dismissed posting' : 'posting')}`}</p>
        </div>
        <div className="actions">
          <button onClick={() => setDialog('find')}><Search size={16} aria-hidden="true" />Find jobs</button>
          <button className="primary" onClick={() => setDialog('add')}><Plus size={16} aria-hidden="true" />Add</button>
        </div>
      </header>
      {all.length === 0 && !showDismissed ? (
        <section className="panel">
          <Empty title="No postings yet">
            <p>Search a job source, import a file, or add one you found yourself.</p>
            <button className="primary" onClick={() => setDialog('find')}>Find jobs</button>
          </Empty>
        </section>
      ) : (
        <div className={id ? 'split has-detail' : 'split'}>
          <div className="list-pane">
            <div className="filters">
              <input type="search" aria-label="Filter postings" placeholder="Filter by title, company or skill" value={q} onChange={(e) => setQ(e.target.value)} />
              <select aria-label="Work mode" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="">Any work mode</option>
                {WORK_MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
              </select>
              <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="match">Best match</option>
                <option value="newest">Newest</option>
                <option value="closing">Closing soon</option>
              </select>
              <label className="range"><span>Score {min}+</span><input type="range" min={0} max={95} step={5} value={min} onChange={(e) => setMin(Number(e.target.value))} /></label>
              <label className="check"><input type="checkbox" checked={hideTracked} onChange={(e) => setHideTracked(e.target.checked)} />Hide tracked</label>
              <label className="check"><input type="checkbox" checked={showDismissed} onChange={(e) => setShowDismissed(e.target.checked)} />Show dismissed</label>
            </div>
            {skill && <p className="active-filter"><a className="chip have" href={href('opportunities')} aria-label={`Stop filtering by ${skillName(skill)}`}>Mentions {skillName(skill)}<X size={14} aria-hidden="true" /></a></p>}
            <ul className="rows">
              {list.map((o) => {
                const c = closing(o.closingDate);
                return (
                  <li key={o.id}>
                    <a href={href('opportunities', o.id, skill)} aria-current={selected?.id === o.id || undefined}>
                      <Score value={o.match?.score ?? null} size={42} />
                      <span><b>{o.title}</b><small>{o.companyName}{place(o) && ` · ${place(o)}`}</small></span>
                      {o.application ? <em>{STATE_LABEL[o.application.state]}</em> : c?.soon && <em className="soon">{c.text}</em>}
                    </a>
                  </li>
                );
              })}
            </ul>
            {list.length === 0 && (showDismissed && all.length === 0
              ? <Empty title="Nothing dismissed"><button onClick={() => setShowDismissed(false)}>Back to postings</button></Empty>
              : <Empty title="Nothing matches these filters"><button onClick={clear}>Clear filters</button></Empty>)}
          </div>
          <div className="panel detail-pane">
            {selected ? <Detail key={selected.id} o={selected} skill={skill} /> : (
              <Empty title={id ? 'That posting is no longer in your list' : 'Pick a posting to see why it scored'}>
                {id && <a href={href('opportunities')}>All opportunities</a>}
              </Empty>
            )}
          </div>
        </div>
      )}
      {dialog === 'add' && <AddOpportunity onClose={() => setDialog(null)} />}
      {dialog === 'find' && <FindJobs onClose={() => setDialog(null)} />}
    </>
  );
}
