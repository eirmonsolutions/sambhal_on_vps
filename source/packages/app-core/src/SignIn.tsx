import { useEffect, useState } from 'react';
import { Image, View, type ImageSourcePropType } from 'react-native';
import { HELPLINE } from './api';
import { useSession } from './session';
import { space } from './theme';
import { Body, Button, dial, Failed, Field, Notice, Screen, Title } from './ui';

/** Phone, then a six-digit code. The same two steps for family, elders and staff. */
export function SignIn({ logo, heading, intro, defaultCode, helpline = true }: {
  logo: ImageSourcePropType; heading: string; intro: string; defaultCode: string; helpline?: boolean;
}) {
  const { requestCode, verify } = useSession();
  const [phone, setPhone] = useState(defaultCode);
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [office, setOffice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (e) { setError(e as Error); } finally { setBusy(false); }
  };

  const send = () => run(async () => {
    // a full number pasted after the prefilled country code: keep what follows the last +
    const e164 = `+${phone.slice(phone.lastIndexOf('+') + 1).replace(/\D/g, '')}`;
    if (!/^\+[1-9]\d{7,14}$/.test(e164)) throw new Error('Enter the full number with its country code, like +61 400 111 222.');
    const out = await requestCode(e164);
    setSentTo(e164);
    setOffice(out.status === 'ask_office');
    setDevCode(out.dev_code ?? null);
    setCode('');
    setWait(30);
  });

  return (
    <Screen safeTop>
      <Image source={logo} accessibilityLabel="Sambhal" resizeMode="contain" style={{ width: 230, height: 92, marginLeft: -8 }} />
      <View style={{ gap: space.s }}>
        <Title>{sentTo ? 'Enter your code' : heading}</Title>
        <Body>{sentTo ? office ? `Call the Sambhal office for the six-digit code for ${sentTo}. It is not sent by text.` : `We sent six digits to ${sentTo}.` : intro}</Body>
      </View>
      {sentTo ? (
        <View style={{ gap: space.l }}>
          {devCode ? <Notice tone="marigold">{`Test server. Your code is ${devCode}.`}</Notice> : null}
          <Field label="Six-digit code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
            keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus
            onSubmitEditing={() => { if (code.length === 6) void run(() => verify(sentTo, code)); }}
            style={{ fontSize: 24, letterSpacing: 8 }} />
          <Failed error={error} />
          <Button label="Sign in" busy={busy} disabled={code.length !== 6} onPress={() => { void run(() => verify(sentTo, code)); }} />
          {office ? null : <Button label={wait ? `Send a new code in ${wait}s` : 'Send a new code'} kind="quiet" disabled={wait > 0 || busy} onPress={() => { void send(); }} />}
          <Button label="Use a different number" kind="quiet" onPress={() => { setSentTo(null); setError(null); }} />
        </View>
      ) : (
        <View style={{ gap: space.l }}>
          <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel"
            textContentType="telephoneNumber" hint="Include the country code." onSubmitEditing={() => { void send(); }} />
          <Failed error={error} />
          <Button label="Continue" busy={busy} onPress={() => { void send(); }} />
        </View>
      )}
      {helpline ? <Button label="Call the 24/7 helpline" kind="quiet" icon="call" onPress={() => { void dial(HELPLINE); }} /> : null}
    </Screen>
  );
}
