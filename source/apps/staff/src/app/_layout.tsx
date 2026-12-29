import { color, DataProvider, SessionProvider, useSession } from '@sambhal/app-core';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  return (
    <SessionProvider app="staff">
      <DataProvider><StatusBar style="dark" /><Routes /></DataProvider>
    </SessionProvider>
  );
}

function Routes() {
  const { ready, profile } = useSession();
  useEffect(() => { if (ready) void SplashScreen.hideAsync(); }, [ready]);
  if (!ready) return null;
  const staff = Boolean(profile?.user.is_staff);
  return (
    <Stack screenOptions={{ headerTintColor: color.navy, headerTitleStyle: { color: color.ink }, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: color.ground } }}>
      <Stack.Protected guard={!profile}><Stack.Screen name="sign-in" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={Boolean(profile) && !staff}><Stack.Screen name="not-staff" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={staff}>
        <Stack.Screen name="index" options={{ title: 'My day', headerShown: false }} />
        <Stack.Screen name="circle/[id]/index" options={{ title: '' }} />
        <Stack.Screen name="circle/[id]/log" options={{ title: 'Log for the family' }} />
        <Stack.Screen name="circle/[id]/vitals" options={{ title: 'Record readings' }} />
        <Stack.Screen name="circle/[id]/task" options={{ title: 'New task' }} />
        <Stack.Screen name="circle/[id]/appointment" options={{ title: 'New appointment' }} />
        <Stack.Screen name="circle/[id]/report" options={{ title: 'Monthly report' }} />
        <Stack.Screen name="circle/[id]/thread" options={{ title: 'Messages' }} />
        <Stack.Screen name="incident/[id]" options={{ title: 'Emergency' }} />
      </Stack.Protected>
    </Stack>
  );
}
