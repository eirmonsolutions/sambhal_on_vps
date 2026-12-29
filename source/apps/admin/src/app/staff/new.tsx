import { useSend } from '@sambhal/app-core';
import { useRouter, type Href } from 'expo-router';
import { useState, type FormEvent } from 'react';
import { cleanPhone } from '../../data';
import { AccessChecks } from '../../StaffForm';
import { A, Field, Page, Problem } from '../../ui';

export default function NewStaff() {
  const router = useRouter();
  const send = useSend<{ id: string }>();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+91 ');
  const [desk, setDesk] = useState(false);
  const [admin, setAdmin] = useState(false);
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    send.mutate({ path: '/admin/staff', body: { full_name: name, phone_e164: cleanPhone(phone), is_desk: desk, is_admin: admin } }, { onSuccess: () => router.replace('/staff' as Href) });
  };
  return (
    <Page title="Add staff" lead={<A to="/staff">Back to staff</A>}>
      <form className="form" onSubmit={save} noValidate>
        <fieldset>
          <legend>Who they are</legend>
          <Field label="Full name" name="full_name" error={send.error} value={name} onText={setName} autoComplete="off" />
          <Field label="Work mobile" hint="They sign in to the staff app with this number." name="phone_e164" error={send.error} type="tel" value={phone} onText={setPhone} autoComplete="off" />
        </fieldset>
        <fieldset><legend>Extra access</legend><AccessChecks desk={desk} admin={admin} onDesk={setDesk} onAdmin={setAdmin} /></fieldset>
        <Problem error={send.error} />
        <div className="row"><button className="btn" disabled={send.isPending}>{send.isPending ? 'Adding…' : 'Add staff member'}</button><A to="/staff" className="btn quiet">Cancel</A></div>
      </form>
    </Page>
  );
}
