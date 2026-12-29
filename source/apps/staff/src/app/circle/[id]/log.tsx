import { ApiFailure, Button, Choice, color, Failed, Field, newKey, radius, Screen, space, useSession } from '@sambhal/app-core';
import type { UpdateKind } from '@sambhal/types';
import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, View } from 'react-native';

const KINDS: { value: UpdateKind; label: string; title: string }[] = [
  { value: 'visit', label: 'Visit', title: 'Home visit' }, { value: 'call', label: 'Check-in call', title: 'Check-in call' },
  { value: 'photo', label: 'Photos', title: 'Photos from today' }, { value: 'festival', label: 'Festival', title: '' },
  { value: 'safety', label: 'Safety', title: '' }, { value: 'video_call', label: 'Video call', title: 'Video call with family' },
];
type Photo = { key: string; uri: string; mime: string; mediaId?: string };

export default function LogUpdate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const qc = useQueryClient();
  const [kind, setKind] = useState<UpdateKind>('visit');
  const [title, setTitle] = useState(KINDS[0]!.title);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const uploaded = useRef(new Map<string, string>());

  const choose = (k: UpdateKind) => {
    // Replace the title only while it is still one we suggested.
    if (!title || KINDS.some((x) => x.title === title)) setTitle(KINDS.find((x) => x.value === k)!.title);
    setKind(k);
  };

  const add = async (from: 'camera' | 'library') => {
    setError(null);
    if (from === 'camera') {
      const p = await ImagePicker.requestCameraPermissionsAsync();
      if (!p.granted) return setError(new Error('Allow camera access for Sambhal Staff in your phone settings, then try again.'));
    }
    const o = { mediaTypes: ['images'] as ImagePicker.MediaType[], quality: 0.7 };
    const r = from === 'camera' ? await ImagePicker.launchCameraAsync(o)
      : await ImagePicker.launchImageLibraryAsync({ ...o, allowsMultipleSelection: true, selectionLimit: 12 - photos.length });
    if (!r.canceled) setPhotos((p) => [...p, ...r.assets.map((a) => ({ key: newKey(), uri: a.uri, mime: a.mimeType ?? 'image/jpeg' }))].slice(0, 12));
  };

  const upload = async (p: Photo): Promise<string> => {
    // A retry after a dropped connection skips photos that already made it.
    const had = uploaded.current.get(p.key);
    if (had) return had;
    const blob = await (await fetch(p.uri)).blob();
    const slot = await api<{ media_id: string; upload_url: string; headers: Record<string, string> }>(`/circles/${id}/media/presign`, {
      method: 'POST', body: { kind: 'photo', mime_type: p.mime, bytes: blob.size, filename: `visit.${p.mime.split('/')[1] ?? 'jpg'}` },
    });
    const put = await fetch(slot.upload_url, { method: 'PUT', headers: slot.headers, body: blob });
    if (!put.ok) throw new ApiFailure(put.status, 'upload', 'A photo did not upload. Try again.');
    await api(`/media/${slot.media_id}/confirm`, { method: 'POST' });
    uploaded.current.set(p.key, slot.media_id);
    return slot.media_id;
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const media_ids: string[] = [];
      for (const p of photos) media_ids.push(await upload(p));
      await api(`/circles/${id}/updates`, { method: 'POST', body: { kind, title: title.trim(), ...(body.trim() ? { body: body.trim() } : {}), ...(media_ids.length ? { media_ids } : {}) } });
      await qc.invalidateQueries();
      router.back();
    } catch (e) {
      setError(e instanceof ApiFailure ? e : new Error('That did not send. Nothing is lost, so try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button label="Send to the family" busy={busy} disabled={title.trim().length < 2} onPress={() => { void save(); }} />}>
      <Choice label="What happened?" value={kind} options={KINDS} onChange={choose} />
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={160} />
      <Field label="Details" value={body} onChangeText={setBody} multiline maxLength={4000} hint="How they were, what they ate, what you talked about." />
      {photos.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.m }}>
          {photos.map((p, i) => (
            <View key={p.key} style={{ gap: space.s, width: 140 }}>
              <Image source={{ uri: p.uri }} accessibilityLabel={`Photo ${i + 1}`} style={{ width: 140, height: 140, borderRadius: radius.control, backgroundColor: color.line }} />
              <Button label="Remove" kind="quiet" disabled={busy} onPress={() => setPhotos((all) => all.filter((x) => x.key !== p.key))} />
            </View>
          ))}
        </View>
      ) : null}
      {photos.length < 12 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
          <Button label="Take a photo" icon="camera" kind="quiet" onPress={() => { void add('camera'); }} />
          <Button label="Choose photos" icon="images" kind="quiet" onPress={() => { void add('library'); }} />
        </View>
      ) : null}
      <Failed error={error} />
    </Screen>
  );
}
