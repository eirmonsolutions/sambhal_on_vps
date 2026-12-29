import { Body, date, Empty, inr, Load, Row, Screen, Section, Tag, useGet, useSession, words } from '@sambhal/app-core';

type Plan = { code: string; name: string; monthly_inr: number | null; features: string[] };
type Sub = {
  current: { plan_code: string; renews_on: string | null } | null; plans: Plan[];
  invoices: { id: string; issued_on: string; amount_inr: number; amount_billed: number | null; billed_ccy: string; status: string }[];
};

export default function PlanScreen() {
  const { circle } = useSession();
  const q = useGet<Sub>(`/circles/${circle!.id}/subscription`);
  return (
    <Screen refresh={q.refetch}>
      <Load q={q}>{(d) => (
        <>
          <Section title="Plans">
            {d.plans.map((p) => {
              const mine = p.code === d.current?.plan_code;
              return (
                <Row key={p.code} title={p.name} note={p.monthly_inr ? `${inr(p.monthly_inr)} a month` : 'Price on request'} right={mine ? <Tag label="Your plan" tone="green" /> : null}>
                  <Body>{p.features.join('. ')}</Body>
                  {mine && d.current?.renews_on ? <Body>{`Renews ${date(d.current.renews_on)}`}</Body> : null}
                </Row>
              );
            })}
          </Section>
          <Section title="Invoices">
            {d.invoices.length ? d.invoices.map((i) => <Row key={i.id} title={date(i.issued_on)} note={i.amount_billed && i.billed_ccy !== 'INR' ? `${inr(i.amount_inr)}, billed as ${i.billed_ccy} ${i.amount_billed.toFixed(2)}` : inr(i.amount_inr)} right={<Tag label={words(i.status)} tone={i.status === 'paid' ? 'green' : 'marigold'} />} />) : <Empty>No invoices yet.</Empty>}
          </Section>
        </>
      )}</Load>
    </Screen>
  );
}
