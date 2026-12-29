import type { ReactNode } from 'react';
import { View } from 'react-native';
import { HELPLINE } from './api';
import { useGet } from './hooks';
import { clock, words, when } from './format';
import { space } from './theme';
import { Body, Button, dial, Empty, Load, Row, Screen, Section, Tag, Title, type IconName, type Tone } from './ui';
import type { IncidentDetail } from './types';

const STATUS: Record<string, [string, Tone]> = {
  open: ['Getting help', 'red'], on_site: ['With them now', 'marigold'], hospital: ['In hospital', 'marigold'],
  resolved: ['Resolved', 'green'], cancelled: ['Cancelled', 'navy'],
};
const EVENT: Record<string, [string, IconName]> = {
  opened: ['Alarm raised', 'alert-circle'], acknowledged: ['Sambhal picked up', 'call'], called: ['Called', 'call'],
  dispatched: ['Help is on the way', 'car'], reached: ['Our coordinator reached them', 'person'],
  admitted: ['Admitted to hospital', 'medkit'], family_notified: ['Family told', 'notifications'],
  escalated: ['Escalated', 'arrow-up-circle'], resolved: ['Emergency over', 'checkmark-circle'], cancelled: ['Alarm cancelled', 'close-circle'],
};

/** A live incident, refreshed every five seconds. Staff pass their controls in as `actions`. */
export function IncidentView({ id, actions, zone }: { id: string; actions?: (d: IncidentDetail) => ReactNode; zone?: string }) {
  const q = useGet<IncidentDetail>(`/incidents/${id}`, { every: 5_000 });
  return (
    <Screen refresh={q.refetch}>
      <Load q={q}>{(d) => {
        const [label, tone] = STATUS[d.incident.status] ?? [words(d.incident.status), 'navy' as Tone];
        const over = Boolean(d.incident.closed_at);
        return (
          <>
            <View style={{ gap: space.s, alignItems: 'flex-start' }}>
              <Tag label={label} tone={tone} />
              <Title>{over ? 'This emergency is closed' : d.incident.acknowledged_at ? 'Sambhal is handling this' : 'Waiting for the desk to pick up'}</Title>
              <Body>{`Raised ${when(d.incident.opened_at, zone)}`}</Body>
              {d.incident.outcome ? <Body>{d.incident.outcome}</Body> : null}
            </View>
            {over ? null : <Button label="Call the 24/7 desk" icon="call" kind="danger" onPress={() => { void dial(HELPLINE); }} />}
            {actions?.(d)}
            <Section title="What has happened">
              {[...d.timeline].reverse().map((e) => {
                const [name, icon] = EVENT[e.event] ?? [words(e.event), 'ellipse' as IconName];
                return <Row key={e.id} icon={icon} title={name} note={[clock(e.at, zone), e.detail].filter(Boolean).join(', ')} />;
              })}
            </Section>
            <Section title="People to call">
              {d.contacts.length ? d.contacts.map((c) => <Row key={c.id} icon="call" title={c.name} note={c.role} onPress={() => { void dial(c.phone); }} />)
                : <Empty>No contacts saved for this circle.</Empty>}
            </Section>
            {d.tieups.length ? (
              <Section title="Nearest hospitals">
                {d.tieups.map((h) => (
                  <Row key={h.id} icon="medkit" title={h.name}
                    note={[h.speciality, h.eta_minutes ? `${h.eta_minutes} min away` : null].filter(Boolean).join(', ')}
                    onPress={h.phone ? () => { void dial(h.phone!); } : undefined} />
                ))}
              </Section>
            ) : null}
          </>
        );
      }}</Load>
    </Screen>
  );
}
