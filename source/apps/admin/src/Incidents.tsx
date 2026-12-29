import { words } from '@sambhal/app-core';
import { at, incidentWord, LIVE, type IncidentRow } from './data';
import { A, Empty, Tag } from './ui';

export function Incidents({ items, showFamily }: { items: IncidentRow[]; showFamily?: boolean }) {
  if (!items.length) return <Empty>No emergencies have been raised.</Empty>;
  return (
    <ul className="list">{items.map((i) => {
      const live = LIVE.includes(i.status);
      return (
        <li key={i.id}>
          <div className="split">
            <h2>{showFamily ? <A to={`/families/${i.circle_id}?tab=requests`}>{i.elder_name}</A> : at(i.opened_at)}</h2>
            <Tag tone={live ? 'red' : i.status === 'resolved' ? 'green' : 'grey'}>{incidentWord(i.status, Boolean(i.acknowledged_at))}</Tag>
          </div>
          <p>{showFamily ? `${at(i.opened_at)}. ` : ''}Raised by {i.opened_by}. {i.acknowledged_by ? `Picked up by ${i.acknowledged_by}.` : live ? 'Nobody has picked it up yet.' : ''}</p>
          {i.outcome ? <p className="keep">{i.outcome}</p> : null}
          <details open={live}>
            <summary>Timeline ({i.events.length})</summary>
            <ol className="sec" style={{ gap: 4, marginTop: 8 }}>{i.events.map((e, n) => (
              <li key={n}><span className="num soft">{at(e.at)}</span> {words(e.event)}{e.by ? ` by ${e.by}` : ''}{e.detail ? `: ${e.detail}` : ''}</li>
            ))}</ol>
          </details>
        </li>
      );
    })}</ul>
  );
}
