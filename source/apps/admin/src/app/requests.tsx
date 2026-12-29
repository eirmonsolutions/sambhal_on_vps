import { useGet, words } from '@sambhal/app-core';
import { useState } from 'react';
import { at, statusTone, type RequestRow } from '../data';
import { A, Empty, Loaded, Page, Table, Tag } from '../ui';

export default function Requests() {
  const [show, setShow] = useState('open');
  const q = useGet<{ items: RequestRow[] }>(`/admin/requests?show=${show}`, { every: 30_000 });
  return (
    <Page title="Requests" lead="What families have asked for. Their coordinator handles each one in the staff app."
      action={<select className="pick" aria-label="Which requests" value={show} onChange={(e) => setShow(e.target.value)}><option value="open">Open</option><option value="closed">Done or cancelled</option></select>}>
      <Loaded q={q}>{({ items }) => (items.length ? (
        <Table head={['Family', 'Request', 'Coordinator', 'Status', 'Asked']}>{items.map((r) => (
          <tr key={r.id}>
            <td><A to={`/families/${r.circle_id}?tab=requests`}>{r.elder_name}</A></td>
            <td><p className="keep">{r.body}</p><span className="small soft">{words(r.category)}, asked by {r.raised_by}</span>{r.latest_note ? <p className="small keep">Latest note: {r.latest_note}</p> : null}</td>
            <td>{r.coordinator_name ?? 'None yet'}</td>
            <td><div className="row"><Tag tone={statusTone(r.status)}>{r.status === 'needs_family' ? 'Waiting on family' : words(r.status)}</Tag>{r.urgency !== 'normal' && show === 'open' ? <Tag tone={r.urgency === 'urgent' ? 'red' : 'gold'}>{words(r.urgency)}</Tag> : null}</div></td>
            <td className="num">{at(r.created_at)}</td>
          </tr>
        ))}</Table>
      ) : <Empty>{show === 'open' ? 'No open requests.' : 'No finished requests yet.'}</Empty>)}</Loaded>
    </Page>
  );
}
