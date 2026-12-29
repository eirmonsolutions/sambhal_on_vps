import { useGet, useSend } from '@sambhal/app-core';
import { useRouter, type Href } from 'expo-router';
import { useState, type FormEvent } from 'react';
import { cleanPhone, CURRENCIES, guessZone, ZONES, type StaffRow } from '../../data';
import { A, Field, Page, Problem, Select } from '../../ui';

type Plans = { items: { code: string; name: string; monthly_inr: number | null }[] };

export default function NewFamily() {
  const router = useRouter();
  const staff = useGet<{ items: StaffRow[] }>('/admin/staff').data?.items.filter((s) => !s.disabled_at) ?? [];
  const plans = useGet<Plans>('/admin/plans').data?.items ?? [];
  const send = useSend<{ id: string }>();
  const [v, setV] = useState({ elder: '', dob: '', city: '', address: '', elderPhone: '', locale: 'pa', owner: '', phone: '', relationship: '', timezone: 'Asia/Kolkata', coordinator: '', plan: '', ccy: 'INR' });
  const set = (k: keyof typeof v) => (value: string) => setV((now) => ({ ...now, [k]: value }));
  const e = send.error;

  const save = (ev: FormEvent) => {
    ev.preventDefault();
    send.mutate({
      path: '/admin/families',
      body: {
        elder: { full_name: v.elder, dob: v.dob || null, city: v.city, address: v.address || null, phone_e164: cleanPhone(v.elderPhone) || null, locale: v.locale },
        owner: { full_name: v.owner, phone_e164: cleanPhone(v.phone), relationship: v.relationship || null, timezone: v.timezone },
        coordinator_id: v.coordinator || null, plan_code: v.plan || null, billing_ccy: v.ccy,
      },
    }, { onSuccess: (r) => router.replace(`/families/${r.id}?added=1` as Href) });
  };

  return (
    <Page title="Add a family" lead={<A to="/families">Back to families</A>}>
      <form className="form" onSubmit={save} noValidate>
        <fieldset>
          <legend>The parent we care for</legend>
          <Field label="Full name" name="elder.full_name" error={e} value={v.elder} onText={set('elder')} autoComplete="off" />
          <Field label="Date of birth" hint="Optional." name="elder.dob" error={e} type="date" value={v.dob} onText={set('dob')} />
          <Field label="City" name="elder.city" error={e} value={v.city} onText={set('city')} autoComplete="off" />
          <Field label="Home address" hint="Optional. Helps the desk in an emergency." name="elder.address" error={e} value={v.address} onText={set('address')} autoComplete="off" />
          <Field label="Their mobile" hint="Only if they will use the app themselves." name="elder.phone_e164" error={e} type="tel" value={v.elderPhone} onText={set('elderPhone')} placeholder="+91 98765 43210" autoComplete="off" />
          <Select label="Their language" value={v.locale} onPick={set('locale')} options={[['pa', 'Punjabi'], ['hi', 'Hindi'], ['en', 'English']]} />
        </fieldset>
        <fieldset>
          <legend>Main family contact</legend>
          <Field label="Full name" name="owner.full_name" error={e} value={v.owner} onText={set('owner')} autoComplete="off" />
          <Field label="Relationship" hint="For example, daughter." name="owner.relationship" error={e} value={v.relationship} onText={set('relationship')} autoComplete="off" />
          <Field label="Mobile number" hint="With the country code. They sign in with this number." name="owner.phone_e164" error={e} type="tel" value={v.phone}
            onText={(phone) => setV((now) => ({ ...now, phone, timezone: guessZone(phone) ?? now.timezone }))} placeholder="+61 400 111 222" autoComplete="off" />
          <Select label="Where they live" hint="Sets the times they see in the app." value={v.timezone} onPick={set('timezone')} options={ZONES} />
        </fieldset>
        <fieldset>
          <legend>Care</legend>
          <Select wide label="Coordinator" hint="You can assign one later." value={v.coordinator} onPick={set('coordinator')}
            options={[['', 'Not yet'], ...staff.map((s): [string, string] => [s.id, `${s.full_name} (${s.families.length} ${s.families.length === 1 ? 'family' : 'families'})`])]} />
          <Select label="Plan" value={v.plan} onPick={set('plan')} options={[['', 'No plan yet'], ...plans.map((p): [string, string] => [p.code, p.monthly_inr ? `${p.name}, ₹${p.monthly_inr.toLocaleString('en-IN')} a month` : `${p.name}, price on request`])]} />
          <Select label="Billed in" value={v.ccy} onPick={set('ccy')} options={CURRENCIES} />
        </fieldset>
        <Problem error={e} />
        <div className="row"><button className="btn" disabled={send.isPending}>{send.isPending ? 'Adding…' : 'Add family'}</button><A to="/families" className="btn quiet">Cancel</A></div>
      </form>
    </Page>
  );
}
