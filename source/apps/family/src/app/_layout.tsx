import { color, DataProvider, SessionProvider, useSession } from '@sambhal/app-core';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  return (
    <SessionProvider app="family">
      <DataProvider><StatusBar style="dark" /><Routes /></DataProvider>
    </SessionProvider>
  );
}

function Routes() {
  const { ready, profile, circle } = useSession();
  useEffect(() => { if (ready) void SplashScreen.hideAsync(); }, [ready]);
  if (!ready) return null;

  const family = circle?.role === 'owner' || circle?.role === 'member';
  const elder = circle?.role === 'elder';
  return (
    <Stack screenOptions={{ headerTintColor: color.navy, headerTitleStyle: { color: color.ink }, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: color.ground } }}>
      <Stack.Protected guard={!profile}><Stack.Screen name="sign-in" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={Boolean(profile) && !family && !elder}><Stack.Screen name="no-circle" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={elder}><Stack.Screen name="elder" options={{ headerShown: false }} /></Stack.Protected>
      <Stack.Protected guard={family}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Home' }} />
        <Stack.Screen name="emergency" options={{ title: 'Emergency' }} />
        <Stack.Screen name="health" options={{ title: 'Health' }} />
        <Stack.Screen name="money" options={{ title: 'Money and paperwork' }} />
        <Stack.Screen name="safety" options={{ title: 'Home safety' }} />
        <Stack.Screen name="requests" options={{ title: 'Requests' }} />
        <Stack.Screen name="new-request" options={{ title: 'Ask for something' }} />
        <Stack.Screen name="report" options={{ title: 'Monthly report' }} />
        <Stack.Screen name="plan" options={{ title: 'Plan and billing' }} />
        <Stack.Screen name="people" options={{ title: 'Family members' }} />
        <Stack.Screen name="book-call" options={{ title: 'Book a video call' }} />
        <Stack.Screen name="alerts" options={{ title: 'Notifications' }} />
      </Stack.Protected>
      <Stack.Protected guard={family || elder}><Stack.Screen name="incident/[id]" options={{ title: 'Live emergency' }} /></Stack.Protected>
    </Stack>
  );
}
