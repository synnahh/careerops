import { Download, Plus, Upload, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Field, Loading, Modal, Segmented, useAction } from '../components/ui';
import { API_URL, send, useLoad } from '../lib/api';
import { capital, plural, shortDate, skillName } from '../lib/format';
import { LEVELS, type Dashboard, type Level, type Me as MeData, type Proficiency, type Resume, type Skill } from '../lib/types';

const PROFICIENCY: { value: Proficiency; label: string }[] = [
  { value: 'aware', label: 'Aware' },
  { value: 'working', label: 'Working' },
  { value: 'proficient', label: 'Proficient' },
  { value: 'expert', label: 'Expert' },
];

function Details({ me }: { me: MeData }) {
  const { run, busy } = useAction();
  const p = me.profile;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '').trim() || null;
    void run(
      () => send('PUT', '/profile', {
        displayName: text('displayName'),
        headline: text('headline'),
        locationBase: text('locationBase'),
        workAuthorization: text('workAuthorization'),
        experienceLevel: f.get('experienceLevel') as Level,
        willingToRelocate: f.get('willingToRelocate') === 'on',
      }),
      'Details saved',
    );
  };
  return (
    <form className="panel form" onSubmit={submit}>
      <h2>Your details</h2>
      <Field label="Name" hint="Signs your drafts"><input name="displayName" maxLength={200} required defaultValue={p?.displayName ?? ''} /></Field>
      <Field label="Headline"><input name="headline" maxLength={200} defaultValue={p?.headline ?? ''} placeholder="Graduate full stack developer" /></Field>
      <div className="two">
        <Field label="Based in"><input name="locationBase" maxLength={200} defaultValue={p?.locationBase ?? ''} /></Field>
        <Field label="Level"><select name="experienceLevel" defaultValue={p?.experienceLevel ?? 'graduate'}>{LEVELS.map((l) => <option key={l} value={l}>{capital(l)}</option>)}</select></Field>
      </div>
      <Field label="Work rights"><input name="workAuthorization" maxLength={200} defaultValue={p?.workAuthorization ?? ''} placeholder="Australian citizen" /></Field>
      <label className="check"><input type="checkbox" name="willingToRelocate" defaultChecked={p?.willingToRelocate} />Open to relocating</label>
      <footer><button className="primary" disabled={busy}>Save details</button></footer>
    </form>
  );
}

function Skills({ me }: { me: MeData }) {
  const { data: dash } = useLoad<Dashboard>('/dashboard');
  const { run, busy } = useAction();
  const [name, setName] = useState('');
  // Send back every field we were given, so saving one skill never drops another's evidence.
  const save = (skills: Skill[], done: string) =>
    run(() => send('PUT', '/profile/skills', skills.map((k) => ({ ...k, yearsExperience: k.yearsExperience ? Number(k.yearsExperience) : null }))), done);
  const add = async (n: string) => {
    const clean = n.trim().toLowerCase();
    if (!clean) return;
    if (me.skills.some((k) => k.name === clean) || (await save([...me.skills, { name: clean, proficiency: 'working' }], `${clean} added`))) setName('');
  };
  const wanted = dash?.skillDemand.filter((k) => !k.have) ?? [];
  if (!me.profile) return <section className="panel"><h2>Skills</h2><p className="sub">Save your details first, then add skills here.</p></section>;
  return (
    <section className="panel">
      <h2>Skills</h2>
      <p className="sub">Changes save right away and update every match.</p>
      <form className="inline" onSubmit={(e) => { e.preventDefault(); void add(name); }}>
        <input aria-label="Add a skill" placeholder="Add a skill" value={name} onChange={(e) => setName(e.target.value)} />
        <button disabled={busy || !name.trim()}><Plus size={16} aria-hidden="true" />Add</button>
      </form>
      <ul className="skill-list">
        {me.skills.map((k) => (
          <li key={k.name}>
            <b>{skillName(k.name)}</b>
            <Segmented label={`${k.name} level`} value={k.proficiency} options={PROFICIENCY} onChange={(proficiency) => void save(me.skills.map((x) => (x.name === k.name ? { ...x, proficiency } : x)), `${k.name} updated`)} />
            <button className="icon" aria-label={`Remove ${k.name}`} disabled={busy} onClick={() => void save(me.skills.filter((x) => x.name !== k.name), `${k.name} removed`)}><X size={16} /></button>
          </li>
        ))}
      </ul>
      {wanted.length > 0 && (
        <>
          <h3>In demand, not on your profile</h3>
          <p className="sub">Add one only if you can back it up in an interview.</p>
          <p className="chips">{wanted.map((k) => <button key={k.name} className="chip gap" disabled={busy} onClick={() => void add(k.name)}><Plus size={13} aria-hidden="true" />{skillName(k.name)}<span>{plural(k.postings, 'posting')}</span></button>)}</p>
        </>
      )}
    </section>
  );
}

function Resumes() {
  const { data } = useLoad<Resume[]>('/resumes');
  const [open, setOpen] = useState<Resume | 'new' | null>(null);
  const { run, busy } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    void run(async () => {
      await send('POST', '/resumes', f);
      setOpen(null);
    }, 'Resume version saved');
  };
  return (
    <section className="panel">
      <div className="panel-head"><h2>Resume versions</h2><button onClick={() => setOpen('new')}><Plus size={16} aria-hidden="true" />New version</button></div>
      <p className="sub">Note which version you sent and the dashboard shows which one gets interviews.</p>
      <ul className="plain">
        {data?.map((r) => <li key={r.id}><button className="link" onClick={() => setOpen(r)}>{r.label}</button><small>{shortDate(r.createdAt)}</small></li>)}
      </ul>
      {open === 'new' && (
        <Modal title="New resume version" onClose={() => setOpen(null)}>
          <form className="form" onSubmit={submit}>
            <Field label="Label"><input name="label" maxLength={200} required autoFocus placeholder="Backend focus" /></Field>
            <Field label="Resume text" hint="Versions can't be edited later, so your results stay tied to what you sent."><textarea name="content" maxLength={100000} required rows={12} /></Field>
            <footer><button type="button" onClick={() => setOpen(null)}>Cancel</button><button className="primary" disabled={busy}>Save version</button></footer>
          </form>
        </Modal>
      )}
      {open && open !== 'new' && <Modal title={open.label} onClose={() => setOpen(null)}><p className="prose">{open.content}</p></Modal>}
    </section>
  );
}

function Backup() {
  const { run, busy } = useAction();
  const file = useRef<HTMLInputElement>(null);
  const restore = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = ''; // so picking the same file again still fires
    if (!picked) return;
    await run(async () => {
      let body: unknown;
      try {
        body = JSON.parse(await picked.text());
      } catch {
        throw new Error("That file isn't a CareerOps backup.");
      }
      await send('POST', '/import', body);
    }, 'Backup restored');
  };
  return (
    <section className="panel">
      <h2>Your data</h2>
      <p className="sub">Everything stays on this computer. Download a copy now and then, so a lost or broken folder can't take your history with it.</p>
      <div className="actions inline">
        <a className="btn" href={`${API_URL}/export`} download><Download size={16} aria-hidden="true" />Download a backup</a>
        <button type="button" disabled={busy} onClick={() => file.current?.click()}><Upload size={16} aria-hidden="true" />{busy ? 'Restoring…' : 'Restore a backup'}</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={restore} />
      </div>
      <p className="sub">Restore only works into an empty CareerOps, so it can never overwrite what you have.</p>
    </section>
  );
}

export function Me() {
  const { data, error, reload } = useLoad<MeData>('/profile');
  if (!data) return <Loading error={error} retry={reload} />;
  return (
    <>
      <header className="page-head"><div><h1>Your profile</h1><p>What matches are measured against and drafts are written from.</p></div></header>
      <div className="me"><Details me={data} /><div className="stack"><Skills me={data} /><Resumes /><Backup /></div></div>
    </>
  );
}
