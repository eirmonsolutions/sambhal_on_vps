import { useGet, words } from '@sambhal/app-core';
import { at, incidentWord, type Overview } from '../data';
import { A, Empty, Loaded, Page, Section, Table, Tag } from '../ui';

export default function OverviewPage() {
  const q = useGet<Overview>('/admin/overview', { every: 15_000 });
  return (
    <Page title="Overview" lead={new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(new Date())} action={<A to="/families/new" className="btn">Add a family</A>}>
      <Loaded q={q}>{(d) => (
        <>
          {d.incidents.map((i) => (
            <div className="alarm" role="alert" key={i.id}>
              <div className="split"><h2>Emergency: {i.elder_name}, {i.city}</h2><Tag tone="red">{incidentWord(i.status, Boolean(i.acknowledged_at))}</Tag></div>
              <p>Raised {at(i.opened_at)} by {i.opened_by}. {i.acknowledged_by ? `${i.acknowledged_by} is handling it.` : 'Nobody has picked it up yet.'}</p>
              <div><A to="/emergencies">See what has happened so far</A></div>
            </div>
          ))}
          <dl className="facts">
            <div><dt>Active families</dt><dd>{d.counts.active_families}</dd></div>
            <div><dt>Staff</dt><dd>{d.counts.active_staff}</dd></div>
            <div><dt>Open requests</dt><dd>{d.counts.open_requests}</dd></div>
            <div><dt>Live emergencies</dt><dd>{d.counts.live_incidents}</dd></div>
          </dl>
          <div className="cols">
            <Section title="Needs a coordinator">
              {d.unassigned.length ? <ul className="list">{d.unassigned.map((f) => (
                <li key={f.id}><div className="split"><A to={`/families/${f.id}`}>{f.elder_name}</A><span className="soft">{f.city}</span></div></li>
              ))}</ul> : <Empty>Every family has a coordinator.</Empty>}
            </Section>
            <Section title="Tasks past their date">
              {d.overdue.length ? <ul className="list">{d.overdue.map((f) => (
                <li key={f.id}><div className="split"><A to={`/families/${f.id}?tab=care`}>{f.elder_name}</A><span>{f.overdue_tasks} overdue</span></div>
                  <span className="small soft">{f.coordinator_name ? `With ${f.coordinator_name}` : 'No coordinator'}</span></li>
              ))}</ul> : <Empty>Nothing is overdue.</Empty>}
            </Section>
          </div>
          <Section title="Open requests" action={<A to="/requests">All requests</A>}>
            {d.requests.length ? <Table head={['Family', 'Request', 'Coordinator', 'Status', 'Asked']}>{d.requests.map((r) => (
              <tr key={r.id}>
                <td><A to={`/families/${r.circle_id}?tab=requests`}>{r.elder_name}</A></td>
                <td>{r.body}{r.urgency === 'urgent' ? <> <Tag tone="red">Urgent</Tag></> : null}</td>
                <td>{r.coordinator_name ?? 'None yet'}</td>
                <td><Tag tone={r.status === 'needs_family' ? 'gold' : ''}>{r.status === 'needs_family' ? 'Waiting on family' : words(r.status)}</Tag></td>
                <td className="num">{at(r.created_at)}</td>
              </tr>
            ))}</Table> : <Empty>No open requests.</Empty>}
          </Section>
        </>
      )}</Loaded>
    </Page>
  );
}
