import { Body, Button, clock, color, dial, Failed, HELPLINE, Icon, Load, Screen, Section, space, useGet, useSend, useSession, when } from '@sambhal/app-core';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

type ElderHome = {
  elder_name: string; local_time: string; coordinator: { name: string; phone: string } | null;
  next_visit: { at: string; title: string } | null; next_family_call: { at: string; room_url: string | null } | null;
};
type ElderDay = { items: { at: string; label_en: string; label_pa: string | null; done: boolean }[] };

/** The parent's own screen: help, one person to call, and today. Punjabi first, large type. */
export default function Elder() {
  const { circle, signOut } = useSession();
  const zone = circle!.timezone;
  const home = useGet<ElderHome>(`/circles/${circle!.id}/elder-home`, { every: 60_000 });
  const today = useGet<ElderDay>(`/circles/${circle!.id}/elder-day`, { every: 60_000 });
  const raise = useSend<{ incident: { id: string } }>();
  const [leaving, setLeaving] = useState(false);
  // One press. The phone call starts even if the network request fails.
  const help = () => {
    void dial(HELPLINE);
    raise.mutate({ path: `/circles/${circle!.id}/incidents`, body: { source: 'elder_app' } });
  };
  return (
    <Screen safeTop refresh={() => Promise.all([home.refetch(), today.refetch()])}>
      <View>
        <Text accessibilityRole="header" style={s.greeting}>ਸਤ ਸ੍ਰੀ ਅਕਾਲ</Text>
        <Text style={s.big}>{circle!.elder_name}</Text>
      </View>
      {raise.isSuccess ? (
        <View accessibilityRole="alert" style={s.coming}>
          <Text style={[s.greeting, { color: color.green }]}>ਮਦਦ ਆ ਰਹੀ ਹੈ</Text>
          <Text style={s.big}>Help is coming. Stay where you are.</Text>
          <Button big label="ਫ਼ੋਨ ਕਰੋ  Call again" icon="call" onPress={() => { void dial(HELPLINE); }} />
          <Button label="See what is happening" kind="quiet" onPress={() => router.push(`/incident/${raise.data.incident.id}`)} />
        </View>
      ) : (
        <Button big label="ਮਦਦ ਚਾਹੀਦੀ ਹੈ  I need help" icon="alert-circle" kind="danger" busy={raise.isPending} onPress={help} />
      )}
      {raise.error ? <Failed error={new Error(`${raise.error.message} Please stay on the phone call.`)} /> : null}
      <Load q={home}>{(h) => (
        <>
          {h.coordinator ? <Button big label={`Call ${h.coordinator.name}`} icon="call" onPress={() => { void dial(h.coordinator!.phone); }} /> : null}
          {h.next_family_call ? <Text style={s.big}>{`Family video call: ${when(h.next_family_call.at, zone)}`}</Text> : null}
          {h.next_visit ? <Text style={s.big}>{`Next: ${h.next_visit.title}, ${when(h.next_visit.at, zone)}`}</Text> : null}
        </>
      )}</Load>
      <Load q={today}>{(d) => (
        <Section title="ਅੱਜ  Today">
          {d.items.length ? d.items.map((i, n) => (
            <View key={`${i.at}-${n}`} style={s.item} accessible accessibilityLabel={`${i.label_en}, ${clock(i.at, zone)}, ${i.done ? 'done' : 'not done yet'}`}>
              <Icon name={i.done ? 'checkmark-circle' : 'time-outline'} size={34} tint={i.done ? color.green : color.navy} />
              <View style={{ flex: 1 }}>
                <Text style={s.itemTitle}>{[i.label_pa, clock(i.at, zone)].filter(Boolean).join('  ')}</Text>
                <Text style={s.itemText}>{i.label_en}</Text>
              </View>
            </View>
          )) : <View style={s.item}><Body>Nothing planned today.</Body></View>}
        </Section>
      )}</Load>
      {leaving ? (
        <Section title="Sign this phone out?" plain>
          <Button label="Stay signed in" onPress={() => setLeaving(false)} />
          <Button label="Sign out" kind="quiet" onPress={() => { void signOut(); }} />
        </Section>
      ) : <Button label="Sign out" kind="quiet" onPress={() => setLeaving(true)} />}
    </Screen>
  );
}

const s = StyleSheet.create({
  greeting: { fontSize: 34, lineHeight: 48, fontWeight: '700', color: color.ink },
  big: { fontSize: 22, lineHeight: 31, color: color.ink },
  coming: { backgroundColor: color.greenTint, padding: space.l, borderRadius: 14, gap: space.m },
  item: { flexDirection: 'row', gap: space.m, alignItems: 'center', padding: space.l, borderBottomWidth: 1, borderBottomColor: color.line },
  itemTitle: { fontSize: 22, lineHeight: 31, fontWeight: '700', color: color.ink },
  itemText: { fontSize: 20, lineHeight: 28, color: color.ink },
});
