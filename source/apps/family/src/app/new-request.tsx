import { Button, Choice, Failed, Field, Screen, Soft, useSend, useSession, space } from '@sambhal/app-core';
import type { RequestCategory, Urgency } from '@sambhal/types';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

const KINDS: { value: RequestCategory; label: string }[] = [
  { value: 'doctor', label: 'Doctor' }, { value: 'paperwork', label: 'Paperwork' }, { value: 'repair', label: 'Repair' },
  { value: 'companion', label: 'Companion' }, { value: 'errand', label: 'Errand' }, { value: 'addon', label: 'Something else' },
];
const SPEED: { value: Urgency; label: string }[] = [{ value: 'normal', label: 'When you can' }, { value: 'soon', label: 'This week' }, { value: 'urgent', label: 'Urgent' }];

export default function NewRequest() {
  const { circle } = useSession();
  const send = useSend();
  const [category, setCategory] = useState<RequestCategory | null>(null);
  const [urgency, setUrgency] = useState<Urgency>('normal');
  const [body, setBody] = useState('');
  return (
    <Screen>
      <View style={{ gap: space.xl }}>
        <Choice label="What is it about?" value={category} options={KINDS} onChange={setCategory} />
        <Field label="What do you need?" value={body} onChangeText={setBody} multiline maxLength={2000} placeholder="Papa's eye check-up is overdue. Can someone take him this week?" />
        <Choice label="How soon?" value={urgency} options={SPEED} onChange={setUrgency} />
        {urgency === 'urgent' ? <Soft>If someone is hurt or unwell right now, use Emergency help on the home screen instead.</Soft> : null}
        <Failed error={send.error} />
        <Button label="Send request" busy={send.isPending} disabled={!category || body.trim().length < 3}
          onPress={() => send.mutate({ path: `/circles/${circle!.id}/requests`, body: { category, urgency, body: body.trim() } }, { onSuccess: () => router.replace('/requests') })} />
      </View>
    </Screen>
  );
}
