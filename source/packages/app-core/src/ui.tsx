import Ionicons from '@expo/vector-icons/Ionicons';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet,
  Text, TextInput, View, type TextInputProps, type TextStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { color, radius, space, type } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size = 22, tint = color.navy }: { name: IconName; size?: number; tint?: string }) => (
  <Ionicons name={name} size={size} color={tint} accessibilityElementsHidden importantForAccessibility="no" />
);

export const dial = (phone: string) => Linking.openURL(`tel:${phone}`).catch(() => undefined);

type TProps = PropsWithChildren<{ style?: TextStyle | TextStyle[]; numberOfLines?: number }>;
export const Body = ({ children, style, ...p }: TProps) => <Text {...p} style={[s.body, style]}>{children}</Text>;
export const Soft = ({ children, style, ...p }: TProps) => <Text {...p} style={[s.soft, style]}>{children}</Text>;
export const Strong = ({ children, style, ...p }: TProps) => <Text {...p} style={[s.strong, style]}>{children}</Text>;
export const Title = ({ children, style }: TProps) => <Text accessibilityRole="header" style={[s.title, style]}>{children}</Text>;

/** A scrolling page. `safeTop` is for screens without a navigation header. */
export function Screen({ children, safeTop, refresh, footer }: PropsWithChildren<{
  safeTop?: boolean; refresh?: () => Promise<unknown>; footer?: ReactNode;
}>) {
  const inset = useSafeAreaInsets();
  const [pulling, setPulling] = useState(false);
  return (
    <KeyboardAvoidingView style={s.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.content, { paddingTop: (safeTop ? inset.top : 0) + space.l }]}
        refreshControl={refresh ? (
          <RefreshControl refreshing={pulling} tintColor={color.navy} onRefresh={() => { setPulling(true); refresh().finally(() => setPulling(false)); }} />
        ) : undefined}
      >{children}</ScrollView>
      {footer ? <View style={[s.footer, { paddingBottom: Math.max(inset.bottom, space.m) }]}><View style={s.footerIn}>{footer}</View></View> : null}
    </KeyboardAvoidingView>
  );
}

/** A titled group of rows on one surface. */
export function Section({ title, action, children, plain }: PropsWithChildren<{ title?: string; action?: ReactNode; plain?: boolean }>) {
  return (
    <View style={s.section}>
      {title ? <View style={s.sectionHead}><Text accessibilityRole="header" style={s.sectionTitle}>{title}</Text>{action}</View> : null}
      <View style={plain ? s.plain : s.panel}>{children}</View>
    </View>
  );
}

/** With `open` set, tapping the heading shows or hides what is underneath instead of going somewhere. */
export function Row({ icon, title, note, right, onPress, open, tone = 'plain', children }: PropsWithChildren<{
  icon?: IconName; title: string; note?: string | null; right?: ReactNode; onPress?: () => void; open?: boolean; tone?: 'plain' | 'red';
}>) {
  const top = (
      <View style={s.rowTop}>
        {icon ? <Icon name={icon} tint={tone === 'red' ? color.red : color.navy} /> : null}
        <View style={s.grow}>
          <Text style={[s.strong, tone === 'red' && { color: color.red }]}>{title}</Text>
          {note ? <Text style={s.soft}>{note}</Text> : null}
        </View>
        {right}
        {onPress ? <Icon name={open === undefined ? 'chevron-forward' : open ? 'chevron-up' : 'chevron-down'} size={18} tint={color.inkSoft} /> : null}
      </View>
  );
  if (open !== undefined) {
    return (
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onPress} style={({ pressed }) => pressed && s.pressed}>{top}</Pressable>
        {open ? children : null}
      </View>
    );
  }
  const inner = <>{top}{children}</>;
  return onPress
    ? <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.row, pressed && s.pressed]}>{inner}</Pressable>
    : <View style={s.row}>{inner}</View>;
}

/** A line inside a Row, such as one dose of a medicine. Lines up with the row's text, not its icon. */
export const Line = ({ title, note, right, children }: PropsWithChildren<{ title: string; note?: string | null; right?: ReactNode }>) => (
  <View style={{ paddingLeft: 36, gap: space.s }}>
    <View style={s.rowTop}>
      <Text style={[s.body, s.grow]}>{title}{note ? <Text style={s.soft}>{`  ${note}`}</Text> : null}</Text>
      {right}
    </View>
    {children}
  </View>
);

const TONES = {
  navy: [color.navyTint, color.navy], marigold: [color.marigoldTint, color.marigoldInk],
  green: [color.greenTint, color.green], red: [color.redTint, color.red],
} as const;
export type Tone = keyof typeof TONES;
export const Tag = ({ label, tone = 'navy' }: { label: string; tone?: Tone }) => (
  <Text style={[s.tag, { backgroundColor: TONES[tone][0], color: TONES[tone][1] }]}>{label}</Text>
);

export function Button({ label, onPress, kind = 'primary', icon, busy, disabled, big }: {
  label: string; onPress: () => void; kind?: 'primary' | 'quiet' | 'danger'; icon?: IconName; busy?: boolean; disabled?: boolean; big?: boolean;
}) {
  const off = disabled || busy;
  const fg = kind === 'quiet' ? color.navy : '#FFFFFF';
  const bg = { primary: color.navy, quiet: color.navyTint, danger: color.red }[kind];
  const down = { primary: color.navyPressed, quiet: color.line, danger: color.redPressed }[kind];
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ disabled: off, busy }} disabled={off} onPress={onPress}
      style={({ pressed }) => [s.button, big && s.buttonBig, { backgroundColor: pressed ? down : bg, opacity: disabled ? 0.45 : 1 }]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} tint={fg} size={big ? 28 : 20} /> : null}
      <Text style={[s.buttonText, { color: fg }, big && { fontSize: type.title }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, style, ...p }: TextInputProps & { label: string; hint?: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label} placeholderTextColor={color.inkSoft} {...p}
        onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[s.input, p.multiline && s.multiline, focus && s.inputFocus, style]}
      />
      {hint ? <Soft>{hint}</Soft> : null}
    </View>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T | null; options: readonly { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <View style={s.field} accessibilityRole="radiogroup" accessibilityLabel={label}>
      <Text style={s.label}>{label}</Text>
      <View style={s.choices}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on}
              onPress={() => onChange(o.value)} style={[s.choice, on && s.choiceOn]}>
              <Text style={[s.choiceText, on && { color: '#FFFFFF' }]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const Notice = ({ children, tone = 'red' }: PropsWithChildren<{ tone?: Tone }>) => (
  <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[s.notice, { backgroundColor: TONES[tone][0], color: TONES[tone][1] }]}>{children}</Text>
);
export const Failed = ({ error }: { error: Error | null }) => (error ? <Notice>{error.message}</Notice> : null);
export const Empty = ({ children }: PropsWithChildren) => <View style={s.row}><Soft>{children}</Soft></View>;

const Skeleton = () => (
  <View accessibilityLabel="Loading" style={{ gap: space.l }}>
    {[88, 148, 148].map((h, i) => <View key={i} style={[s.panel, { height: h, backgroundColor: color.line, opacity: 0.5 }]} />)}
  </View>
);

/** Loading, failed, or the content. Content already on screen survives a failed refresh, and says so. */
export function Load<T>({ q, children }: { q: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (q.data !== undefined) {
    return <>{q.isError ? <Notice tone="marigold">Showing what we last loaded. We could not refresh just now.</Notice> : null}{children(q.data)}</>;
  }
  if (q.isError) {
    return <View style={{ gap: space.m }}><Failed error={q.error} /><Button label="Try again" kind="quiet" onPress={() => { void q.refetch(); }} /></View>;
  }
  return <Skeleton />;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.ground },
  content: { paddingHorizontal: space.l, paddingBottom: space.xxl, gap: space.xl, width: '100%', maxWidth: 680, alignSelf: 'center' },
  footer: { backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.line, paddingTop: space.m, paddingHorizontal: space.l },
  footerIn: { width: '100%', maxWidth: 648, alignSelf: 'center' },
  grow: { flex: 1, gap: 2 },
  body: { fontSize: type.body, lineHeight: 23, color: color.ink },
  soft: { fontSize: type.small, lineHeight: 20, color: color.inkSoft },
  strong: { fontSize: type.body, lineHeight: 22, color: color.ink, fontWeight: '600' },
  title: { fontSize: type.large, lineHeight: 34, color: color.ink, fontWeight: '700', letterSpacing: -0.4 },
  section: { gap: space.s },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
  sectionTitle: { fontSize: type.lead, fontWeight: '700', color: color.ink },
  panel: { backgroundColor: color.surface, borderRadius: radius.panel, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  plain: { gap: space.m },
  row: { paddingHorizontal: space.l, paddingVertical: 14, gap: space.m, borderBottomWidth: 1, borderBottomColor: color.line, marginBottom: -1 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  pressed: { backgroundColor: color.navyTint },
  tag: { fontSize: type.small, fontWeight: '600', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, overflow: 'hidden' },
  button: { minHeight: 50, borderRadius: radius.control, paddingHorizontal: space.l, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s },
  buttonBig: { minHeight: 96 },
  buttonText: { fontSize: type.body, fontWeight: '700' },
  field: { gap: 6 },
  label: { fontSize: type.small, fontWeight: '600', color: color.ink },
  input: { minHeight: 50, borderWidth: 1, borderColor: '#8594A9', borderRadius: radius.control, paddingHorizontal: space.m, fontSize: type.body, color: color.ink, backgroundColor: color.surface },
  inputFocus: { borderColor: color.navy, borderWidth: 2 },
  multiline: { minHeight: 112, paddingTop: space.m, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  choice: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.control, borderWidth: 1, borderColor: '#8594A9', backgroundColor: color.surface },
  choiceOn: { backgroundColor: color.navy, borderColor: color.navy },
  choiceText: { fontSize: type.body, color: color.ink, fontWeight: '500' },
  notice: { fontSize: type.body, lineHeight: 22, padding: space.m, borderRadius: radius.control, overflow: 'hidden' },
});
