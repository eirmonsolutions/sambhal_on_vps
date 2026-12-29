import { IncidentView, useSession } from '@sambhal/app-core';
import { useLocalSearchParams } from 'expo-router';

export default function Incident() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <IncidentView id={id} zone={useSession().circle?.timezone} />;
}
