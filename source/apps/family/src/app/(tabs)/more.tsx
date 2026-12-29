import { Button, Row, Screen, Section, Tag, useSession } from '@sambhal/app-core';
import { router } from 'expo-router';

export default function More() {
  const { profile, circle, chooseCircle, signOut } = useSession();
  const circles = profile!.circles;
  return (
    <Screen>
      {circles.length > 1 ? (
        <Section title="Who you are looking after">
          {circles.map((c) => <Row key={c.id} icon="person" title={c.elder_name} note={c.city} onPress={() => chooseCircle(c.id)} right={c.id === circle!.id ? <Tag label="Showing" /> : null} />)}
        </Section>
      ) : null}
      <Section title={circle!.elder_name}>
        <Row icon="videocam" title="Book a video call" onPress={() => router.push('/book-call')} />
        <Row icon="list" title="Requests" onPress={() => router.push('/requests')} />
        <Row icon="document-text" title="Monthly report" onPress={() => router.push('/report')} />
        <Row icon="people" title="Family members" onPress={() => router.push('/people')} />
        <Row icon="card" title="Plan and billing" onPress={() => router.push('/plan')} />
      </Section>
      <Section title={profile!.user.full_name}><Row icon="notifications" title="Notifications" onPress={() => router.push('/alerts')} /></Section>
      <Button label="Sign out" kind="quiet" onPress={() => { void signOut(); }} />
    </Screen>
  );
}
