import { Body, Button, dial, Failed, HELPLINE, Load, Row, Screen, Section, Title, useGet, useSend, useSession, space, type LiveRef } from '@sambhal/app-core';
import { router } from 'expo-router';
import { View } from 'react-native';

type Overview = {
  open_incident: LiveRef;
  what_happens: { step: number; title: string; detail: string }[];
  contacts: { id: string; name: string; role: string; phone: string }[];
  tieups: { id: string; name: string; speciality: string | null; eta_minutes: number | null; phone: string | null }[];
  policies: { id: string; insurer: string; product: string; policy_no: string | null; cashless: boolean }[];
};

export default function Emergency() {
  const { circle } = useSession();
  const q = useGet<Overview>(`/circles/${circle!.id}/emergency`);
  const raise = useSend<{ incident: { id: string } }>();
  // The call goes out first and never waits on the network request.
  const help = () => {
    void dial(HELPLINE);
    raise.mutate({ path: `/circles/${circle!.id}/incidents`, body: { source: 'family_app' } }, { onSuccess: (r) => router.replace(`/incident/${r.incident.id}`) });
  };
  const live = q.data?.open_incident;
  return (
    <Screen refresh={q.refetch}>
      <View style={{ gap: space.m }}>
        <Title>{live ? 'An emergency is already open' : `Does ${circle!.elder_name} need help now?`}</Title>
        <Body>{live ? 'Follow it live, or call the desk.' : 'This calls our 24/7 desk, alerts the team and tells your family.'}</Body>
        {raise.error ? <Failed error={new Error(`${raise.error.message} The alert did not reach us, so please stay on the phone call.`)} /> : null}
        {live ? <Button big label="Follow it live" kind="danger" onPress={() => router.replace(`/incident/${live.id}`)} />
          : <Button big label="Raise an emergency" icon="alert-circle" kind="danger" busy={raise.isPending} onPress={help} />}
        <Button label="Only call the desk" icon="call" kind="quiet" onPress={() => { void dial(HELPLINE); }} />
      </View>
      <Load q={q}>{(d) => (
        <>
          <Section title="What happens next">{d.what_happens.map((w) => <Row key={w.step} title={`${w.step}. ${w.title}`} note={w.detail} />)}</Section>
          <Section title="People to call">{d.contacts.map((c) => <Row key={c.id} icon="call" title={c.name} note={c.role} onPress={() => { void dial(c.phone); }} />)}</Section>
          <Section title="Hospitals">{d.tieups.map((h) => <Row key={h.id} icon="medkit" title={h.name} note={[h.speciality, h.eta_minutes ? `${h.eta_minutes} min away` : null].filter(Boolean).join(', ')} />)}</Section>
          <Section title="Insurance">{d.policies.map((p) => <Row key={p.id} icon="document-text" title={`${p.insurer}, ${p.product}`} note={[p.policy_no, p.cashless ? 'Cashless' : null].filter(Boolean).join(', ')} />)}</Section>
        </>
      )}</Load>
    </Screen>
  );
}
