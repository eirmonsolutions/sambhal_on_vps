import { date, Empty, Load, Row, Screen, Section, Tag, useGet, useSession, when, words, type Task } from '@sambhal/app-core';
import { TaskRow } from '../TaskRow';

type Safety = {
  audit: { scored_on: string; score: number; findings: { item: string; done: boolean; note?: string }[]; next_due_on: string | null } | null;
  devices: { id: string; label: string; status: string; battery_pct: number | null; last_tested_at: string | null }[];
  repairs: Task[];
};

export default function SafetyScreen() {
  const { circle } = useSession();
  const q = useGet<Safety>(`/circles/${circle!.id}/safety`);
  return (
    <Screen refresh={q.refetch}>
      <Load q={q}>{(d) => (
        <>
          <Section title="Repairs and fittings">{d.repairs.length ? d.repairs.map((t) => <TaskRow key={t.id} t={t} />) : <Empty>No repairs open.</Empty>}</Section>
          {d.audit ? (
            <Section title={`Safety audit: ${d.audit.score} out of 10`}>
              <Row title={`Checked ${date(d.audit.scored_on)}`} note={d.audit.next_due_on ? `Next one due ${date(d.audit.next_due_on)}` : null} />
              {d.audit.findings.map((f) => <Row key={f.item} icon={f.done ? 'checkmark-circle' : 'time'} title={f.item} note={f.note} />)}
            </Section>
          ) : null}
          <Section title="Alarms and cameras">
            {d.devices.length ? d.devices.map((x) => (
              <Row key={x.id} title={x.label} right={<Tag label={x.status === 'ok' ? 'Working' : words(x.status)} tone={x.status === 'ok' ? 'green' : 'red'} />}
                note={[x.battery_pct !== null ? `Battery ${x.battery_pct}%` : null, x.last_tested_at ? `tested ${when(x.last_tested_at, circle!.timezone)}` : null].filter(Boolean).join(', ')} />
            )) : <Empty>No devices installed.</Empty>}
          </Section>
        </>
      )}</Load>
    </Screen>
  );
}
