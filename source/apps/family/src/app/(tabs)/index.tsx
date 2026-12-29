import {
  Body, Button, clock, dial, Load, month, Row, Screen, Section, Tag, Title, useGet, useSession, when, words, space,
  type LiveRef, type Update,
} from '@sambhal/app-core';
import { router } from 'expo-router';
import { View } from 'react-native';
import { UpdateRow } from '../../UpdateRow';

type Home = {
  circle: { elder_name: string; age: number | null; city: string; timezone: string; local_time: string };
  last_contact: { kind: string; at: string } | null;
  today: {
    check_in: { status: 'done' | 'pending'; at: string | null };
    next_visit: { at: string; title: string } | null;
    next_appointment: { at: string; title: string; escort: string | null } | null;
    medicines: { due: number; taken: number };
  };
  coordinator: { name: string; phone: string } | null;
  incident: LiveRef; updates: Update[]; open_requests: number; unread_messages: number;
  report: { month: string } | null;
};

export default function HomeScreen() {
  const { circle } = useSession();
  const q = useGet<Home>(`/circles/${circle!.id}/home`, { every: 30_000 });
  const zone = circle!.timezone;
  return (
    <Screen safeTop refresh={q.refetch} footer={
      <Button label="Emergency help" icon="alert-circle" kind="danger" onPress={() => router.push('/emergency')} />
    }>
      <Load q={q}>{(h) => (
        <>
          <View style={{ gap: space.xs, alignItems: 'flex-start' }}>
            <Title>{h.circle.elder_name}</Title>
            <Body>{`${clock(h.circle.local_time, zone)} in ${h.circle.city}`}</Body>
            <Body>{h.last_contact ? `Last ${words(h.last_contact.kind).toLowerCase()} with Sambhal: ${when(h.last_contact.at, zone)}` : 'No contact logged yet'}</Body>
          </View>
          {h.incident ? (
            <Section><Row icon="alert-circle" tone="red" title="An emergency is open" note="Tap to follow it live" onPress={() => router.push(`/incident/${h.incident!.id}`)} /></Section>
          ) : null}
          <Section title="Today">
            <Row icon="call" title="Check-in call" note={h.today.check_in.at ? `Done at ${clock(h.today.check_in.at, zone)}` : 'Not logged yet today'}
              right={<Tag label={h.today.check_in.status === 'done' ? 'Done' : 'Pending'} tone={h.today.check_in.status === 'done' ? 'green' : 'marigold'} />} />
            <Row icon="medical" title="Medicines" note={h.today.medicines.due ? `${h.today.medicines.taken} of ${h.today.medicines.due} logged doses taken` : 'No doses logged yet today'} onPress={() => router.push('/health')} />
            {h.today.next_visit ? <Row icon="walk" title={h.today.next_visit.title} note={clock(h.today.next_visit.at, zone)} /> : null}
            {h.today.next_appointment ? (
              <Row icon="calendar" title={h.today.next_appointment.title} onPress={() => router.push('/health')}
                note={[when(h.today.next_appointment.at, zone), h.today.next_appointment.escort ? `with ${h.today.next_appointment.escort}` : null].filter(Boolean).join(', ')} />
            ) : null}
          </Section>
          <Section title="Your coordinator">
            {h.coordinator ? <Row icon="person-circle" title={h.coordinator.name}
              note={h.unread_messages ? `${h.unread_messages} unread message${h.unread_messages === 1 ? '' : 's'}` : 'Message or call any time'}
              onPress={() => router.navigate('/messages')} /> : <Row title="Being assigned" note="We will introduce your coordinator soon." />}
            {h.coordinator ? <Row icon="call" title={`Call ${h.coordinator.name}`} onPress={() => { void dial(h.coordinator!.phone); }} /> : null}
            <Row icon="add-circle" title="Ask for something" note={h.open_requests ? `${h.open_requests} open` : 'A doctor, a repair, an errand'} onPress={() => router.push('/new-request')} />
          </Section>
          <Section title="Latest updates">
            {h.updates.length ? h.updates.map((u) => <UpdateRow key={u.id} u={u} zone={zone} />) : <Row title="Nothing yet" note="Visits and calls appear here as they happen." />}
          </Section>
          {h.report ? <Section><Row icon="document-text" title={`${month(h.report.month)} report`} note="How the month went" onPress={() => router.push('/report')} /></Section> : null}
        </>
      )}</Load>
    </Screen>
  );
}
