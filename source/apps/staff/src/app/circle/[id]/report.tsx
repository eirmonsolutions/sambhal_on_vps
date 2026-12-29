import { Button, Choice, Failed, Field, month as monthName, Notice, Screen, Soft, useSend } from '@sambhal/app-core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

const monthBack = (n: number) => {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()).split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1 - n, 1)).toISOString().slice(0, 7);
};
const MONTHS = [monthBack(1), monthBack(0)].map((value) => ({ value, label: monthName(value) }));

export default function WriteReport() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const send = useSend();
  const [month, setMonth] = useState(MONTHS[0]!.value);
  const [narrative, setNarrative] = useState('');
  const [advice, setAdvice] = useState('');
  const [sure, setSure] = useState(false);
  const recommendations = advice.split('\n').map((x) => x.trim()).filter(Boolean);
  const ready = narrative.trim().length >= 20 && recommendations.length <= 10 && recommendations.every((x) => x.length <= 400);
  if (send.isSuccess) return <Screen><Notice tone="green">{`${monthName(month)} report published. The family can read it now.`}</Notice></Screen>;
  return (
    <Screen>
      <Choice label="Month" value={month} options={MONTHS} onChange={(v) => { setMonth(v); setSure(false); }} />
      <Field label="How was the month?" value={narrative} onChangeText={setNarrative} multiline maxLength={8000} style={{ minHeight: 200 }} hint="Visits, calls and doses are counted for you. Write what the numbers do not say." />
      <Field label="Suggestions, one per line" value={advice} onChangeText={setAdvice} multiline hint="Up to ten." />
      <Failed error={send.error} />
      {sure ? (
        <>
          <Soft>A published report cannot be changed.</Soft>
          <Button label={`Publish ${monthName(month)}`} busy={send.isPending} onPress={() => send.mutate({ path: `/circles/${id}/reports/${month}/publish`, body: { narrative: narrative.trim(), recommendations } })} />
          <Button label="Keep editing" kind="quiet" onPress={() => setSure(false)} />
        </>
      ) : <Button label="Publish to the family" disabled={!ready} onPress={() => setSure(true)} />}
    </Screen>
  );
}
