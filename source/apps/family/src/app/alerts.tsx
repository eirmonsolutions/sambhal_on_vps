import { color, Failed, Load, Row, Screen, Section, useGet, useSend } from '@sambhal/app-core';
import { Switch } from 'react-native';

const KINDS = [['visits', 'Visits and calls'], ['health', 'Health'], ['approvals', 'Things that need your go-ahead'], ['reports', 'Monthly report'], ['money', 'Bills and money'], ['photos', 'Photos']] as const;

export default function Alerts() {
  const q = useGet<{ notification_prefs: Record<string, boolean> }>('/me');
  const send = useSend();
  return (
    <Screen>
      <Load q={q}>{(d) => (
        <Section title="Tell me about">
          <Row title="Emergencies" note="Always on" />
          {KINDS.map(([k, label]) => (
            <Row key={k} title={label} right={<Switch accessibilityLabel={label} value={Boolean(d.notification_prefs[k])} disabled={send.isPending} thumbColor="#FFFFFF" {...{ activeThumbColor: '#FFFFFF' }} trackColor={{ true: color.navy, false: color.line }}
              onValueChange={(v) => send.mutate({ path: '/me/notification-prefs', method: 'PATCH', body: { prefs: { [k]: v } } })} />} />
          ))}
        </Section>
      )}</Load>
      <Failed error={send.error} />
    </Screen>
  );
}
