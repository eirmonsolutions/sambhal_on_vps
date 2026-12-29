import { Body, color, radius, Row, Soft, space, when, type IconName, type Update } from '@sambhal/app-core';
import { Image, View } from 'react-native';

const ICONS: Record<Update['kind'], IconName> = {
  visit: 'walk', call: 'call', doctor: 'medkit', task: 'checkmark-circle', money: 'wallet',
  safety: 'shield-checkmark', photo: 'images', festival: 'sparkles', video_call: 'videocam',
};

export function UpdateRow({ u, zone }: { u: Update; zone: string }) {
  const photos = u.media?.filter((m) => m.kind === 'photo') ?? [];
  return (
    <Row icon={ICONS[u.kind]} title={u.title} note={when(u.occurred_at, zone)}>
      {u.body ? <Body>{u.body}</Body> : null}
      {photos.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          {photos.map((m) => <Image key={m.id} source={{ uri: m.url }} accessibilityLabel={m.caption ?? `Photo from ${u.title}`}
            style={{ width: photos.length === 1 ? '100%' : 148, height: photos.length === 1 ? 220 : 148, borderRadius: radius.control, backgroundColor: color.line }} />)}
        </View>
      ) : null}
      <Soft>{`Written by ${u.author}`}</Soft>
    </Row>
  );
}
