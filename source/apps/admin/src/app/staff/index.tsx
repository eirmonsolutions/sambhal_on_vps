import { useGet } from '@sambhal/app-core';
import { at, type StaffRow } from '../../data';
import { A, Loaded, Page, Table, Tag } from '../../ui';

export default function Staff() {
  const q = useGet<{ items: StaffRow[] }>('/admin/staff');
  return (
    <Page title="Staff" action={<A to="/staff/new" className="btn">Add staff</A>}>
      <Loaded q={q}>{({ items }) => (
        <Table head={['Name', 'Access', 'Looks after', 'Last signed in']}>{items.map((s) => (
          <tr key={s.id}>
            <td><A to={`/staff/${s.id}`}>{s.full_name}</A><div className="small soft num">{s.phone_e164}</div></td>
            <td><div className="row">{s.disabled_at ? <Tag tone="grey">Account closed</Tag> : <>
              {s.is_admin ? <Tag tone="gold">Admin</Tag> : null}{s.is_desk ? <Tag>24/7 desk</Tag> : null}{!s.is_admin && !s.is_desk ? <Tag>Coordinator</Tag> : null}</>}</div></td>
            <td>{s.families.length ? s.families.map((f, n) => <span key={f.id}>{n ? ', ' : ''}<A to={`/families/${f.id}`}>{f.elder_name}</A></span>) : <span className="soft">No families</span>}</td>
            <td className="num">{s.last_active_at ? at(s.last_active_at) : <span className="soft">Never</span>}</td>
          </tr>
        ))}</Table>
      )}</Loaded>
    </Page>
  );
}
