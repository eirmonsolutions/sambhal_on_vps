import { useSession, words } from '@sambhal/app-core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { at, type ActivityRow } from '../data';
import { A, Empty, Loaded, Page, Table } from '../ui';

const SAY: Record<string, string> = {
  'auth.sign_in': 'Signed in', 'auth.sign_out': 'Signed out', 'admin.family.create': 'Added the family', 'admin.family.update': 'Changed the family’s details',
  'admin.family.view': 'Opened the family’s record', 'admin.member.add': 'Added a family member', 'admin.member.remove': 'Removed a family member',
  'admin.staff.create': 'Added staff', 'admin.staff.update': 'Changed a staff account', 'admin.sign_in_code': 'Made a sign-in code', 'coordinator.assign': 'Assigned a coordinator', 'coordinator.clear': 'Removed the coordinator',
};
const say = (a: string) => SAY[a] ?? words(a.replace(/\./g, ' '));

function detail(r: ActivityRow): string {
  const d = r.diff;
  if (!d) return '';
  const parts = [typeof d.name === 'string' ? d.name : '', d.disabled === true ? 'account closed' : d.disabled === false ? 'account reopened' : '',
    typeof d.is_admin === 'boolean' ? `admin ${d.is_admin ? 'on' : 'off'}` : '', typeof d.is_desk === 'boolean' ? `desk ${d.is_desk ? 'on' : 'off'}` : '',
    typeof d.from === 'string' && typeof d.to === 'string' && d.from !== d.to ? `${words(d.from)} to ${words(d.to).toLowerCase()}` : ''];
  return parts.filter(Boolean).join(', ');
}

export default function Activity() {
  const { api } = useSession();
  const q = useInfiniteQuery({
    queryKey: ['/admin/activity'], initialPageParam: 0,
    queryFn: ({ pageParam }) => api<{ items: ActivityRow[] }>(`/admin/activity${pageParam ? `?before=${pageParam}` : ''}`),
    getNextPageParam: (last) => (last.items.length === 50 ? last.items.at(-1)!.id : undefined),
  });
  return (
    <Page title="Activity log" lead="Who changed what, and who opened each family’s record. Entries cannot be edited here.">
      <Loaded q={q}>{({ pages }) => {
        const rows = pages.flatMap((p) => p.items);
        if (!rows.length) return <Empty>Nothing recorded yet.</Empty>;
        return (
          <>
            <Table head={['When', 'Who', 'What', 'Family']}>{rows.map((r) => (
              <tr key={r.id}>
                <td className="num" style={{ whiteSpace: 'nowrap' }}>{at(r.at)}</td><td>{r.actor ?? 'System'}</td>
                <td>{say(r.action)}{detail(r) ? <span className="soft">: {detail(r)}</span> : null}</td>
                <td>{r.circle_id && r.elder_name ? <A to={`/families/${r.circle_id}`}>{r.elder_name}</A> : ''}</td>
              </tr>
            ))}</Table>
            {q.hasNextPage ? <div><button className="btn quiet" disabled={q.isFetchingNextPage} onClick={() => { void q.fetchNextPage(); }}>{q.isFetchingNextPage ? 'Loading…' : 'Show older'}</button></div> : null}
          </>
        );
      }}</Loaded>
    </Page>
  );
}
