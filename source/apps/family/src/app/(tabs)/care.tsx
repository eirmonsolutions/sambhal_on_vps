import { Load, Row, Screen, Section, Tag, useGet, useSession, type IconName } from '@sambhal/app-core';
import type { ServiceArea } from '@sambhal/types';
import { router, type Href } from 'expo-router';
import { View } from 'react-native';

type Areas = { areas: { area: ServiceArea; title: string; items: string[]; status: string }[] };
const GO: Record<ServiceArea, [IconName, Href]> = {
  finance: ['wallet', '/money'], mobility: ['car', '/health'], emergency: ['medkit', '/emergency'],
  companionship: ['people', '/updates'], safety: ['shield-checkmark', '/safety'], addon: ['add-circle', '/new-request'],
};

export default function Care() {
  const { circle } = useSession();
  const q = useGet<Areas>(`/circles/${circle!.id}/services`);
  return (
    <Screen refresh={q.refetch}>
      <Load q={q}>{(d) => (
        <Section title={`How we look after ${circle!.elder_name}`}>
          {d.areas.map((a) => (
            <Row key={a.area} icon={GO[a.area][0]} title={a.title} note={a.items.join(', ')} onPress={() => router.push(GO[a.area][1])}>
              {a.status === 'Nothing pending' ? null : <View style={{ paddingLeft: 36, alignItems: 'flex-start' }}><Tag label={a.status} tone={a.status.includes('waiting') ? 'marigold' : 'navy'} /></View>}
            </Row>
          ))}
        </Section>
      )}</Load>
      <Section>
        <Row icon="fitness" title="Health" note="Appointments, medicines and readings" onPress={() => router.push('/health')} />
        <Row icon="list" title="Your requests" onPress={() => router.push('/requests')} />
      </Section>
    </Screen>
  );
}
