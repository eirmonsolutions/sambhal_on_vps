import { Button, Choice, Failed, Load, Notice, Screen, Soft, useGet, useSend, useSession } from '@sambhal/app-core';
import { useState } from 'react';

type Slots = { slots: { start: string; viewer_local: string; circle_local: string }[] };

export default function BookCall() {
  const { circle } = useSession();
  const q = useGet<Slots>(`/circles/${circle!.id}/call-slots`);
  const send = useSend();
  const [slot, setSlot] = useState<string | null>(null);
  return (
    <Screen refresh={q.refetch}>
      {send.isSuccess ? <Notice tone="green">Booked. Your coordinator will be there to set it up.</Notice> : null}
      <Load q={q}>{(d) => {
        const chosen = d.slots.find((x) => x.start === slot);
        return (
          <>
            <Choice label="Pick a time, shown in your timezone" value={slot} onChange={(v) => { setSlot(v); send.reset(); }} options={d.slots.map((x) => ({ value: x.start, label: x.viewer_local }))} />
            {chosen ? <Soft>{`That is ${chosen.circle_local} in ${circle!.city}.`}</Soft> : null}
            <Failed error={send.error} />
            <Button label="Book this time" busy={send.isPending} disabled={!chosen || send.isSuccess} onPress={() => send.mutate({ path: `/circles/${circle!.id}/call-bookings`, body: { slot_start: slot } })} />
          </>
        );
      }}</Load>
    </Screen>
  );
}
