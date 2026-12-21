import { Search } from 'lucide-react';
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useLoad } from '../lib/api';
import { STATE_LABEL } from '../lib/format';
import { go } from '../lib/route';
import type { Application, Opportunity } from '../lib/types';
import { Modal } from './ui';

export interface Command {
  label: string;
  hint: string;
  run: () => void;
}

export function filterCommands(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return commands.filter((c) => words.every((w) => `${c.label} ${c.hint}`.toLowerCase().includes(w)));
}

export function CommandPalette({ base, onClose }: { base: Command[]; onClose: () => void }) {
  const { data: apps } = useLoad<Application[]>('/applications');
  const { data: opps } = useLoad<{ opportunities: Opportunity[] }>('/opportunities');
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [entered, setEntered] = useState(false); // Enter pressed before results loaded
  const results = useMemo(() => {
    const items: Command[] = [
      ...base,
      ...(apps ?? []).map((a) => ({ label: `${a.opportunity.title}, ${a.opportunity.companyName}`, hint: STATE_LABEL[a.state], run: () => go('pipeline', a.id) })),
      ...(opps?.opportunities ?? []).filter((o) => !o.application).map((o) => ({ label: `${o.title}, ${o.companyName}`, hint: 'Opportunity', run: () => go('opportunities', o.id) })),
    ];
    return filterCommands(items, query).slice(0, 9);
  }, [base, apps, opps, query]);
  const active = Math.min(index, results.length - 1);
  const choose = (c: Command | undefined) => {
    if (!c) return;
    onClose();
    c.run();
  };
  const loaded = Boolean(apps && opps);
  useEffect(() => {
    if (!entered || !loaded) return;
    setEntered(false);
    if (results[0]) {
      onClose();
      results[0].run();
    }
  }, [entered, loaded, results, onClose]);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setIndex(Math.max(0, Math.min(results.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (results[active]) choose(results[active]);
      else setEntered(!loaded);
    }
  };
  return (
    <Modal kind="palette" title="Search everything" onClose={onClose}>
      <div className="palette-input">
        <Search size={18} aria-hidden="true" />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-results"
          aria-activedescendant={results.length ? `palette-${active}` : undefined}
          aria-label="Search jobs, applications and actions"
          placeholder="Search jobs, applications and actions"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
            setEntered(false);
          }}
          onKeyDown={onKey}
        />
      </div>
      <ul id="palette-results" role="listbox" aria-label="Results">
        {results.map((c, i) => (
          <li key={`${c.label}-${c.hint}-${i}`} id={`palette-${i}`} role="option" aria-selected={i === active} onMouseMove={() => setIndex(i)} onClick={() => choose(c)}>
            <span>{c.label}</span><small>{c.hint}</small>
          </li>
        ))}
      </ul>
      {loaded && results.length === 0 && <p className="sub">No results. Try a company name or a page.</p>}
    </Modal>
  );
}
