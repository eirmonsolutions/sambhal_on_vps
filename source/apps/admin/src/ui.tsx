import { ApiFailure, clock, useSend } from '@sambhal/app-core';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useId, useState, type InputHTMLAttributes, type MouseEvent, type ReactNode } from 'react';

/** A real link: opens in a new tab when asked to, moves within the panel otherwise. */
export function A({ to, children, className, current }: { to: string; children: ReactNode; className?: string; current?: boolean }) {
  const router = useRouter();
  const go = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    e.preventDefault();
    router.push(to as Href);
  };
  return <a href={to} className={className} aria-current={current ? 'page' : undefined} onClick={go}>{children}</a>;
}

export function Page({ title, lead, action, children }: { title: string; lead?: ReactNode; action?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · Sambhal Admin`; }, [title]);
  return (
    <div className="page">
      <header className="head"><div><h1>{title}</h1>{lead ? <div className="soft">{lead}</div> : null}</div>{action}</header>
      {children}
    </div>
  );
}

export const Section = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="sec"><div className="split"><h2>{title}</h2>{action}</div>{children}</section>
);

export const Tag = ({ tone = '', children }: { tone?: '' | 'red' | 'gold' | 'green' | 'grey'; children: ReactNode }) => <span className={`tag ${tone}`}>{children}</span>;
export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;
export const Problem = ({ error }: { error: Error | null }) => (error ? <div className="note red" role="alert">{error.message}</div> : null);

/** Loading and failure for a page read. Data already on screen stays while a refresh fails. */
export function Loaded<T>({ q, children }: { q: { data?: T; error: Error | null; refetch: () => unknown }; children: (d: T) => ReactNode }) {
  if (q.data) return <>{children(q.data)}</>;
  if (q.error) return <div className="sec"><Problem error={q.error} /><div><button className="btn quiet" onClick={() => { void q.refetch(); }}>Try again</button></div></div>;
  return <p className="soft" role="status">Loading…</p>;
}

export function Table({ head, children }: { head: (string | [string, 'right'])[]; children: ReactNode }) {
  return (
    <div className="wrap"><table>
      <thead><tr>{head.map((h) => (typeof h === 'string' ? <th key={h} scope="col">{h}</th> : <th key={h[0]} scope="col" className="right">{h[0]}</th>))}</tr></thead>
      <tbody>{children}</tbody>
    </table></div>
  );
}

const errorFor = (error: Error | null, name?: string) =>
  (error instanceof ApiFailure && name ? error.fields.find((f) => f.path === name)?.message : undefined);

type FieldProps = { label: string; hint?: string; name?: string; error?: Error | null; wide?: boolean };

export function Field({ label, hint, name, error = null, wide, onText, ...input }: FieldProps & { onText: (v: string) => void } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const bad = errorFor(error, name);
  return (
    <div className={`field ${wide ? 'wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} {...input} onChange={(e) => onText(e.target.value)} aria-invalid={bad ? true : undefined} aria-describedby={bad || hint ? `${id}h` : undefined} />
      {bad ? <span id={`${id}h`} className="err">{bad}</span> : hint ? <span id={`${id}h`} className="small soft">{hint}</span> : null}
    </div>
  );
}

export function Select({ label, hint, name, error = null, wide, value, onPick, options }: FieldProps & { value: string; onPick: (v: string) => void; options: [string, string][] }) {
  const id = useId();
  const bad = errorFor(error, name);
  return (
    <div className={`field ${wide ? 'wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onPick(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      {bad ? <span className="err">{bad}</span> : hint ? <span className="small soft">{hint}</span> : null}
    </div>
  );
}

export function Check({ label, hint, checked, onCheck, disabled }: { label: string; hint: string; checked: boolean; onCheck: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="check wide">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onCheck(e.target.checked)} />
      <span>{label}</span><span className="small soft">{hint}</span>
    </label>
  );
}

/** Makes a one-time code for the office to read out. It is shown here once and nowhere else. */
export function SignInCode({ phone }: { phone: string }) {
  const send = useSend<{ code: string; expires_at: string }>();
  if (send.data) {
    return <div role="status"><strong className="num code">{send.data.code}</strong><div className="small soft">Works once, until {clock(send.data.expires_at, 'Asia/Kolkata')} India time</div></div>;
  }
  return (
    <div>
      <button type="button" className="link" disabled={send.isPending} onClick={() => send.mutate({ path: '/admin/sign-in-codes', body: { phone_e164: phone } })}>Get sign-in code</button>
      {send.error ? <div className="err" role="alert">{send.error.message}</div> : null}
    </div>
  );
}

/** Asks once, in place, before something that takes access away. */
export function Confirm({ label, question, yes, busy, onYes }: { label: string; question: string; yes: string; busy: boolean; onYes: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="link danger" onClick={() => setAsking(true)}>{label}</button>;
  return (
    <div className="row" role="group" aria-label={question}>
      <span>{question}</span>
      <button type="button" className="btn red" autoFocus disabled={busy} onClick={() => { onYes(); setAsking(false); }}>{yes}</button>
      <button type="button" className="btn quiet" onClick={() => setAsking(false)}>Cancel</button>
    </div>
  );
}
