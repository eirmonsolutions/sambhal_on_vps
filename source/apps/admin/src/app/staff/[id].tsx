import { useGet, useSend, useSession } from '@sambhal/app-core';
import { useLocalSearchParams } from 'expo-router';
import { useState, type FormEvent } from 'react';
import { at, type StaffRow } from '../../data';
import { AccessChecks } from '../../StaffForm';
import { A, Confirm, SignInCode, Empty, Field, Loaded, Page, Problem, Section } from '../../ui';

export default function StaffMember() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useGet<{ items: StaffRow[] }>('/admin/staff');
  const who = q.data?.items.find((s) => s.id === id);
  return (
    <Page title={who?.full_name ?? 'Staff'} lead={<A to="/staff">Back to staff</A>}>
      <Loaded q={q}>{() => (who ? <Edit key={`${who.id}${who.disabled_at}`} who={who} /> : <Empty>This staff member could not be found.</Empty>)}</Loaded>
    </Page>
  );
}

function Edit({ who }: { who: StaffRow }) {
  const self = useSession().profile?.user.id === who.id;
  const save = useSend();
  const close = useSend();
  const [name, setName] = useState(who.full_name);
  const [desk, setDesk] = useState(who.is_desk);
  const [admin, setAdmin] = useState(who.is_admin);
  const path = `/admin/staff/${who.id}`;
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    save.mutate({ path, method: 'PATCH', body: { full_name: name, is_desk: desk, ...(self ? {} : { is_admin: admin }) } });
  };
  if (who.disabled_at) {
    return (
      <div className="sec">
        <div className="note">This account was closed {at(who.disabled_at)}. They cannot sign in.</div>
        <Problem error={close.error} />
        <div><button className="btn" disabled={close.isPending} onClick={() => close.mutate({ path, method: 'PATCH', body: { disabled: false } })}>Reopen account</button></div>
      </div>
    );
  }
  return (
    <>
      <form className="form" onSubmit={submit} noValidate>
        <fieldset>
          <legend>Details</legend>
          <Field label="Full name" name="full_name" error={save.error} value={name} onText={setName} autoComplete="off" />
          <Field label="Work mobile" hint="A new number needs a new account." value={who.phone_e164} onText={() => undefined} readOnly />
          <AccessChecks desk={desk} admin={admin} onDesk={setDesk} onAdmin={setAdmin} self={self} />
        </fieldset>
        <Problem error={save.error} />
        {save.isSuccess ? <div className="note green" role="status">Saved.</div> : null}
        <div><button className="btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save changes'}</button></div>
      </form>
      <Section title="Sign-in code">
        <p className="soft">Read it out only to {who.full_name}, on their own number. Anyone with the code can sign in as them.</p>
        <SignInCode phone={who.phone_e164} />
      </Section>
      <Section title="Looks after">
        {who.families.length ? <ul className="list" style={{ maxWidth: 720 }}>{who.families.map((f) => <li key={f.id}><A to={`/families/${f.id}`}>{f.elder_name}</A></li>)}</ul>
          : <Empty>No families. Assign one from the family’s page.</Empty>}
      </Section>
      {self ? null : (
        <Section title="Close this account">
          <p className="soft">They are signed out everywhere and cannot sign in again. What they have written stays.</p>
          <Problem error={close.error} />
          <div><Confirm label="Close account" question={`Close ${who.full_name}’s account?`} yes="Close account" busy={close.isPending} onYes={() => close.mutate({ path, method: 'PATCH', body: { disabled: true } })} /></div>
        </Section>
      )}
    </>
  );
}
