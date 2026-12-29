import { Button, Choice, Failed, Field, Screen, useSend } from '@sambhal/app-core';
import type { ServiceArea } from '@sambhal/types';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { parseDate } from '../../../dates';

const AREAS: { value: ServiceArea; label: string }[] = [
  { value: 'finance', label: 'Money and paperwork' }, { value: 'mobility', label: 'Travel and errands' }, { value: 'safety', label: 'Home and repairs' },
  { value: 'companionship', label: 'Companionship' }, { value: 'emergency', label: 'Hospital' }, { value: 'addon', label: 'Other' },
];
// The kind decides which family screen shows it, so finance needs a real one.
const MONEY = [{ value: 'bill', label: 'Bill' }, { value: 'bank', label: 'Bank' }, { value: 'insurance_premium', label: 'Insurance' }] as const;

export default function NewTask() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const send = useSend();
  const [area, setArea] = useState<ServiceArea | null>(null);
  const [money, setMoney] = useState<(typeof MONEY)[number]['value']>('bill');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [due, setDue] = useState('');
  const due_on = parseDate(due);
  const badDue = Boolean(due.trim()) && !due_on;
  return (
    <Screen footer={<Button label="Add task" busy={send.isPending} disabled={!area || title.trim().length < 3 || badDue}
      onPress={() => send.mutate({ path: `/circles/${id}/tasks`, body: { area, kind: area === 'finance' ? money : area === 'safety' ? 'repair' : 'general', title: title.trim(), ...(detail.trim() ? { detail: detail.trim() } : {}), ...(due_on ? { due_on } : {}) } }, { onSuccess: () => router.back() })} />}>
      <Choice label="Area" value={area} options={AREAS} onChange={setArea} />
      {area === 'finance' ? <Choice label="Kind" value={money} options={MONEY} onChange={setMoney} /> : null}
      <Field label="What needs doing?" value={title} onChangeText={setTitle} maxLength={160} />
      <Field label="Details" value={detail} onChangeText={setDetail} multiline maxLength={2000} />
      <Field label="Due date (optional)" value={due} onChangeText={setDue} placeholder="31/12/2026" hint={badDue ? 'Write it as day/month/year.' : undefined} />
      <Failed error={send.error} />
    </Screen>
  );
}
