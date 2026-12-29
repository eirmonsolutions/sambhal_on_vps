import { Body, Button, Load, Row, Screen, Section, Tag, useGet, useSession, when, words, type CareRequest } from '@sambhal/app-core';
import { router } from 'expo-router';

export default function Requests() {
  const { circle } = useSession();
  const q = useGet<{ items: CareRequest[] }>(`/circles/${circle!.id}/requests?include=all`);
  return (
    <Screen refresh={q.refetch} footer={<Button label="Ask for something" icon="add" onPress={() => router.push('/new-request')} />}>
      <Load q={q}>{(d) => (
        <Section>
          {d.items.length ? d.items.map((r) => (
            <Row key={r.id} title={r.body} note={`${words(r.category)}, asked by ${r.raised_by}, ${when(r.created_at)}`}
              right={<Tag label={r.status === 'needs_family' ? 'Needs you' : words(r.status)} tone={r.status === 'done' ? 'green' : r.status === 'needs_family' ? 'marigold' : 'navy'} />}>
              {r.latest_note ? <Body>{r.latest_note}</Body> : null}
              {r.status === 'needs_family' ? <Button label="Answer in messages" icon="chatbubbles" kind="quiet" onPress={() => router.push('/messages')} /> : null}
            </Row>
          )) : <Row title="No requests yet" note="Ask for a doctor visit, a repair, paperwork or an errand and follow it here." />}
        </Section>
      )}</Load>
    </Screen>
  );
}
