import { Copy, ExternalLink, FileText } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Empty, Field, Loading, Modal, Score, useAction, useToast } from '../components/ui';
import { request, send, useLoad } from '../lib/api';
import { ago, CLOSED_STATES, closing, isClosed, mainStep, place, plural, safeUrl, salary, shortDate, STATE_LABEL, STEP_LABEL, toLocalInput, when } from '../lib/format';
import { go, href } from '../lib/route';
import type { Application, HistoryItem, Meta, Resume, State } from '../lib/types';

type Transitions = Record<State, State[]>;
const move = (id: number, to: State) => send('POST', `/applications/${id}/transition`, { to });
const PHASES: { label: string; states: State[] }[] = [
  { label: 'Deciding', states: ['DISCOVERED', 'REVIEWING', 'SHORTLISTED'] },
  { label: 'Preparing', states: ['PREPARING', 'READY_FOR_REVIEW'] },
  { label: 'Waiting', states: ['SUBMITTED'] },
  { label: 'Talking', states: ['INTERVIEWING', 'OFFER'] },
];
const DRAFTS = [['cover_letter', 'Cover letter'], ['interview_prep', 'Interview prep']] as const;

function Drafting({ app }: { app: Application }) {
  const { data: meta } = useLoad<Meta>('/meta');
  const { run, busy } = useAction();
  const toast = useToast();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const write = (kind: string) =>
    run(async () => {
      const r = await request<{ text: string; warning?: string }>('/drafts', { method: 'POST', body: { kind, applicationId: app.id } });
      setText(r.text);
      setNote(r.warning ? `${r.warning}. This is the template instead.` : '');
    });
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast('Draft copied'),
      () => toast("Couldn't copy. Select the text and copy it instead.", true),
    );
  return (
    <section>
      <h3>Drafting</h3>
      <p className="sub">
        {meta?.draftingModel ? `Written by ${meta.draftingModel} on this computer.` : 'Starts from a template built on your profile and this posting.'} Drafts aren't saved, so copy what you want to keep.
      </p>
      <div className="actions">
        {DRAFTS.map(([kind, label]) => (
          <button key={kind} disabled={busy} onClick={() => void write(kind)}><FileText size={15} aria-hidden="true" />{label}</button>
        ))}
      </div>
      {busy && <p className="sub" role="status">Writing</p>}
      {note && <p className="sub">{note}</p>}
      {text && (
        <>
          <textarea aria-label="Draft" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
          <button onClick={() => void copy()}><Copy size={15} aria-hidden="true" />Copy draft</button>
        </>
      )}
    </section>
  );
}

function ApplicationDrawer({ app, transitions }: { app: Application; transitions: Transitions }) {
  const { data: full } = useLoad<{ history: HistoryItem[] }>(`/applications/${app.id}`);
  const { data: resumes } = useLoad<Resume[]>('/resumes');
  const { run, busy } = useAction();
  const [notes, setNotes] = useState(app.notes ?? '');
  const [confirm, setConfirm] = useState<State | null>(null);
  // Leaving one box and closing the drawer can save twice in a moment. In order, so the newest always wins.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const saveInOrder = (last: { current: string | null }, value: string, body: object, done: string) => {
    if (value === last.current) return Promise.resolve(true);
    last.current = value;
    const result = saving.current.then(async () => {
      const ok = await run(() => send('PATCH', `/applications/${app.id}`, body), done);
      if (!ok) last.current = null; // not saved, so try again next time
      return ok;
    });
    saving.current = result;
    return result;
  };
  const savedNotes = useRef<string | null>(app.notes ?? '');
  const saveNotes = () => saveInOrder(savedNotes, notes, { notes }, 'Notes saved');
  const [step, setStep] = useState(app.nextStep ?? '');
  const [stepAt, setStepAt] = useState(toLocalInput(app.nextStepAt));
  const savedPlan = useRef<string | null>(`${app.nextStep ?? ''}|${toLocalInput(app.nextStepAt)}`);
  const savePlan = (what = step, at = stepAt) =>
    saveInOrder(
      savedPlan,
      `${what.trim()}|${at}`,
      { nextStep: what.trim() || null, nextStepAt: at ? new Date(at).toISOString() : null },
      at ? 'Date saved. It shows on your dashboard' : 'Saved',
    );
  const close = async () => {
    await saving.current; // a save already under way may fail, and then needs another try
    const ok = await Promise.all([saveNotes(), savePlan()]);
    // The user may have moved on while a slow save finished. Don't pull them back.
    if (ok.every(Boolean) && window.location.hash === href('pipeline', app.id)) go('pipeline');
  };
  const allowed = transitions[app.state];
  const main = mainStep(app.state, allowed);
  const others = allowed.filter((s) => s !== main);
  const o = app.opportunity;
  const url = safeUrl(o.postingUrl);
  const c = isClosed(app.state) ? null : closing(o.closingDate);
  const pick = (to: State) => (isClosed(to) ? setConfirm(to) : void run(() => move(app.id, to), `Moved to ${STATE_LABEL[to].toLowerCase()}`));
  const finish = (to: State) => run(() => move(app.id, to), `Marked as ${STATE_LABEL[to].toLowerCase()}`).then(() => setConfirm(null));

  return (
    <Modal kind="drawer" title={o.title} head={<p>{o.companyName}</p>} onClose={() => void close()}>
      <ul className="facts">
        <li className="state">{STATE_LABEL[app.state]}</li>
        {place(o) && <li>{place(o)}</li>}
        {salary(o) && <li>{salary(o)}</li>}
        {c && <li className={c.soon ? 'soon' : ''}>{c.text}</li>}
      </ul>
      {confirm ? (
        <div className="confirm" role="group" aria-label="Confirm closing">
          <p>
            {confirm === 'ACCEPTED' ? 'Accept this offer?' : `Close this application as ${STATE_LABEL[confirm].toLowerCase()}?`} You can't undo this here, but you can track the job again.
          </p>
          <div className="actions">
            <button className="primary" autoFocus disabled={busy} onClick={() => void finish(confirm)}>
              {confirm === 'ACCEPTED' ? 'Accept offer' : `Mark ${STATE_LABEL[confirm].toLowerCase()}`}
            </button>
            <button onClick={() => setConfirm(null)}>Keep it open</button>
          </div>
        </div>
      ) : allowed.length > 0 && (
        <div className="actions">
          {main && <button className="primary" disabled={busy} onClick={() => pick(main)}>{STEP_LABEL[main]}</button>}
          {others.map((s) => (
            <button key={s} disabled={busy} onClick={() => pick(s)}>{s === 'PREPARING' ? 'Back to preparing' : STEP_LABEL[s]}</button>
          ))}
        </div>
      )}
      <div className="actions quiet">
        <a href={href('opportunities', o.id)}>Match details</a>
        {url && <a href={url} target="_blank" rel="noopener noreferrer">Posting <ExternalLink size={13} aria-hidden="true" /></a>}
      </div>
      <section className="form">
        {!isClosed(app.state) && (
          <div className="two">
            <Field label="Next step"><input maxLength={200} value={step} placeholder={app.state === 'INTERVIEWING' ? 'Technical interview' : 'Call the recruiter'} onChange={(e) => setStep(e.target.value)} onBlur={() => void savePlan()} /></Field>
            <Field label="When"><input type="datetime-local" value={stepAt} onChange={(e) => setStepAt(e.target.value)} onBlur={() => void savePlan()} /></Field>
          </div>
        )}
        {!isClosed(app.state) && (step || stepAt) && <button type="button" className="link" onClick={() => { setStep(''); setStepAt(''); void savePlan('', ''); }}>Clear next step</button>}
        <Field label="Notes" hint="Saved when you leave the box">
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => void saveNotes()} />
        </Field>
        <Field label="Resume used">
          <select
            value={app.resumeVersionId ?? ''}
            onChange={(e) => {
              const resumeVersionId = e.target.value ? Number(e.target.value) : null;
              void run(() => send('PATCH', `/applications/${app.id}`, { resumeVersionId }), 'Resume updated');
            }}
          >
            <option value="">Not set</option>
            {resumes?.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </Field>
      </section>
      {!isClosed(app.state) && <Drafting app={app} />}
      <section>
        <h3>History</h3>
        <ol className="timeline">
          {full && [...full.history].reverse().map((h) => (
            <li key={h.id}><b>{STATE_LABEL[h.toState]}</b><time dateTime={h.changedAt}>{shortDate(h.changedAt)}</time></li>
          ))}
        </ol>
      </section>
    </Modal>
  );
}

function CardNote({ app }: { app: Application }) {
  if (isClosed(app.state)) return <small>{STATE_LABEL[app.state]} {ago(app.lastChangeAt)}</small>;
  if (app.nextStepAt && Date.parse(app.nextStepAt) > Date.now()) return <small className="next"><b>{app.nextStep ?? 'Next step'}</b> {when(app.nextStepAt)}</small>;
  const c = ['SUBMITTED', 'INTERVIEWING', 'OFFER'].includes(app.state) ? null : closing(app.opportunity.closingDate);
  return <small>{c?.soon ? <em className="soon">{c.text}</em> : `Here since ${shortDate(app.lastChangeAt)}`}</small>;
}

function Card({ app, onDrag }: { app: Application; onDrag: (a: Application | null) => void }) {
  const needs = app.state === 'OFFER' || app.state === 'READY_FOR_REVIEW';
  return (
    <a
      className={needs ? 'card needs' : 'card'}
      href={href('pipeline', app.id)}
      draggable={!isClosed(app.state)}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(app.id));
        onDrag(app);
      }}
      onDragEnd={() => onDrag(null)}
    >
      <span className="card-main"><b>{app.opportunity.title}</b><span>{app.opportunity.companyName}</span><CardNote app={app} /></span>
      {app.score !== null && !isClosed(app.state) && <Score value={app.score} size={34} />}
    </a>
  );
}

export function Pipeline({ id }: { id: number | null }) {
  const { data: apps, error, reload } = useLoad<Application[]>('/applications');
  const { data: transitions } = useLoad<Transitions>('/applications/transitions');
  const { run } = useAction();
  const toast = useToast();
  const [dragging, setDragging] = useState<Application | null>(null);
  const held = useRef<Application | null>(null); // the first dragover can arrive before a re-render
  const [over, setOver] = useState<State | null>(null);
  const [allClosed, setAllClosed] = useState(false);
  const missing = Boolean(apps && id && !apps.some((a) => a.id === id));
  useEffect(() => {
    if (!missing) return;
    toast('That application no longer exists', true);
    go('pipeline');
  }, [missing, toast]);

  if (!apps || !transitions) return <Loading error={error} retry={reload} />;
  const open = apps.find((a) => a.id === id);
  const legal = dragging ? transitions[dragging.state] : [];
  const drag = (app: Application | null) => {
    held.current = app;
    if (app) setTimeout(() => setDragging(held.current)); // Chrome cancels a drag if the page changes during dragstart
    else {
      setDragging(null);
      setOver(null);
    }
  };
  const canTake = (to: State) => held.current !== null && transitions[held.current.state].includes(to);
  const zone = (to: State) => ({
    onDragEnter: (e: DragEvent) => canTake(to) && e.preventDefault(),
    onDragOver: (e: DragEvent) => {
      if (!canTake(to)) return;
      e.preventDefault();
      setOver(to);
    },
    onDragLeave: () => setOver(null),
    onDrop: (e: DragEvent) => {
      const app = held.current;
      if (!app || !canTake(to)) return;
      e.preventDefault();
      drag(null);
      void run(() => move(app.id, to), `${app.opportunity.title} moved to ${STATE_LABEL[to].toLowerCase()}`);
    },
  });
  const cls = (to: State) => {
    if (!dragging) return '';
    if (over === to) return 'can-drop over';
    return legal.includes(to) ? 'can-drop' : dragging.state === to ? '' : 'no-drop';
  };
  const closed = apps.filter((a) => isClosed(a.state));
  return (
    <>
      <header className="page-head">
        <div><h1>Pipeline</h1><p>{plural(apps.length - closed.length, 'open application')}. <span className="mouse">Drag a card to move it, or open it for every option.</span><span className="touch">Open one to move it along.</span></p></div>
      </header>
      {apps.length === 0 ? (
        <section className="panel">
          <Empty title="Nothing tracked yet"><p>Track a job and it starts here.</p><a className="btn primary" href={href('opportunities')}>Browse opportunities</a></Empty>
        </section>
      ) : (
        <div className="board" tabIndex={0} role="region" aria-label="Pipeline board">
          {PHASES.map((phase) => (
            <section key={phase.label} className="phase" aria-label={phase.label}>
              <h2>{phase.label}</h2>
              {phase.states.map((s) => {
                const list = apps.filter((a) => a.state === s);
                return (
                  <div key={s} className={`col ${cls(s)}`} role="group" aria-label={STATE_LABEL[s]} {...zone(s)}>
                    <h3>{STATE_LABEL[s]}<span>{list.length}</span></h3>
                    {list.map((a) => <Card key={a.id} app={a} onDrag={drag} />)}
                  </div>
                );
              })}
            </section>
          ))}
          <section className="phase closed" aria-label="Closed">
            <h2>Closed</h2>
            <div className="col">
              <h3>All outcomes<span>{closed.length}</span></h3>
              {(allClosed ? closed : closed.slice(0, 5)).map((a) => <Card key={a.id} app={a} onDrag={drag} />)}
              {closed.length > 5 && <button onClick={() => setAllClosed(!allClosed)}>{allClosed ? 'Show fewer' : `Show all ${closed.length}`}</button>}
            </div>
          </section>
        </div>
      )}
      {dragging && (
        <div className="outcomes">
          {CLOSED_STATES.filter((s) => legal.includes(s)).map((s) => (
            <div key={s} className={`outcome ${cls(s)}`} {...zone(s)}>{STATE_LABEL[s]}</div>
          ))}
        </div>
      )}
      {open && <ApplicationDrawer key={open.id} app={open} transitions={transitions} />}
    </>
  );
}
