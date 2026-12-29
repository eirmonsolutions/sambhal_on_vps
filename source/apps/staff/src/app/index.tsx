import { Body, Button, Empty, firstName, Load, Row, Screen, Section, space, Tag, Title, useGet, useSession, when, type Tone } from '@sambhal/app-core';
import { router } from 'expo-router';
import { View } from 'react-native';
import { INDIA } from '../dates';

type Live = { is_desk: boolean; incidents: { id: string; elder_name: string; city: string; address: string | null; opened_at: string; acknowledged_at: string | null }[] };
type Queue = { circles: { id: string; elder_name: string; city: string; open_tasks: number; needs_family: number; open_requests: number }[] };

export default function MyDay() {
  const { profile, signOut } = useSession();
  const live = useGet<Live>('/ops/incidents', { every: 10_000 });
  const queue = useGet<Queue>('/ops/my-circles', { every: 60_000 });
  return (
    <Screen safeTop refresh={() => Promise.all([live.refetch(), queue.refetch()])}>
      <View style={{ gap: space.xs }}>
        <Title>{live.data?.is_desk ? '24/7 desk' : `Hello, ${firstName(profile!.user.full_name)}`}</Title>
        <Body>{new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: INDIA }).format(new Date())}</Body>
      </View>
      <Load q={live}>{(d) => (
        <Section title="Emergencies">
          {d.incidents.length ? d.incidents.map((i) => (
            <Row key={i.id} icon="alert-circle" tone="red" title={i.elder_name} note={`${i.address ?? i.city}. Raised ${when(i.opened_at, INDIA)}`}
              right={<Tag label={i.acknowledged_at ? 'Being handled' : 'Pick up now'} tone={i.acknowledged_at ? 'marigold' : 'red'} />} onPress={() => router.push(`/incident/${i.id}`)} />
          )) : <Empty>None open. This list refreshes on its own.</Empty>}
        </Section>
      )}</Load>
      <Load q={queue}>{(d) => (
        <Section title="People in your care">
          {d.circles.length ? d.circles.map((c) => {
            const tags = ([[c.open_requests, c.open_requests === 1 ? 'request' : 'requests', 'marigold'], [c.open_tasks, c.open_tasks === 1 ? 'open task' : 'open tasks', 'navy'], [c.needs_family, 'waiting on family', 'navy']] as [number, string, Tone][]).filter(([n]) => n);
            return (
              <Row key={c.id} icon="person" title={c.elder_name} note={c.city} onPress={() => router.push(`/circle/${c.id}`)}>
                {tags.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{tags.map(([n, l, t]) => <Tag key={l} label={`${n} ${l}`} tone={t} />)}</View> : null}
              </Row>
            );
          }) : <Empty>No one is assigned to you yet. The office assigns families to coordinators.</Empty>}
        </Section>
      )}</Load>
      <Button label="Sign out" kind="quiet" onPress={() => { void signOut(); }} />
    </Screen>
  );
}
