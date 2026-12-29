import { useGet, words } from '@sambhal/app-core';
import { useState } from 'react';
import { statusTone, type FamilyRow } from '../../data';
import { A, Empty, Loaded, Page, Table, Tag } from '../../ui';

export default function Families() {
  const q = useGet<{ items: FamilyRow[] }>('/admin/families');
  const [find, setFind] = useState('');
  const [show, setShow] = useState('current');
  const needle = find.trim().toLowerCase();
  const digits = needle.replace(/\D/g, '');
  const match = (f: FamilyRow) =>
    (show === 'all' || (show === 'current' ? f.status !== 'ended' : show === 'unassigned' ? !f.coordinator_id && f.status !== 'ended' : f.status === show))
    && (!needle || [f.elder_name, f.city, f.owner_name, f.coordinator_name].some((v) => v?.toLowerCase().includes(needle)) || (digits.length > 3 && Boolean(f.owner_phone?.includes(digits))));
  return (
    <Page title="Families" action={<A to="/families/new" className="btn">Add a family</A>}>
      <div className="row">
        <input type="search" className="search" aria-label="Search families" placeholder="Name, city or phone" value={find} onChange={(e) => setFind(e.target.value)} />
        <select className="pick" aria-label="Which families" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="current">Active and paused</option><option value="unassigned">No coordinator</option><option value="paused">Paused</option><option value="ended">Ended</option><option value="all">All</option>
        </select>
      </div>
      <Loaded q={q}>{({ items }) => {
        const rows = items.filter(match);
        if (!items.length) return <Empty>No families yet. Add the first one to get started.</Empty>;
        if (!rows.length) return <Empty>No families match. Try a different search or filter.</Empty>;
        return (
          <Table head={['Parent', 'Family contact', 'Coordinator', 'Plan', ['Open requests', 'right'], 'Status']}>{rows.map((f) => (
            <tr key={f.id}>
              <td><A to={`/families/${f.id}`}>{f.elder_name}</A><div className="small soft">{f.city}</div></td>
              <td>{f.owner_name}<div className="small soft num">{f.owner_phone}</div></td>
              <td>{f.coordinator_name ?? <Tag tone="gold">None yet</Tag>}</td>
              <td>{f.plan_name ?? <span className="soft">No plan</span>}</td>
              <td className="right num">{f.open_requests}</td>
              <td><div className="row"><Tag tone={statusTone(f.status)}>{words(f.status)}</Tag>{f.incident_id ? <Tag tone="red">Emergency</Tag> : null}</div></td>
            </tr>
          ))}</Table>
        );
      }}</Loaded>
    </Page>
  );
}
