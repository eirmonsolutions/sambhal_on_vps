import { Button, Choice, Empty, Failed, Load, Screen, Section, useSession, type Page, type Update } from '@sambhal/app-core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { UpdateRow } from '../../UpdateRow';

const FILTERS = [
  { value: '', label: 'All' }, { value: 'visit,call,video_call', label: 'Visits and calls' }, { value: 'doctor', label: 'Health' },
  { value: 'money', label: 'Money' }, { value: 'photo,festival', label: 'Photos' }, { value: 'safety,task', label: 'Home' },
] as const;

export default function Updates() {
  const { circle, api } = useSession();
  const [kind, setKind] = useState<(typeof FILTERS)[number]['value']>('');
  const q = useInfiniteQuery({
    queryKey: ['updates', circle!.id, kind],
    initialPageParam: '',
    queryFn: ({ pageParam }) => api<Page<Update>>(`/circles/${circle!.id}/updates?limit=20&kind=${encodeURIComponent(kind)}&cursor=${encodeURIComponent(pageParam)}`),
    getNextPageParam: (p) => p.next_cursor ?? undefined,
  });
  return (
    <Screen refresh={q.refetch}>
      <Choice label="Show" value={kind} options={FILTERS} onChange={setKind} />
      <Load q={q}>{(d) => {
        const items = d.pages.flatMap((p) => p.items);
        return (
          <>
            <Section>{items.length ? items.map((u) => <UpdateRow key={u.id} u={u} zone={circle!.timezone} />) : <Empty>Nothing of this kind yet.</Empty>}</Section>
            <Failed error={q.isFetchNextPageError ? q.error : null} />
            {q.hasNextPage ? <Button label="Show older updates" kind="quiet" busy={q.isFetchingNextPage} onPress={() => { void q.fetchNextPage(); }} /> : null}
          </>
        );
      }}</Load>
    </Screen>
  );
}
