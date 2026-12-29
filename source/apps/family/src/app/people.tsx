import { Button, Choice, Failed, Field, Load, Notice, Row, Screen, Section, useGet, useSend, useSession, space, words } from '@sambhal/app-core';
import { useState } from 'react';
import { View } from 'react-native';

type Members = { members: { id: string; name: string; role: string; relationship: string | null; phone?: string }[] };

export default function People() {
  const { circle, profile } = useSession();
  const owner = circle!.role === 'owner';
  const q = useGet<Members>(`/circles/${circle!.id}/members`);
  const invite = useSend();
  const remove = useSend();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+');
  const [role, setRole] = useState<'member' | 'elder'>('member');
  const [asking, setAsking] = useState<string | null>(null);
  const [invited, setInvited] = useState<string | null>(null);
  const e164 = `+${phone.replace(/\D/g, '')}`;
  return (
    <Screen refresh={q.refetch}>
      <Load q={q}>{(d) => (
        <Section title={circle!.elder_name}>
          {d.members.map((m) => (
            <Row key={m.id} icon="person" title={m.name} note={[m.relationship && m.relationship !== 'self' ? words(m.relationship) : words(m.role), m.phone].filter(Boolean).join(', ')}>
              {owner && m.id !== profile!.user.id && m.role === 'member' ? (asking === m.id ? (
                <View style={{ gap: space.s }}>
                  <Button label={`Remove ${m.name} now`} kind="danger" busy={remove.isPending} onPress={() => remove.mutate({ path: `/circles/${circle!.id}/members/${m.id}`, method: 'DELETE' }, { onSuccess: () => setAsking(null) })} />
                  <Button label="Keep them" kind="quiet" onPress={() => setAsking(null)} />
                </View>
              ) : <Button label="Remove" kind="quiet" onPress={() => setAsking(m.id)} />) : null}
            </Row>
          ))}
        </Section>
      )}</Load>
      <Failed error={remove.error} />
      {owner ? (
        <Section title="Invite someone" plain>
          <Field label="Full name" value={name} onChangeText={setName} autoComplete="name" />
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" hint="Include the country code." />
          <Choice label="They are" value={role} options={[{ value: 'member', label: 'Family' }, { value: 'elder', label: 'The parent we look after' }]} onChange={setRole} />
          <Failed error={invite.error} />
          {invited ? <Notice tone="green">{`${invited} can now sign in with that number.`}</Notice> : null}
          <Button label="Invite" busy={invite.isPending} disabled={name.trim().length < 2 || !/^\+[1-9]\d{7,14}$/.test(e164)}
            onPress={() => invite.mutate({ path: `/circles/${circle!.id}/invites`, body: { full_name: name.trim(), phone_e164: e164, role } }, { onSuccess: () => { setInvited(name.trim()); setName(''); setPhone('+'); } })} />
        </Section>
      ) : null}
    </Screen>
  );
}
