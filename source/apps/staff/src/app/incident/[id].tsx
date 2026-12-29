import { Button, Failed, Field, IncidentView, Section, useSend, type IncidentDetail } from '@sambhal/app-core';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { INDIA } from '../../dates';

const STEPS = [['acknowledged', 'I have picked this up'], ['dispatched', 'Help is on the way'], ['reached', 'We are with them'], ['admitted', 'Admitted to hospital']] as const;

/** One obvious next step, because this is used by someone on a phone call. */
function Controls({ d }: { d: IncidentDetail }) {
  const send = useSend();
  const [note, setNote] = useState('');
  const [closing, setClosing] = useState<'resolved' | 'cancelled' | null>(null);
  if (d.incident.closed_at) return null;

  const done = new Set(d.timeline.map((e) => e.event));
  const last = STEPS.reduce((n, [e], i) => (done.has(e) ? i : n), -1);
  const next = STEPS[last + 1];
  const post = (event: string) => send.mutate(
    { path: `/incidents/${d.incident.id}/events`, body: { event, ...(note.trim() ? { detail: note.trim() } : {}) } },
    { onSuccess: () => { setNote(''); setClosing(null); } },
  );
  return (
    <Section title="Update the family" plain>
      <Field label="Note, sent with the update" value={note} onChangeText={setNote} multiline maxLength={1000} style={{ minHeight: 72 }}
        hint={closing === 'resolved' ? 'Say how it ended. The family reads this.' : undefined} />
      <Failed error={send.error} />
      {closing ? (
        <>
          <Button label={closing === 'resolved' ? 'Close: emergency over' : 'Close: raised by mistake'} busy={send.isPending} disabled={closing === 'resolved' && note.trim().length < 5} onPress={() => post(closing)} />
          <Button label="Go back" kind="quiet" onPress={() => setClosing(null)} />
        </>
      ) : (
        <>
          {next ? <Button big={next[0] === 'acknowledged'} label={next[1]} busy={send.isPending} onPress={() => post(next[0])} /> : null}
          {last === 0 ? <Button label="We are already with them" kind="quiet" disabled={send.isPending} onPress={() => post('reached')} /> : null}
          {last >= 0 ? <Button label="The emergency is over" kind="quiet" onPress={() => setClosing('resolved')} /> : null}
          <Button label="It was raised by mistake" kind="quiet" onPress={() => setClosing('cancelled')} />
        </>
      )}
    </Section>
  );
}

export default function StaffIncident() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <IncidentView id={id} zone={INDIA} actions={(d) => <Controls d={d} />} />;
}
