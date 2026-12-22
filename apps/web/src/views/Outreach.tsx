import { Check, Copy, Mail, PenLine, Plus, UserPlus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Empty, Field, Loading, Modal, useAction, useToast } from '../components/ui';
import { request, send, useLoad } from '../lib/api';
import { ago, capital } from '../lib/format';
import type { Application, Contact, Message } from '../lib/types';

function AddContact({ onClose }: { onClose: () => void }) {
  const { run, busy } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    void run(async () => {
      await send('POST', '/contacts', { ...f, role: f.role || null });
      onClose();
    }, 'Contact added');
  };
  return (
    <Modal title="Add a contact" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="two">
          <Field label="Name"><input name="name" maxLength={200} required autoFocus /></Field>
          <Field label="Company"><input name="companyName" maxLength={200} required /></Field>
          <Field label="Their role"><input name="role" maxLength={200} /></Field>
          <Field label="Contact them by">
            <select name="channel"><option value="email">Email</option><option value="linkedin">LinkedIn</option><option value="other">Other</option></select>
          </Field>
        </div>
        <Field label="Address or profile"><input name="handle" maxLength={320} required /></Field>
        <footer><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={busy}>Add contact</button></footer>
      </form>
    </Modal>
  );
}

function Compose({ contacts, busyContacts, message, onClose }: { contacts: Contact[]; busyContacts: Set<number>; message: Message | null; onClose: () => void }) {
  const { data: apps } = useLoad<Application[]>('/applications');
  const { run, busy } = useAction();
  const free = contacts.filter((c) => !c.doNotContact && !busyContacts.has(c.id));
  const [contactId, setContactId] = useState(message?.contactId ?? free[0]?.id ?? 0);
  const [applicationId, setApplicationId] = useState(0);
  const [body, setBody] = useState(message?.body ?? '');
  const suggest = () =>
    run(async () => {
      const r = await request<{ text: string }>('/drafts', { method: 'POST', body: { kind: 'outreach', applicationId, contactId } });
      setBody(r.text);
    });
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (message) await send('PATCH', `/outreach/${message.id}`, { body });
      else await send('POST', '/outreach', { contactId, applicationId: applicationId || null, body });
      onClose();
    }, 'Draft saved for approval');
  };
  return (
    <Modal title={message ? `Edit message to ${message.contact.name}` : 'Write a message'} onClose={onClose}>
      {!message && free.length === 0 ? (
        <Empty title="No one to write to right now"><p>Every contact already has an unsent message, or is marked do not contact. Add someone new, or finish what's waiting.</p></Empty>
      ) : (
        <form className="form" onSubmit={save}>
          {!message && (
            <div className="two">
              <Field label="To"><select value={contactId} onChange={(e) => setContactId(Number(e.target.value))}>{free.map((c) => <option key={c.id} value={c.id}>{c.name}, {c.companyName}</option>)}</select></Field>
              <Field label="About">
                <select value={applicationId} onChange={(e) => setApplicationId(Number(e.target.value))}>
                  <option value={0}>No application</option>
                  {apps?.map((a) => <option key={a.id} value={a.id}>{a.opportunity.title}, {a.opportunity.companyName}</option>)}
                </select>
              </Field>
            </div>
          )}
          {!message && <button type="button" disabled={busy || !applicationId} onClick={() => void suggest()}>{applicationId ? 'Suggest a message' : 'Pick an application to get a suggestion'}</button>}
          <Field label="Message" hint={message?.status === 'APPROVED' ? 'Changing this sends it back for approval.' : undefined}><textarea rows={10} required value={body} onChange={(e) => setBody(e.target.value)} /></Field>
          <footer><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={busy || !body.trim()}>Save draft</button></footer>
        </form>
      )}
    </Modal>
  );
}

function MessageCard({ m, onEdit }: { m: Message; onEdit: () => void }) {
  const { run, busy } = useAction();
  const toast = useToast();
  const act = (action: string, done: string) => run(() => send('POST', `/outreach/${m.id}/${action}`), done);
  const copy = () => navigator.clipboard.writeText(m.body).then(() => toast('Message copied'), () => toast("Couldn't copy. Select the text and copy it instead.", true));
  return (
    <article className={m.status === 'SENT' ? 'message' : 'message needs'}>
      <h3>{m.contact.name}</h3>
      <small>{m.contact.role ? `${m.contact.role}, ` : ''}{m.contact.companyName}</small>
      <p className="prose">{m.body}</p>
      {m.status === 'SENT' ? <small>Sent {ago(m.sentAt!)}</small> : (
        <div className="actions">
          {m.status === 'DRAFT' && <button className="primary" disabled={busy} onClick={() => void act('approve', 'Approved. Send it yourself, then mark it sent.')}><Check size={15} aria-hidden="true" />Approve</button>}
          {m.status === 'APPROVED' && (
            <>
              <button className="primary" disabled={busy} onClick={() => void act('mark-sent', 'Marked as sent')}><Check size={15} aria-hidden="true" />I sent it</button>
              {m.contact.channel === 'email'
                ? <a className="btn" href={`mailto:${encodeURIComponent(m.contact.handle)}?body=${encodeURIComponent(m.body)}`}><Mail size={15} aria-hidden="true" />Open in email</a>
                : <button onClick={() => void copy()}><Copy size={15} aria-hidden="true" />Copy</button>}
            </>
          )}
          <button onClick={onEdit}><PenLine size={15} aria-hidden="true" />Edit</button>
          <button disabled={busy} onClick={() => void act('discard', 'Message discarded')}><X size={15} aria-hidden="true" />Discard</button>
        </div>
      )}
    </article>
  );
}

const COLUMNS = [
  ['DRAFT', 'To approve', 'Drafts wait here until you have read them.'],
  ['APPROVED', 'Ready to send', 'Approved messages you still need to send.'],
  ['SENT', 'Sent', 'Messages you have marked as sent.'],
] as const;

export function Outreach() {
  const { data: messages, error, reload } = useLoad<Message[]>('/outreach');
  const { data: contacts } = useLoad<Contact[]>('/contacts');
  const { data: quota } = useLoad<{ sentLast24h: number; limit: number }>('/outreach/quota');
  const { run } = useAction();
  const [dialog, setDialog] = useState<'contact' | 'compose' | Message | null>(null);
  if (!messages || !contacts) return <Loading error={error} retry={reload} />;
  const waiting = new Set(messages.filter((m) => m.status === 'DRAFT' || m.status === 'APPROVED').map((m) => m.contactId));
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Outreach</h1>
          <p>You send every message yourself.{quota && ` ${quota.sentLast24h} of ${quota.limit} sent in the last 24 hours.`} Each person can be contacted once every 14 days.</p>
        </div>
        <div className="actions">
          <button onClick={() => setDialog('contact')}><UserPlus size={16} aria-hidden="true" />Add contact</button>
          <button className="primary" disabled={!contacts.length} onClick={() => setDialog('compose')}><Plus size={16} aria-hidden="true" />Write</button>
        </div>
      </header>
      {contacts.length === 0 ? (
        <section className="panel"><Empty title="No contacts yet"><p>Add a hiring manager, recruiter or someone on the team.</p><button className="primary" onClick={() => setDialog('contact')}>Add contact</button></Empty></section>
      ) : (
        <>
          <div className="queue">
            {COLUMNS.map(([status, label, empty]) => {
              const list = messages.filter((m) => m.status === status);
              return (
                <section key={status}>
                  <h2>{label}<span>{list.length}</span></h2>
                  {list.length ? list.map((m) => <MessageCard key={m.id} m={m} onEdit={() => setDialog(m)} />) : <p className="sub">{empty}</p>}
                </section>
              );
            })}
          </div>
          <section className="panel contacts">
            <h2>Contacts</h2>
            <div className="scroll contacts">
              <table>
                <thead><tr><th>Name</th><th>Company</th><th>Reach them by</th><th>Do not contact</th></tr></thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}{c.role && <small>{c.role}</small>}</td>
                      <td>{c.companyName}</td>
                      <td>{c.channel === 'linkedin' ? 'LinkedIn' : capital(c.channel)}<small>{c.handle}</small></td>
                      <td data-label="Do not contact"><input type="checkbox" aria-label={`Do not contact ${c.name}`} checked={c.doNotContact} onChange={(e) => void run(() => send('PATCH', `/contacts/${c.id}`, { doNotContact: e.target.checked }))} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {dialog === 'contact' && <AddContact onClose={() => setDialog(null)} />}
      {dialog && dialog !== 'contact' && <Compose contacts={contacts} busyContacts={waiting} message={dialog === 'compose' ? null : dialog} onClose={() => setDialog(null)} />}
    </>
  );
}
