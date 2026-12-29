import { Button, Failed, Field, Screen, useSend } from '@sambhal/app-core';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

// Limits match CreateVitalsBody in @sambhal/types.
const FIELDS = [
  ['systolic', 'Blood pressure, upper', 50, 300], ['diastolic', 'Blood pressure, lower', 30, 200], ['pulse', 'Pulse per minute', 20, 220],
  ['fasting_sugar', 'Fasting sugar, mg/dL', 30, 600], ['weight_kg', 'Weight, kg', 10, 250],
] as const;

export default function VitalsForm() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const send = useSend();
  const [v, setV] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const filled = FIELDS.filter(([k]) => v[k]?.trim());
  const bad = filled.find(([k, , min, max]) => { const n = Number(v[k]); return !(n >= min && n <= max) || (k !== 'weight_kg' && !Number.isInteger(n)); });
  const halfBp = Boolean(v.systolic?.trim()) !== Boolean(v.diastolic?.trim());
  const problem = bad ? new Error(`Check "${bad[1]}". It should be between ${bad[2]} and ${bad[3]}.`) : null;
  return (
    <Screen footer={<Button label="Save readings" busy={send.isPending} disabled={!filled.length || Boolean(bad) || halfBp}
      onPress={() => send.mutate({ path: `/circles/${id}/vitals`, body: { ...Object.fromEntries(filled.map(([k]) => [k, Number(v[k])])), ...(note.trim() ? { note: note.trim() } : {}) } }, { onSuccess: () => router.back() })} />}>
      {FIELDS.map(([k, label]) => <Field key={k} label={label} value={v[k] ?? ''} onChangeText={(t) => setV((o) => ({ ...o, [k]: t }))} keyboardType="decimal-pad"
        hint={k === 'diastolic' && halfBp ? 'Enter both blood pressure numbers.' : undefined} />)}
      <Field label="Note" value={note} onChangeText={setNote} multiline maxLength={1000} />
      <Failed error={problem ?? send.error} />
    </Screen>
  );
}
