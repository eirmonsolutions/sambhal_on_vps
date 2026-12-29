import { date, inr, month, useGet, useSend, words } from '@sambhal/app-core';
import { useLocalSearchParams } from 'expo-router';
import { useState, type FormEvent, type ReactNode } from 'react';
import { at, cleanPhone, CURRENCIES, guessZone, money, statusTone, zoneName, ZONES, type FamilyDetail, type StaffRow } from '../../data';
import { Incidents } from '../../Incidents';
import { A, Confirm, SignInCode, Empty, Field, Loaded, Page, Problem, Section, Select, Table, Tag } from '../../ui';

const TABS: [string, string][] = [['', 'Family'], ['care', 'Care and health'], ['updates', 'Updates'], ['requests', 'Requests and emergencies'], ['messages', 'Messages'], ['billing', 'Plan and billing']];

export default function Family() {
  const { id, tab = '', added } = useLocalSearchParams<{ id: string; tab?: string; added?: string }>();
  const q = useGet<FamilyDetail>(`/admin/families/${id}`);
  const f = q.data?.family;
  return (
    <Page title={f?.elder_name ?? 'Family'} lead={<A to="/families">Back to families</A>}
      action={f ? <div className="row"><Tag tone={statusTone(f.status)}>{words(f.status)}</Tag>{f.incident_id ? <Tag tone="red">Live emergency</Tag> : null}</div> : null}>
      <Loaded q={q}>{(d) => (
        <>
          {added ? <div className="note green" role="status">Family added. {d.family.owner_name} can now sign in to the Sambhal app with {d.family.owner_phone}.</div> : null}
          <nav className="tabs" aria-label="Family record">{TABS.map(([t, label]) => <A key={t} to={`/families/${id}${t ? `?tab=${t}` : ''}`} current={tab === t}>{label}</A>)}</nav>
          {tab === 'care' ? <Care d={d} /> : tab === 'updates' ? <Updates d={d} /> : tab === 'requests' ? <Requests d={d} />
            : tab === 'messages' ? <Messages d={d} /> : tab === 'billing' ? <Billing d={d} /> : <Profile d={d} />}
        </>
      )}</Loaded>
    </Page>
  );
}

const Pairs = ({ rows }: { rows: [string, ReactNode][] }) => <dl className="pairs">{rows.map(([k, v]) => [<dt key={`${k}t`}>{k}</dt>, <dd key={k}>{v}</dd>])}</dl>;

/* ---------------------------------------------------------------- people */

function Profile({ d }: { d: FamilyDetail }) {
  const [editing, setEditing] = useState(false);
  const f = d.family;
  return (
    <>
      <div className="cols">
        <Section title="Parent" action={editing ? null : <button className="link" onClick={() => setEditing(true)}>Edit</button>}>
          {editing ? <EditParent d={d} done={() => setEditing(false)} />
            : <Pairs rows={[['Name', f.elder_name], ['Date of birth', f.elder_dob ? date(f.elder_dob) : 'Not recorded'], ['City', f.city], ['Address', f.address ?? 'Not recorded'], ['With us since', at(f.created_at)]]} />}
        </Section>
        <Coordinator d={d} />
      </div>
      <People d={d} />
      <CareStatus d={d} />
    </>
  );
}

function EditParent({ d, done }: { d: FamilyDetail; done: () => void }) {
  const f = d.family;
  const send = useSend();
  const [v, setV] = useState({ name: f.elder_name, dob: f.elder_dob ?? '', city: f.city, address: f.address ?? '' });
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    send.mutate({ path: `/admin/families/${f.id}`, method: 'PATCH', body: { elder_name: v.name, elder_dob: v.dob || null, city: v.city, address: v.address || null } }, { onSuccess: done });
  };
  return (
    <form className="sec" onSubmit={save} noValidate>
      <fieldset>
        <Field wide label="Full name" name="elder_name" error={send.error} value={v.name} onText={(name) => setV({ ...v, name })} />
        <Field label="Date of birth" name="elder_dob" error={send.error} type="date" value={v.dob} onText={(dob) => setV({ ...v, dob })} />
        <Field label="City" name="city" error={send.error} value={v.city} onText={(city) => setV({ ...v, city })} />
        <Field wide label="Home address" name="address" error={send.error} value={v.address} onText={(address) => setV({ ...v, address })} />
      </fieldset>
      <Problem error={send.error} />
      <div className="row"><button className="btn" disabled={send.isPending}>Save</button><button type="button" className="btn quiet" onClick={done}>Cancel</button></div>
    </form>
  );
}

function Coordinator({ d }: { d: FamilyDetail }) {
  const f = d.family;
  const staff = useGet<{ items: StaffRow[] }>('/admin/staff').data?.items.filter((s) => !s.disabled_at) ?? [];
  const send = useSend();
  const [pick, setPick] = useState<string | null>(null);
  const value = pick ?? f.coordinator_id ?? '';
  const past = d.coordinators.filter((c) => c.ended_at);
  return (
    <Section title="Coordinator">
      <form className="sec" onSubmit={(ev) => { ev.preventDefault(); send.mutate({ path: `/admin/families/${f.id}/coordinator`, method: 'PUT', body: { user_id: value || null } }, { onSuccess: () => setPick(null) }); }}>
        <Select label="Looked after by" value={value} onPick={setPick} hint={f.coordinator_id && value !== f.coordinator_id ? `${f.coordinator_name} loses access to this family as soon as you save.` : undefined}
          options={[['', 'No coordinator'], ...staff.map((s): [string, string] => [s.id, `${s.full_name} (${s.families.length} ${s.families.length === 1 ? 'family' : 'families'})`])]} />
        <Problem error={send.error} />
        {value !== (f.coordinator_id ?? '') ? <div><button className="btn" disabled={send.isPending}>{value ? 'Assign coordinator' : 'Remove coordinator'}</button></div> : null}
      </form>
      {past.length ? <p className="small soft">Before: {past.map((c) => `${c.full_name}, until ${at(c.ended_at!)}`).join('; ')}</p> : null}
    </Section>
  );
}

const ROLE = { owner: 'Account owner', member: 'Family member', elder: 'Parent' } as const;

function People({ d }: { d: FamilyDetail }) {
  const [adding, setAdding] = useState(false);
  const remove = useSend();
  const path = `/admin/families/${d.family.id}/members`;
  return (
    <Section title="People who can sign in" action={adding ? null : <button className="link" onClick={() => setAdding(true)}>Add a person</button>}>
      {adding ? <AddPerson path={path} hasParent={d.people.some((p) => p.role === 'elder')} parent={d.family.elder_name} done={() => setAdding(false)} /> : null}
      <Problem error={remove.error} />
      <Table head={['Name', 'Role', 'Lives in', 'Last signed in', 'Sign-in', '']}>
        {d.people.map((p) => (
          <tr key={p.user_id}>
            <td>{p.full_name}<div className="small soft num">{p.phone_e164}</div></td>
            <td>{ROLE[p.role]}{p.relationship && p.role !== 'elder' ? <div className="small soft">{words(p.relationship)}</div> : null}</td>
            <td>{zoneName(p.timezone)}</td>
            <td className="num">{p.last_active_at ? at(p.last_active_at) : <span className="soft">Never</span>}</td>
            <td><SignInCode phone={p.phone_e164} /></td>
            <td className="right">{p.role === 'owner' ? null : <Confirm label="Remove" question={`Remove ${p.full_name}?`} yes="Remove" busy={remove.isPending} onYes={() => remove.mutate({ path: `${path}/${p.user_id}`, method: 'DELETE' })} />}</td>
          </tr>
        ))}
        {d.invites.map((i) => (
          <tr key={i.id}><td>{i.full_name}<div className="small soft num">{i.phone_e164}</div></td><td>{i.role === 'elder' ? 'Parent' : 'Family member'}</td><td /><td><Tag tone="gold">Invited, not signed in</Tag></td><td><SignInCode phone={i.phone_e164} /></td><td /></tr>
        ))}
      </Table>
    </Section>
  );
}

function AddPerson({ path, hasParent, parent, done }: { path: string; hasParent: boolean; parent: string; done: () => void }) {
  const send = useSend();
  const [v, setV] = useState({ role: 'member', name: '', phone: '', relationship: '', timezone: 'Asia/Kolkata' });
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    send.mutate({ path, body: { role: v.role, full_name: v.name, phone_e164: cleanPhone(v.phone), relationship: v.relationship || null, timezone: v.timezone, locale: v.role === 'elder' ? 'pa' : 'en' } }, { onSuccess: done });
  };
  return (
    <form className="form" onSubmit={save} noValidate>
      <fieldset>
        {hasParent ? null : <Select wide label="Who is this?" value={v.role} onPick={(role) => setV({ ...v, role, name: role === 'elder' ? parent : v.name })} options={[['member', 'A family member'], ['elder', 'The parent, for their own phone']]} />}
        <Field label="Full name" name="full_name" error={send.error} value={v.name} onText={(name) => setV({ ...v, name })} autoComplete="off" />
        <Field label="Mobile number" hint="With the country code." name="phone_e164" error={send.error} type="tel" value={v.phone} onText={(phone) => setV({ ...v, phone, timezone: guessZone(phone) ?? v.timezone })} placeholder="+61 400 111 222" autoComplete="off" />
        {v.role === 'member' ? <Field label="Relationship" hint="For example, son." value={v.relationship} onText={(relationship) => setV({ ...v, relationship })} autoComplete="off" /> : null}
        <Select label="Where they live" value={v.timezone} onPick={(timezone) => setV({ ...v, timezone })} options={ZONES} />
      </fieldset>
      <Problem error={send.error} />
      <div className="row"><button className="btn" disabled={send.isPending}>Add person</button><button type="button" className="btn quiet" onClick={done}>Cancel</button></div>
    </form>
  );
}

function CareStatus({ d }: { d: FamilyDetail }) {
  const f = d.family;
  const send = useSend();
  const to = (status: string) => send.mutate({ path: `/admin/families/${f.id}`, method: 'PATCH', body: { status } });
  return (
    <Section title="Care status">
      <p className="soft">{f.status === 'active' ? 'Pausing stops the automatic monthly report. Ending also takes the family off the coordinator’s list. The family can still sign in and read their records.'
        : f.status === 'paused' ? 'Care is paused, so no automatic monthly report is made.' : 'Care has ended. The family can still sign in and read their records.'}</p>
      <Problem error={send.error} />
      <div className="row">
        {f.status !== 'active' ? <button className="btn" disabled={send.isPending} onClick={() => to('active')}>Make active</button> : <button className="btn quiet" disabled={send.isPending} onClick={() => to('paused')}>Pause care</button>}
        {f.status !== 'ended' ? <Confirm label="End care" question={`End care for ${f.elder_name}?`} yes="End care" busy={send.isPending} onYes={() => to('ended')} /> : null}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ care */

function Care({ d }: { d: FamilyDetail }) {
  return (
    <>
      <Section title="Tasks">
        {d.tasks.length ? <Table head={['Task', 'Area', 'Due', ['Amount', 'right'], 'Status']}>{d.tasks.map((t) => (
          <tr key={t.id}><td>{t.title}{t.detail ? <p className="small soft keep">{t.detail}</p> : null}</td><td>{words(t.area)}</td><td className="num">{t.due_on ? date(t.due_on) : ''}</td>
            <td className="right num">{t.amount_inr === null ? '' : inr(t.amount_inr)}</td><td><Tag tone={t.status === 'open' ? '' : statusTone(t.status)}>{t.status === 'needs_family' ? 'Waiting on family' : words(t.status)}</Tag></td></tr>
        ))}</Table> : <Empty>No tasks yet. The coordinator adds them in the staff app.</Empty>}
      </Section>
      <Section title="Appointments">
        {d.appointments.length ? <Table head={['When', 'Appointment', 'Status']}>{d.appointments.map((a) => (
          <tr key={a.id}><td className="num">{at(a.scheduled_for)}</td><td>{a.title}<div className="small soft">{[a.clinician, a.facility].filter(Boolean).join(', ')}</div>{a.summary ? <p className="keep">{a.summary}</p> : null}</td><td><Tag tone={statusTone(a.status)}>{words(a.status)}</Tag></td></tr>
        ))}</Table> : <Empty>No appointments yet.</Empty>}
      </Section>
      <Section title="Medicines">
        {d.medications.length ? <Table head={['Medicine', 'Dose', 'Times']}>{d.medications.map((m) => <tr key={m.id}><td>{m.name}</td><td>{m.dose}</td><td className="num">{m.schedule.map((s) => `${s.label} ${s.time}`).join(', ')}</td></tr>)}</Table> : <Empty>No medicines recorded.</Empty>}
      </Section>
      <Section title="Readings">
        {d.vitals.length ? <Table head={['When', 'Blood pressure', 'Pulse', 'Weight', 'Fasting sugar']}>{d.vitals.map((v) => (
          <tr key={v.id}><td className="num">{at(v.measured_at)}{v.note ? <p className="small soft">{v.note}</p> : null}</td><td className="num">{v.systolic ? `${v.systolic}/${v.diastolic}` : ''}</td><td className="num">{v.pulse ?? ''}</td><td className="num">{v.weight_kg ? `${v.weight_kg} kg` : ''}</td><td className="num">{v.fasting_sugar ? `${v.fasting_sugar} mg/dL` : ''}</td></tr>
        ))}</Table> : <Empty>No readings yet.</Empty>}
      </Section>
    </>
  );
}

function Updates({ d }: { d: FamilyDetail }) {
  return (
    <>
      <Section title="What the family has been told">
        {d.updates.length ? <ul className="list">{d.updates.map((u) => (
          <li key={u.id}><div className="split"><h2>{u.title}</h2><span className="soft num">{at(u.occurred_at)}</span></div>{u.body ? <p className="keep">{u.body}</p> : null}<span className="small soft">{words(u.kind)}, by {u.author}</span></li>
        ))}</ul> : <Empty>No updates yet.</Empty>}
      </Section>
      <Section title="Monthly reports">
        {d.reports.length ? <ul className="list">{d.reports.map((r) => (
          <li key={r.id}><div className="split"><h2>{month(r.month)}</h2><Tag tone={r.published_at ? 'green' : 'gold'}>{r.published_at ? 'Published' : 'Draft'}</Tag></div>{r.narrative ? <p className="keep">{r.narrative}</p> : null}</li>
        ))}</ul> : <Empty>No reports yet.</Empty>}
      </Section>
    </>
  );
}

function Requests({ d }: { d: FamilyDetail }) {
  return (
    <>
      <Section title="Requests">
        {d.requests.length ? <Table head={['Request', 'Asked', 'Status']}>{d.requests.map((r) => (
          <tr key={r.id}><td><p className="keep">{r.body}</p><span className="small soft">{words(r.category)}, asked by {r.raised_by}</span></td><td className="num">{at(r.created_at)}</td><td><Tag tone={statusTone(r.status)}>{r.status === 'needs_family' ? 'Waiting on family' : words(r.status)}</Tag></td></tr>
        ))}</Table> : <Empty>No requests yet.</Empty>}
      </Section>
      <Section title="Emergencies"><Incidents items={d.incidents} /></Section>
    </>
  );
}

function Messages({ d }: { d: FamilyDetail }) {
  return (
    <Section title="Messages with the coordinator">
      <p className="soft">Read only. The latest 60 messages, newest first.</p>
      {d.messages.length ? <ul className="list">{d.messages.map((m) => (
        <li key={m.id}><div className="split"><strong>{m.sender}{m.from_staff ? ' (Sambhal)' : ''}</strong><span className="small soft num">{at(m.created_at)}</span></div>{m.body ? <p className="keep">{m.body}</p> : null}{m.has_media ? <p className="soft">Sent a photo or file.</p> : null}</li>
      ))}</ul> : <Empty>No messages yet.</Empty>}
    </Section>
  );
}

function Billing({ d }: { d: FamilyDetail }) {
  const f = d.family;
  const plans = useGet<{ items: { code: string; name: string; monthly_inr: number | null }[] }>('/admin/plans').data?.items ?? [];
  const send = useSend();
  const [plan, setPlan] = useState(f.plan_code ?? '');
  const [ccy, setCcy] = useState(f.billing_ccy ?? 'INR');
  const changed = plan !== (f.plan_code ?? '') || (Boolean(plan) && ccy !== (f.billing_ccy ?? 'INR'));
  return (
    <>
      <Section title="Plan">
        <form className="form" onSubmit={(ev) => { ev.preventDefault(); send.mutate({ path: `/admin/families/${f.id}`, method: 'PATCH', body: { plan_code: plan || null, billing_ccy: ccy } }); }}>
          <fieldset>
            <Select label="Plan" value={plan} onPick={setPlan} options={[['', 'No plan'], ...plans.map((p): [string, string] => [p.code, p.monthly_inr ? `${p.name}, ${inr(p.monthly_inr)} a month` : `${p.name}, price on request`])]} />
            <Select label="Billed in" value={ccy} onPick={setCcy} options={CURRENCIES} />
            <p className="soft wide">{f.plan_started_on ? `Current plan began ${date(f.plan_started_on)}${f.renews_on ? ` and renews ${date(f.renews_on)}` : ''}. ` : ''}Changing the plan here updates the record. It does not charge anyone.</p>
          </fieldset>
          <Problem error={send.error} />
          {changed ? <div><button className="btn" disabled={send.isPending}>Save plan</button></div> : null}
        </form>
      </Section>
      <Section title="Invoices">
        {d.invoices.length ? <Table head={['Period', 'Issued', ['Amount', 'right'], ['Billed', 'right'], 'Status']}>{d.invoices.map((i) => (
          <tr key={i.id}><td className="num">{date(i.period_start)} to {date(i.period_end)}</td><td className="num">{date(i.issued_on)}</td><td className="right num">{inr(i.amount_inr)}</td><td className="right num">{i.amount_billed === null ? '' : money(i.amount_billed, i.billed_ccy)}</td><td><Tag tone={statusTone(i.status)}>{words(i.status)}</Tag></td></tr>
        ))}</Table> : <Empty>No invoices yet.</Empty>}
      </Section>
    </>
  );
}
