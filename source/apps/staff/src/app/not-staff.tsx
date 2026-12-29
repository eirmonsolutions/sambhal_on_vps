import { Body, Button, Screen, Title, useSession } from '@sambhal/app-core';

export default function NotStaff() {
  const { signOut } = useSession();
  return (
    <Screen safeTop>
      <Title>This app is for Sambhal staff</Title>
      <Body>Families and parents use the Sambhal app. If you work with us, ask the office to set up your number.</Body>
      <Button label="Sign out" onPress={() => { void signOut(); }} />
    </Screen>
  );
}
