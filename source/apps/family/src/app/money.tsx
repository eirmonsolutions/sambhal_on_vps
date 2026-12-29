import { Body, date, Empty, Load, Row, Screen, Section, useGet, useSession, type Task } from '@sambhal/app-core';
import { TaskRow } from '../TaskRow';

type Finance = {
  bills: Task[]; banking: Task[]; pension_insurance: Task[];
  policies: { id: string; insurer: string; product: string; premium_due_on: string | null }[];
  scam_reports: { id: string; happened_on: string; summary: string; action_taken: string | null }[];
};

export default function Money() {
  const { circle } = useSession();
  const q = useGet<Finance>(`/circles/${circle!.id}/finance`);
  const group = (title: string, tasks: Task[]) => (
    <Section title={title}>{tasks.length ? tasks.map((t) => <TaskRow key={t.id} t={t} />) : <Empty>Nothing here right now.</Empty>}</Section>
  );
  return (
    <Screen refresh={q.refetch}>
      <Load q={q}>{(d) => (
        <>
          {group('Bills', d.bills)}
          {group('Banking', d.banking)}
          {group('Pension and insurance', d.pension_insurance)}
          <Section title="Policies">{d.policies.length ? d.policies.map((p) => <Row key={p.id} title={`${p.insurer}, ${p.product}`} note={p.premium_due_on ? `Premium due ${date(p.premium_due_on)}` : null} />) : <Empty>No policies on file.</Empty>}</Section>
          <Section title="Scam attempts stopped">{d.scam_reports.length ? d.scam_reports.map((x) => <Row key={x.id} icon="shield-checkmark" title={x.summary} note={date(x.happened_on)}>{x.action_taken ? <Body>{x.action_taken}</Body> : null}</Row>) : <Empty>None reported.</Empty>}</Section>
        </>
      )}</Load>
    </Screen>
  );
}
