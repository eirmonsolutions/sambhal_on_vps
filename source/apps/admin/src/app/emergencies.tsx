import { useGet } from '@sambhal/app-core';
import type { IncidentRow } from '../data';
import { Incidents } from '../Incidents';
import { Loaded, Page } from '../ui';

export default function Emergencies() {
  const q = useGet<{ items: IncidentRow[] }>('/admin/incidents', { every: 10_000 });
  return (
    <Page title="Emergencies" lead="The desk and coordinators respond from the staff app. This page updates on its own.">
      <Loaded q={q}>{({ items }) => <Incidents items={items} showFamily />}</Loaded>
    </Page>
  );
}
