import { Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Empty, Field, Loading, Score, TagInput, useAction } from '../components/ui';
import { request, send, useLoad } from '../lib/api';
import { capital, MODE_LABEL, plural } from '../lib/format';
import { go, href } from '../lib/route';
import { LEVELS, WORK_MODES, type Level, type Preview, type SearchProfile, type SearchProfileSummary, type Term, type WorkMode } from '../lib/types';

const WEIGHTS = [
  ['keywords', 'Keywords'],
  ['location', 'Location'],
  ['salary', 'Pay'],
  ['experience', 'Level'],
  ['recency', 'Freshness'],
] as const;
type WeightKey = (typeof WEIGHTS)[number][0];

interface Draft {
  name: string;
  description: string | null;
  experienceLevelTarget: Level | null;
  workModes: WorkMode[];
  salaryFloor: number | null;
  salaryCurrency: string;
  weights: Record<WeightKey, number>;
  includeTerms: Term[];
  excludeTerms: string[];
  regions: string[];
  roleTypes: string[];
}

const BLANK: Draft = {
  name: '', description: null, experienceLevelTarget: null, workModes: [], salaryFloor: null, salaryCurrency: 'AUD',
  weights: { keywords: 1, location: 1, salary: 1, experience: 1, recency: 1 }, includeTerms: [], excludeTerms: [], regions: [], roleTypes: [],
};
const toDraft = (p: SearchProfile): Draft => ({
  name: p.name,
  description: p.description,
  experienceLevelTarget: p.experienceLevelTarget,
  workModes: p.workModes,
  salaryFloor: p.salaryFloor === null ? null : Number(p.salaryFloor),
  salaryCurrency: p.salaryCurrency,
  weights: {
    keywords: Number(p.weightKeywords), location: Number(p.weightLocation), salary: Number(p.weightSalary),
    experience: Number(p.weightExperience), recency: Number(p.weightRecency),
  },
  includeTerms: p.includeTerms,
  excludeTerms: p.excludeTerms,
  regions: p.regions,
  roleTypes: p.roleTypes,
});

function LivePreview({ draft }: { draft: Draft }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState('');
  const base = useRef<Map<number, number> | null>(null);
  const body = JSON.stringify({ ...draft, name: draft.name || 'preview' });
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      request<Preview>('/search-profiles/preview', { method: 'POST', body: JSON.parse(body) as unknown })
        .then((p) => {
          if (!live) return;
          base.current ??= new Map(p.top.map((x, i) => [x.id, i]));
          setPreview(p);
          setError('');
        })
        .catch((e: Error) => live && setError(e.message));
    }, 180);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [body]);

  return (
    <aside className="panel preview">
      <h2>Live ranking</h2>
      {error && <p className="sub">{error}</p>}
      {preview && (
        <>
          <p className="sub">
            {preview.total === 0 ? 'Add postings to see how this search ranks them.' : `Top ${preview.top.length} of ${plural(preview.total, 'posting')}${preview.excluded ? `, ${preview.excluded} ruled out` : ''}. Updates as you change settings.`}
          </p>
          <ol>
            {preview.top.map((t, i) => {
              const was = base.current?.get(t.id);
              const shift = was === undefined ? null : was - i;
              return (
                <li key={t.id}>
                  <Score value={t.score} size={36} />
                  <span><b>{t.title}</b><small>{t.companyName}</small></span>
                  {shift === null ? <em>New</em> : shift !== 0 && <em aria-label={shift > 0 ? `Up ${shift}` : `Down ${-shift}`}>{shift > 0 ? `▲ ${shift}` : `▼ ${-shift}`}</em>}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </aside>
  );
}

function Editor({ initial, id, active }: { initial: Draft; id: number | null; active: boolean }) {
  const [d, setD] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const { run, busy } = useAction();
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const dirty = JSON.stringify(d) !== JSON.stringify(initial);
  const setTerms = (names: string[]) => set({ includeTerms: names.map((term) => d.includeTerms.find((t) => t.term === term) ?? { term, weight: 1 }) });
  const cycle = (term: string) => set({ includeTerms: d.includeTerms.map((t) => (t.term === term ? { term, weight: t.weight >= 3 ? 1 : Math.floor(t.weight) + 1 } : t)) });
  const save = (activate: boolean) =>
    run(async () => {
      const p = await send<SearchProfile>(id ? 'PUT' : 'POST', id ? `/search-profiles/${id}` : '/search-profiles', d);
      if (activate) await send('POST', `/search-profiles/${p.id}/activate`);
      go('searches', p.id);
    }, activate ? `Now ranking by ${d.name}` : 'Search saved');

  return (
    <div className="editor">
      <form
        className="panel form"
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <Field label="Name"><input required value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Graduate full stack" /></Field>
        <div className="field">
          <span>Looking for</span>
          <TagInput
            label="Looking for"
            placeholder="typescript, react"
            tags={d.includeTerms.map((t) => t.term)}
            onChange={setTerms}
            renderTag={(term) => {
              const w = d.includeTerms.find((t) => t.term === term)!.weight;
              return <button type="button" className="weight" onClick={() => cycle(term)} aria-label={`${term} counts ${w} times. Change`}>×{w}</button>;
            }}
          />
          <small>Select ×1 to make a word count two or three times as much.</small>
        </div>
        <div className="field">
          <span>Rule out</span>
          <TagInput label="Rule out" placeholder="senior, principal" tags={d.excludeTerms} onChange={(excludeTerms) => set({ excludeTerms })} />
          <small>Any posting that mentions one of these is hidden.</small>
        </div>
        <div className="field">
          <span>Places</span>
          <TagInput label="Places" placeholder="sydney" tags={d.regions} onChange={(regions) => set({ regions })} />
          <small>Remote jobs always count as a match.</small>
        </div>
        <fieldset className="field">
          <legend>Work modes</legend>
          <div className="checks">
            {WORK_MODES.map((m) => (
              <label key={m} className="check">
                <input type="checkbox" checked={d.workModes.includes(m)} onChange={(e) => set({ workModes: e.target.checked ? [...d.workModes, m] : d.workModes.filter((x) => x !== m) })} />
                {MODE_LABEL[m]}
              </label>
            ))}
          </div>
          <small>{d.workModes.length ? 'Other modes score zero for location.' : 'None selected, so any mode is fine.'}</small>
        </fieldset>
        <div className="two">
          <Field label={`Minimum pay (${d.salaryCurrency} a year)`}><input type="number" min={0} step={1000} value={d.salaryFloor ?? ''} onChange={(e) => set({ salaryFloor: e.target.value ? Number(e.target.value) : null })} /></Field>
          <Field label="Level">
            <select value={d.experienceLevelTarget ?? ''} onChange={(e) => set({ experienceLevelTarget: (e.target.value || null) as Level | null })}>
              <option value="">Any level</option>
              {LEVELS.map((l) => <option key={l} value={l}>{capital(l)}</option>)}
            </select>
          </Field>
        </div>
        <fieldset className="field weights">
          <legend>What matters most</legend>
          {WEIGHTS.map(([key, label]) => (
            <label key={key}>
              <span>{label}</span>
              <input type="range" min={0} max={5} step={0.5} value={d.weights[key]} onChange={(e) => set({ weights: { ...d.weights, [key]: Number(e.target.value) } })} />
              <output>{d.weights[key] === 0 ? 'Off' : d.weights[key]}</output>
            </label>
          ))}
        </fieldset>
        <footer>
          {id && (confirm ? (
            <>
              <button type="button" onClick={() => setConfirm(false)}>Keep it</button>
              <button type="button" disabled={busy} onClick={() => void run(async () => {
                await send('DELETE', `/search-profiles/${id}`);
                go('searches');
              }, 'Search archived')}>Archive {d.name}</button>
            </>
          ) : <button type="button" onClick={() => setConfirm(true)}>Archive</button>)}
          <span className="grow" />
          {!active && <button type="button" disabled={busy || !d.name.trim()} onClick={() => void save(true)}>Save and use</button>}
          <button className="primary" disabled={busy || !dirty}>Save</button>
        </footer>
      </form>
      <LivePreview draft={d} />
    </div>
  );
}

function Existing({ id }: { id: number }) {
  const { data, error, reload } = useLoad<SearchProfile>(`/search-profiles/${id}`);
  if (!data) return <Loading error={error} retry={reload} />;
  const initial = toDraft(data);
  return <Editor key={JSON.stringify(initial)} id={id} initial={initial} active={data.isActive} />;
}

export function Searches({ id }: { id: number | null }) {
  const { data, error, reload } = useLoad<SearchProfileSummary[]>('/search-profiles');
  const [creating, setCreating] = useState(false);
  useEffect(() => setCreating(false), [id]);
  if (!data) return <Loading error={error} retry={reload} />;
  const current = id ?? data.find((p) => p.isActive)?.id ?? data[0]?.id ?? null;
  const isNew = creating || current === null;
  return (
    <>
      <header className="page-head">
        <div><h1>Searches</h1><p>Each search ranks your postings its own way. One is active at a time.</p></div>
        <div className="actions"><button className="primary" onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" />New search</button></div>
      </header>
      {data.length > 0 && (
        <nav className="tabs" aria-label="Searches">
          {data.map((p) => (
            <a key={p.id} href={href('searches', p.id)} onClick={() => setCreating(false)} aria-current={(!isNew && p.id === current) || undefined}>
              {p.name}{p.isActive && <em>Active</em>}
            </a>
          ))}
          {isNew && <a href={href('searches')} aria-current onClick={(e) => e.preventDefault()}>New search</a>}
        </nav>
      )}
      {isNew ? <Editor key="new" id={null} initial={BLANK} active={false} /> : <Existing key={current} id={current} />}
      {data.length === 0 && <Empty title="Your first search"><p>Fill this in and choose Save and use to start scoring postings.</p></Empty>}
    </>
  );
}
