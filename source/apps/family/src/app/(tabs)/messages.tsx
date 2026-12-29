import { Thread, useSession } from '@sambhal/app-core';

export default function Messages() {
  const { circle } = useSession();
  return <Thread circleId={circle!.id} showCoordinator />;
}
