import { Body, Button, Screen, Title, useSession } from '@sambhal/app-core';

export default function NoCircle() {
  const { profile, signOut } = useSession();
  return (
    <Screen safeTop>
      <Title>{profile?.user.is_staff ? 'This app is for families' : 'No one is linked to this number'}</Title>
      <Body>{profile?.user.is_staff ? 'Sambhal staff sign in with the Sambhal Staff app.' : 'Ask the account owner in your family to invite you, then sign in again.'}</Body>
      <Button label="Sign out" onPress={() => { void signOut(); }} />
    </Screen>
  );
}
