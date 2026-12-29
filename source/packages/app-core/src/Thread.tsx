import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useGet, useSend } from './hooks';
import { when } from './format';
import { color, radius, space } from './theme';
import { Body, Button, dial, Failed, Field, Load, Screen, Section, Row, Soft, Strong } from './ui';

type ThreadPage = {
  coordinator: { name: string; phone: string } | null;
  items: { id: string; body: string | null; sent_at: string; sender: { name: string; is_me: boolean } }[];
};

/** The one conversation between a family and their coordinator. */
export function Thread({ circleId, canWrite = true, showCoordinator }: { circleId: string; canWrite?: boolean; showCoordinator?: boolean }) {
  const q = useGet<ThreadPage>(`/circles/${circleId}/thread`, { every: 10_000 });
  const send = useSend();
  const [text, setText] = useState('');
  const submit = () => {
    const body = text.trim();
    if (body) send.mutate({ path: `/circles/${circleId}/messages`, body: { body } }, { onSuccess: () => setText('') });
  };

  return (
    <Screen refresh={q.refetch} footer={canWrite ? (
      <View style={{ gap: space.s }}>
        <Failed error={send.error} />
        <Field label="Message" value={text} onChangeText={setText} multiline maxLength={4000} style={{ minHeight: 64 }} />
        <Button label="Send" icon="send" busy={send.isPending} disabled={!text.trim()} onPress={submit} />
      </View>
    ) : undefined}>
      <Load q={q}>{(d) => (
        <>
          {showCoordinator && d.coordinator ? (
            <Section><Row icon="person-circle" title={d.coordinator.name} note="Your coordinator"
              right={<Button label="Call" icon="call" kind="quiet" onPress={() => { void dial(d.coordinator!.phone); }} />} /></Section>
          ) : null}
          {d.items.length === 0 ? <Soft>No messages yet. The first one starts the conversation.</Soft> : null}
          <View style={{ gap: space.m }}>
            {[...d.items].reverse().map((m) => (
              <View key={m.id} style={[s.bubble, m.sender.is_me ? s.mine : s.theirs]}>
                {m.sender.is_me ? null : <Strong>{m.sender.name}</Strong>}
                <Body>{m.body ?? 'Sent an attachment'}</Body>
                <Soft>{when(m.sent_at)}</Soft>
              </View>
            ))}
          </View>
        </>
      )}</Load>
    </Screen>
  );
}

const s = StyleSheet.create({
  bubble: { maxWidth: '86%', padding: space.m, borderRadius: radius.panel, gap: 2 },
  mine: { alignSelf: 'flex-end', backgroundColor: color.navyTint },
  theirs: { alignSelf: 'flex-start', backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
});
