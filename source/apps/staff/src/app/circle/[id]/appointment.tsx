import { Button, Choice, Failed, Field, Screen, useSend, when } from '@sambhal/app-core';
import type { AppointmentKind } from '@sambhal/types';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { inIndia, parseDate, parseTime } from '../../../dates';

const KINDS: { value: AppointmentKind; label: string }[] = [
  { value: 'doctor', label: 'Doctor' }, { value: 'checkup', label: 'Check-up' }, { value: 'physio', label: 'Physio' }, { value: 'vaccination', label: 'Vaccination' }, { value: 'lab', label: 'Lab test' },
];

export default function NewAppointment() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const send = useSend();
  const [kind, setKind] = useState<AppointmentKind>('doctor');
  const [f, setF] = useState({ title: '', clinician: '', facility: '', transport: '', date: '', time: '' });
  const set = (k: keyof typeof f) => (t: string) => setF((o) => ({ ...o, [k]: t }));
  const d = parseDate(f.date);
  const t = parseTime(f.time);
  const at = d && t ? inIndia(d, t) : null;
  const past = Boolean(at && at < new Date());
  const extra = Object.fromEntries((['clinician', 'facility', 'transport'] as const).filter((k) => f[k].trim()).map((k) => [k, f[k].trim()]));
  return (
    <Screen footer={<Button label="Book appointment" busy={send.isPending} disabled={!at || past || f.title.trim().length < 3}
      onPress={() => send.mutate({ path: `/circles/${id}/appointments`, body: { kind, title: f.title.trim(), scheduled_for: at!.toISOString(), ...extra } }, { onSuccess: () => router.back() })} />}>
      <Choice label="Kind" value={kind} options={KINDS} onChange={setKind} />
      <Field label="Title" value={f.title} onChangeText={set('title')} maxLength={160} placeholder="Eye check-up" />
      <Field label="Date" value={f.date} onChangeText={set('date')} placeholder="31/12/2026" hint={f.date && !d ? 'Write it as day/month/year.' : undefined} />
      <Field label="Time, 24-hour" value={f.time} onChangeText={set('time')} placeholder="16:30"
        hint={f.time && !t ? 'Write it like 16:30.' : past ? 'That time has already passed.' : at ? `${when(at.toISOString(), 'Asia/Kolkata')}, India time` : undefined} />
      <Field label="Doctor (optional)" value={f.clinician} onChangeText={set('clinician')} maxLength={120} />
      <Field label="Hospital or clinic (optional)" value={f.facility} onChangeText={set('facility')} maxLength={160} />
      <Field label="Transport (optional)" value={f.transport} onChangeText={set('transport')} maxLength={120} />
      <Failed error={send.error} />
    </Screen>
  );
}
