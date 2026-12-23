import { X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

// ---------- Toasts ----------
type Toast = { id: number; text: string; bad: boolean };
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const push = useCallback((text: string, bad = false) => {
    const id = ++next.current;
    setToasts((t) => [...t.slice(-2), { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 7000 : 3500);
  }, []);
  // A popover sits in the top layer, so messages stay visible above open dialogs.
  useEffect(() => {
    const el = box.current;
    if (!el?.showPopover) return;
    if (el.matches(':popover-open')) el.hidePopover();
    if (toasts.length) el.showPopover();
  }, [toasts]);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite" {...{ popover: 'manual' }} ref={box}>
        {toasts.map((t) => <div key={t.id} className={t.bad ? 'toast bad' : 'toast'}>{t.text}</div>)}
      </div>
    </ToastContext.Provider>
  );
}

// Runs an action, reports failure as a toast, and tracks whether it is in progress.
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async (fn: () => Promise<unknown>, done?: string) => {
      setBusy(true);
      try {
        await fn();
        if (done) toast(done);
        return true;
      } catch (e) {
        toast((e as Error).message, true);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { run, busy };
}

// ---------- Dialog and drawer (native <dialog>: focus trap, Esc and top layer included) ----------
export function Modal({ title, onClose, children, kind = 'dialog', head }: { title: string; onClose: () => void; children: ReactNode; kind?: 'dialog' | 'drawer' | 'palette'; head?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const labelId = useId();
  useEffect(() => {
    const el = ref.current!;
    if (!el.open) el.showModal();
    // showModal focuses the Close button. Start in the first field instead, except in drawers, which are for reading.
    if (kind !== 'drawer') el.querySelector<HTMLElement>('input, select, textarea')?.focus();
    return () => el.close();
  }, [kind]);
  return (
    <dialog
      ref={ref}
      className={kind}
      aria-labelledby={labelId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Chrome closes a dialog on a second Escape even when we said no. Until the owner removes it, it stays:
      // a save may have failed, and the text is still in there.
      onClose={() => ref.current && !ref.current.open && ref.current.showModal()}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="modal-body">
        <header className={kind === 'palette' ? 'sr' : 'modal-head'}>
          <div>
            <h2 id={labelId}>{title}</h2>
            {head}
          </div>
          <button type="button" className="icon" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

// ---------- Small pieces ----------
export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Score({ value, size = 44 }: { value: number | null; size?: number }) {
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  return (
    <span className="score" style={{ width: size, height: size, fontSize: size * 0.34 }} role="img" aria-label={value === null ? 'Not scored' : `Match score ${Math.round(value)} out of 100`}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="score-track" />
        {value !== null && <circle cx={size / 2} cy={size / 2} r={r} className="score-fill" strokeDasharray={`${(value / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <b aria-hidden="true">{value === null ? '–' : Math.round(value)}</b>
    </span>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const name = useId();
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.value} className={o.value === value ? 'on' : ''}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function TagInput({ label, tags, onChange, placeholder, renderTag }: { label: string; tags: string[]; onChange: (tags: string[]) => void; placeholder: string; renderTag?: (tag: string) => ReactNode }) {
  const [text, setText] = useState('');
  const add = () => {
    const fresh = text.split(',').map((t) => t.trim().toLowerCase()).filter((t) => t && !tags.includes(t));
    if (fresh.length) onChange([...tags, ...new Set(fresh)]);
    setText('');
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add();
    } else if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1));
  };
  return (
    <div className="tags">
      {tags.map((t) => (
        <span key={t} className="tag">
          {t}
          {renderTag?.(t)}
          <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}><X size={13} /></button>
        </span>
      ))}
      <input aria-label={label} placeholder={tags.length ? 'Add another' : placeholder} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onBlur={add} />
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{children}</div>;
}

export function Loading({ error, retry }: { error: string | null; retry: () => void }) {
  if (error) return <Empty title="This didn't load"><p>{error}</p><button onClick={retry}>Try again</button></Empty>;
  return <div className="loading" role="status"><span className="sr">Loading</span><i /><i /><i /></div>;
}

export function useSize<T extends Element>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}
