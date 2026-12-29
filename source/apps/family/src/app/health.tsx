import { Body, clock, Empty, Line, Load, Row, Screen, Section, Tag, useGet, useSession, when, type Health } from '@sambhal/app-core';

export default function HealthScreen() {
  const { circle } = useSession();
  const zone = circle!.timezone;
  const q = useGet<Health>(`/circles/${circle!.id}/health`);
  return (
    <Screen refresh={q.refetch}>
      <Load q={q}>{(d) => (
        <>
          <Section title="Medicines today">
            {d.medicines_today.length ? d.medicines_today.map((m) => (
              <Row key={m.id} icon="medical" title={m.name} note={m.dose}>
                {m.doses.map((x) => (
                  <Line key={x.due_at} title={clock(x.due_at, zone)} note={x.label}
                    right={<Tag label={x.taken ? 'Taken' : x.logged ? 'Missed' : new Date(x.due_at) > new Date() ? 'Later' : 'Not logged'} tone={x.taken ? 'green' : x.logged ? 'red' : 'navy'} />} />
                ))}
              </Row>
            )) : <Empty>No regular medicines on file.</Empty>}
          </Section>
          <Section title="Coming up">
            {d.upcoming.length ? d.upcoming.map((a) => (
              <Row key={a.id} icon="calendar" title={a.title} note={when(a.scheduled_for, zone)}>
                <Body>{[a.clinician, a.facility, a.escort ? `${a.escort} goes along` : null, a.transport].filter(Boolean).join('. ')}</Body>
              </Row>
            )) : <Empty>No appointments booked.</Empty>}
          </Section>
          {d.last_visit ? <Section title="Last doctor visit"><Row icon="medkit" title={d.last_visit.title} note={when(d.last_visit.at, zone)}>{d.last_visit.summary ? <Body>{d.last_visit.summary}</Body> : null}</Row></Section> : null}
          {d.vitals ? (
            <Section title={`Readings, ${when(d.vitals.measured_at, zone)}`}>
              {([['Blood pressure', d.vitals.systolic && d.vitals.diastolic ? `${d.vitals.systolic}/${d.vitals.diastolic} mmHg` : null], ['Pulse', d.vitals.pulse && `${d.vitals.pulse} per minute`],
                ['Weight', d.vitals.weight_kg && `${d.vitals.weight_kg} kg`], ['Fasting sugar', d.vitals.fasting_sugar && `${d.vitals.fasting_sugar} mg/dL`]] as const)
                .filter(([, v]) => v).map(([k, v]) => <Row key={k} title={k} right={<Body>{v}</Body>} />)}
            </Section>
          ) : null}
        </>
      )}</Load>
    </Screen>
  );
}
