import { Thread, useSession } from '@sambhal/app-core';
import { useLocalSearchParams } from 'expo-router';

export default function StaffThread() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const role = useSession().profile?.circles.find((c) => c.id === id)?.role;
  // The desk reads the thread for context; the coordinator is the one who answers.
  return <Thread circleId={id} canWrite={role === 'coordinator'} />;
}
