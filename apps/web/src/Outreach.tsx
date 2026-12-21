import { useState } from 'react';
import { api, type Application, type Contact, type Message } from './api';
import { Err, useLoad } from './ui';

export function Outreach() {
  const contacts = useLoad<Contact[]>('/contacts');
  const messages = useLoad<Message[]>('/outreach');
  const apps = useLoad<Application[]>('/applications');
  const [c, setC] = useState({ name: '', companyName: '', channel: 'email', handle: '' });
  const [contactId, setContactId] = useState('');
  const [applicationId, setApplicationId] = useState('');
  const [body, setBody] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setMsg(null);
      contacts.reload();
      messages.reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  return (
    <section>
      <p className="note">
        CareerOps never sends messages. Approve a draft, send it yourself, then mark it sent. Limits: 5 a day, one per contact every 14 days.
      </p>
      <Err msg={msg ?? contacts.error ?? messages.error} />
      <h3>Add contact</h3>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api('/contacts', { method: 'POST', body: c });
            setC({ name: '', companyName: '', channel: c.channel, handle: '' });
          });
        }}
      >
        <input required placeholder="Contact name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
        <input required placeholder="Contact company" value={c.companyName} onChange={(e) => setC({ ...c, companyName: e.target.value })} />
        <select value={c.channel} onChange={(e) => setC({ ...c, channel: e.target.value })}>
          <option>email</option>
          <option>linkedin</option>
          <option>other</option>
        </select>
        <input required placeholder="Email or profile" value={c.handle} onChange={(e) => setC({ ...c, handle: e.target.value })} />
        <button>Add contact</button>
      </form>

      <h3>New draft</h3>
      <div className="row">
        <select value={contactId} onChange={(e) => setContactId(e.target.value)}>
          <option value="">Choose contact…</option>
          {contacts.data?.filter((x) => !x.doNotContact).map((x) => (
            <option key={x.id} value={x.id}>{x.name} ({x.companyName})</option>
          ))}
        </select>
        <select value={applicationId} onChange={(e) => setApplicationId(e.target.value)}>
          <option value="">No linked application</option>
          {apps.data?.map((a) => (
            <option key={a.id} value={a.id}>{a.opportunity.title} · {a.opportunity.companyName}</option>
          ))}
        </select>
        <button
          disabled={!contactId || !applicationId}
          onClick={() => void run(async () => {
            const r = await api<{ text: string }>('/drafts', {
              method: 'POST',
              body: { kind: 'outreach', applicationId: Number(applicationId), contactId: Number(contactId) },
            });
            setBody(r.text);
          })}
        >
          Suggest text
        </button>
      </div>
      <textarea rows={6} className="wide" placeholder="Message" value={body} onChange={(e) => setBody(e.target.value)} />
      <button
        disabled={!contactId || !body.trim()}
        onClick={() => void run(async () => {
          await api('/outreach', {
            method: 'POST',
            body: { contactId: Number(contactId), applicationId: applicationId ? Number(applicationId) : null, body },
          });
          setBody('');
        })}
      >
        Save draft
      </button>

      <h3>Queue</h3>
      {messages.data?.map((m) => (
        <div key={m.id} className="card">
          <b>{m.contact.name}</b> · {m.contact.handle} · {m.status}
          <pre>{m.body}</pre>
          <div className="moves">
            {m.status === 'DRAFT' && <button onClick={() => void run(() => api(`/outreach/${m.id}/approve`, { method: 'POST' }))}>Approve</button>}
            {m.status === 'APPROVED' && <button onClick={() => void run(() => api(`/outreach/${m.id}/mark-sent`, { method: 'POST' }))}>I sent it</button>}
            {(m.status === 'DRAFT' || m.status === 'APPROVED') && (
              <button onClick={() => void run(() => api(`/outreach/${m.id}/discard`, { method: 'POST' }))}>Discard</button>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}

export function Resumes() {
  const { data, error, reload } = useLoad<{ id: number; label: string }[]>('/resumes');
  const [label, setLabel] = useState('');
  const [content, setContent] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <section>
      <h3>Resume versions</h3>
      <Err msg={msg ?? error} />
      <ul>{data?.map((r) => <li key={r.id}>{r.label}</li>)}</ul>
      <div className="row">
        <input placeholder="Version label" value={label} onChange={(e) => setLabel(e.target.value)} />
      </div>
      <textarea rows={5} className="wide" placeholder="Resume text" value={content} onChange={(e) => setContent(e.target.value)} />
      <button
        disabled={!label.trim() || !content.trim()}
        onClick={() => {
          api('/resumes', { method: 'POST', body: { label, content } })
            .then(() => { setLabel(''); setContent(''); setMsg(null); reload(); })
            .catch((e: Error) => setMsg(e.message));
        }}
      >
        Save version
      </button>
    </section>
  );
}
