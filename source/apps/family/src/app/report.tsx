import { Body, Choice, Empty, Load, month, Row, Screen, Section, Title, useGet, useSession } from '@sambhal/app-core';
import { useState } from 'react';

type Months = { months: { month: string; published_at: string | null }[] };
type Report = { month: string; narrative: string | null; recommendations: string[]; stats: Record<string, number | null> };
const STATS: [string, string][] = [['visits', 'Visits'], ['calls', 'Check-in calls'], ['doctor_visits', 'Doctor visits'], ['video_calls', 'Video calls'], ['tasks_done', 'Tasks finished'], ['emergencies', 'Emergencies']];

export default function ReportScreen() {
  const { circle } = useSession();
  const months = useGet<Months>(`/circles/${circle!.id}/reports`);
  const ready = months.data?.months.filter((m) => m.published_at) ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const current = picked ?? ready[0]?.month ?? null;
  const q = useGet<Report>(current ? `/circles/${circle!.id}/reports/${current.slice(0, 7)}` : null);
  return (
    <Screen refresh={q.refetch}>
      <Load q={months}>{() => (current ? (
        <>
          {ready.length > 1 ? <Choice label="Month" value={current} options={ready.map((m) => ({ value: m.month, label: month(m.month) }))} onChange={setPicked} /> : null}
          <Load q={q}>{(r) => (
            <>
              <Title>{month(r.month)}</Title>
              {r.narrative ? <Body>{r.narrative}</Body> : null}
              <Section title="The month in numbers">{STATS.filter(([k]) => r.stats[k] != null).map(([k, label]) => <Row key={k} title={label} right={<Body>{r.stats[k]}</Body>} />)}</Section>
              {r.recommendations.length ? <Section title="What we suggest">{r.recommendations.map((x) => <Row key={x} icon="arrow-forward-circle" title={x} />)}</Section> : null}
            </>
          )}</Load>
        </>
      ) : <Section><Empty>Your first report arrives at the start of next month.</Empty></Section>)}</Load>
    </Screen>
  );
}
