import { router } from 'expo-router';
import { Body, Button, date, Failed, inr, Row, Soft, Tag, useSend, words, type Task, type Tone } from '@sambhal/app-core';

const TONE: Partial<Record<Task['status'], Tone>> = { needs_family: 'marigold', done: 'green' };

/** A task as the family sees it, with an approve button when it is waiting on them. */
export function TaskRow({ t }: { t: Task }) {
  const send = useSend();
  const waiting = t.status === 'needs_family';
  // Nobody should be asked to say yes to something they cannot see.
  const unexplained = waiting && !t.detail && !t.amount_inr;
  return (
    <Row title={t.title} note={[t.due_on ? `Due ${date(t.due_on)}` : null, t.amount_inr ? inr(t.amount_inr) : null].filter(Boolean).join(', ')}
      right={<Tag label={t.status === 'needs_family' ? 'Needs you' : words(t.status)} tone={TONE[t.status] ?? 'navy'} />}>
      {t.detail ? <Body>{t.detail}</Body> : null}
      <Failed error={send.error} />
      {unexplained ? <Soft>No cost or details have been added yet. Ask your coordinator before you approve.</Soft> : null}
      {unexplained ? <Button label="Ask your coordinator" icon="chatbubbles" onPress={() => router.push('/messages')} /> : null}
      {waiting ? <Button label="Approve" kind={unexplained ? 'quiet' : 'primary'} busy={send.isPending} onPress={() => send.mutate({ path: `/tasks/${t.id}/approve` })} /> : null}
    </Row>
  );
}
