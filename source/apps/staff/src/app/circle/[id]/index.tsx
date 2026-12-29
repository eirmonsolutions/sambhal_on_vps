import {
  Body, Button, clock, date, Empty, Failed, Field, Line, Load, Row, Screen, Section, space, Tag, useGet, useSend, useSession, when, words,
  type Appointment, type CareRequest, type Dose, type Health, type Task,
} from '@sambhal/app-core';
import type { RequestStatus, TaskStatus } from '@sambhal/types';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

const pair = { flexDirection: 'row', flexWrap: 'wrap', gap: space.s } as const;
const AREA: Record<string, string> = { finance: 'Money', mobility: 'Travel', companionship: 'Companionship', emergency: 'Hospital', safety: 'Home', addon: 'Other' };
const NEXT: Partial<Record<TaskStatus | RequestStatus, [string, string]>> = {
  open: ['in_progress', 'Start'], scheduled: ['in_progress', 'Start'], received: ['assigned', 'Take it on'], assigned: ['in_progress', 'Start'],
};

/** Shared by tasks and requests: move it along, ask the family, or finish with a note they will read. */
function Work({ path, title, note, status }: { path: string; title: string; note: string; status: TaskStatus | RequestStatus }) {
  const send = useSend();
  const [closing, setClosing] = useState<'done' | 'needs_family' | null>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const over = status === 'done' || status === 'cancelled';
  const set = (to: string) => send.mutate({ path, method: 'PATCH', body: { status: to, ...(text.trim() ? { note: text.trim() } : {}) } }, { onSuccess: () => { setClosing(null); setText(''); } });
  const next = NEXT[status];
  return (
    <Row title={title} note={note} {...(over ? {} : { open, onPress: () => setOpen(!open) })} right={<Tag label={status === 'needs_family' ? 'With family' : words(status)} tone={status === 'done' ? 'green' : status === 'needs_family' ? 'marigold' : 'navy'} />}>
      <Failed error={send.error} />
      {over ? null : closing ? (
        <View style={{ gap: space.s }}>
          <Field label={closing === 'done' ? 'What was done? The family reads this.' : 'What do you need from the family?'} value={text} onChangeText={setText} multiline maxLength={500} style={{ minHeight: 72 }} />
          <View style={pair}>
            <Button label={closing === 'done' ? 'Finish' : 'Ask the family'} busy={send.isPending} disabled={text.trim().length < 3} onPress={() => set(closing)} />
            <Button label="Back" kind="quiet" onPress={() => setClosing(null)} />
          </View>
        </View>
      ) : (
        <View style={pair}>
          {next ? <Button label={next[1]} busy={send.isPending} onPress={() => set(next[0])} /> : null}
          <Button label="Done" kind="quiet" onPress={() => setClosing('done')} />
          {status === 'needs_family' ? null : <Button label="Ask family" kind="quiet" onPress={() => setClosing('needs_family')} />}
        </View>
      )}
    </Row>
  );
}

function DoseRow({ medId, d, zone }: { medId: string; d: Dose; zone?: string }) {
  const send = useSend();
  const log = (taken: boolean) => send.mutate({ path: `/medications/${medId}/logs`, body: { due_at: d.due_at, taken } });
  return (
    <Line title={clock(d.due_at, zone)} note={d.label} right={d.logged ? <Tag label={d.taken ? 'Taken' : 'Missed'} tone={d.taken ? 'green' : 'red'} /> : null}>
      <Failed error={send.error} />
      {d.logged ? <View style={pair}><Button label={d.taken ? 'Change to missed' : 'Change to taken'} kind="quiet" busy={send.isPending} onPress={() => log(!d.taken)} /></View> : (
        <View style={pair}>
          <Button label="Taken" busy={send.isPending} onPress={() => log(true)} />
          <Button label="Missed" kind="quiet" disabled={send.isPending} onPress={() => log(false)} />
        </View>
      )}
    </Line>
  );
}

function AppointmentRow({ a, zone, late }: { a: Appointment; zone?: string; late?: boolean }) {
  const send = useSend();
  const [open, setOpen] = useState(false);
  const [summary, setSummary] = useState('');
  return (
    <Row icon="calendar" title={a.title} note={when(a.scheduled_for, zone)} right={late ? <Tag label="Needs summary" tone="marigold" /> : null}>
      {[a.clinician, a.facility, a.transport].some(Boolean) ? <Body>{[a.clinician, a.facility, a.transport].filter(Boolean).join('. ')}</Body> : null}
      {open ? (
        <View style={{ gap: space.s }}>
          <Field label="What did the doctor say? The family reads this." value={summary} onChangeText={setSummary} multiline maxLength={4000} />
          <Failed error={send.error} />
          <View style={pair}>
            <Button label="Send summary" busy={send.isPending} disabled={summary.trim().length < 5} onPress={() => send.mutate({ path: `/appointments/${a.id}/complete`, body: { summary: summary.trim() } })} />
            <Button label="Back" kind="quiet" onPress={() => setOpen(false)} />
          </View>
        </View>
      ) : late || new Date(a.scheduled_for) <= new Date() ? <Button label="Write the summary" kind="quiet" onPress={() => setOpen(true)} /> : null}
    </Row>
  );
}

export default function CircleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const circle = useSession().profile?.circles.find((c) => c.id === id);
  const zone = circle?.timezone;
  const requests = useGet<{ items: CareRequest[] }>(`/circles/${id}/requests`, { every: 60_000 });
  const tasks = useGet<{ items: Task[] }>(`/circles/${id}/tasks`);
  const health = useGet<Health>(`/circles/${id}/health`);
  const go = (page: string) => router.push(`/circle/${id}/${page}`);
  return (
    <Screen refresh={() => Promise.all([requests.refetch(), tasks.refetch(), health.refetch()])}
      footer={<Button label="Log a visit or call" icon="create" onPress={() => go('log')} />}>
      <Stack.Screen options={{ title: circle?.elder_name ?? 'Family' }} />
      <Section>
        <Row icon="chatbubbles" title="Messages with the family" onPress={() => go('thread')} />
        <Row icon="fitness" title="Record readings" note="Blood pressure, sugar, weight" onPress={() => go('vitals')} />
        <Row icon="document-text" title="Write the monthly report" onPress={() => go('report')} />
      </Section>
      <Load q={requests}>{(d) => (
        <Section title="Asked for by the family">
          {d.items.length ? d.items.map((r) => <Work key={r.id} path={`/requests/${r.id}`} title={r.body} status={r.status} note={[r.urgency === 'normal' ? null : words(r.urgency), words(r.category), r.raised_by, when(r.created_at, zone)].filter(Boolean).join(', ')} />) : <Empty>No open requests.</Empty>}
        </Section>
      )}</Load>
      <Load q={health}>{(d) => (
        <>
          <Section title="Medicines today">
            {d.medicines_today.length ? d.medicines_today.map((m) => <Row key={m.id} icon="medical" title={m.name} note={m.dose}>{m.doses.map((x) => <DoseRow key={x.due_at} medId={m.id} d={x} zone={zone} />)}</Row>) : <Empty>No regular medicines on file.</Empty>}
          </Section>
          <Section title="Appointments" action={<Button label="Add" kind="quiet" icon="add" onPress={() => go('appointment')} />}>
            {d.awaiting_summary.map((a) => <AppointmentRow key={a.id} a={a} zone={zone} late />)}
            {d.upcoming.length ? d.upcoming.map((a) => <AppointmentRow key={a.id} a={a} zone={zone} />) : d.awaiting_summary.length ? null : <Empty>None booked.</Empty>}
          </Section>
        </>
      )}</Load>
      <Load q={tasks}>{(d) => (
        <Section title="Tasks" action={<Button label="Add" kind="quiet" icon="add" onPress={() => go('task')} />}>
          {d.items.length ? d.items.map((t) => <Work key={t.id} path={`/tasks/${t.id}`} title={t.title} status={t.status} note={[AREA[t.area] ?? words(t.area), t.due_on ? `due ${date(t.due_on)}` : null].filter(Boolean).join(', ')} />) : <Empty>Nothing on the list.</Empty>}
        </Section>
      )}</Load>
    </Screen>
  );
}
