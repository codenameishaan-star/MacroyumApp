import { type Href, useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { forwardRef, type ReactNode, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Type, type PaletteColors } from '@/constants/macroyum-palette';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { missingFirebaseEnv } from '@/lib/firebase';

/** Shared layout for the account screens: close button, title, keyboard-safe scrolling. */
export function AuthLayout({
  colors,
  title,
  subtitle,
  step,
  children,
}: {
  colors: PaletteColors;
  title: string;
  subtitle?: string;
  /** Onboarding progress, e.g. "Step 1 of 2". */
  step?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close"
            accessibilityHint="Goes back to the previous screen"
            hitSlop={8}
            style={({ pressed }) => [
              styles.closeButton,
              { backgroundColor: colors.card, borderColor: colors.cardBorder },
              pressed && styles.pressed,
            ]}>
            <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} size={16} weight="bold" tintColor={colors.text} />
          </Pressable>

          <View style={styles.heading}>
            <View style={[styles.logo, { backgroundColor: colors.accent }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <SymbolView name={{ ios: 'leaf.fill', android: 'eco', web: 'eco' }} size={18} tintColor={colors.onAccent} />
            </View>
            {step ? <Text style={[Type.label, { color: colors.brandText }]}>{step}</Text> : null}
            <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
              {title}
            </Text>
            {subtitle ? <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{subtitle}</Text> : null}
          </View>

          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type FieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  error?: string | null;
  colors: PaletteColors;
  /** Shows a Show/Hide toggle and hides the text by default. */
  password?: boolean;
};

export const TextField = forwardRef<TextInputInstance, FieldProps>(function TextField(
  { label, error, colors, password = false, ...inputProps },
  ref
) {
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.errorText : focused ? colors.primary : colors.cardBorder;

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      <View style={[styles.inputWrap, { backgroundColor: colors.card, borderColor }]}>
        <TextInput
          ref={ref}
          {...inputProps}
          secureTextEntry={password && hidden}
          accessibilityLabel={label}
          accessibilityHint={error ?? inputProps.accessibilityHint}
          placeholderTextColor={colors.textSecondary}
          onFocus={(e) => {
            setFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            inputProps.onBlur?.(e);
          }}
          style={[styles.input, { color: colors.text }]}
        />
        {password && (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? `Show ${label.toLowerCase()}` : `Hide ${label.toLowerCase()}`}
            hitSlop={8}
            style={styles.showButton}>
            <Text style={[styles.showText, { color: colors.brandText }]}>{hidden ? 'Show' : 'Hide'}</Text>
          </Pressable>
        )}
      </View>
      {error ? (
        <Text style={[styles.fieldError, { color: colors.errorText }]} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
});

/** A message box: error (red), success (green) or info (neutral). */
export function Notice({
  kind,
  title,
  children,
  colors,
}: {
  kind: 'error' | 'success' | 'info';
  title?: string;
  children: ReactNode;
  colors: PaletteColors;
}) {
  const tone =
    kind === 'error'
      ? { bg: colors.errorBackground, fg: colors.errorText, icon: { ios: 'exclamationmark.circle.fill', android: 'error', web: 'error' } as const }
      : kind === 'success'
        ? { bg: colors.successBackground, fg: colors.successText, icon: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' } as const }
        : { bg: colors.chip, fg: colors.chipText, icon: { ios: 'info.circle.fill', android: 'info', web: 'info' } as const };

  return (
    <View
      style={[styles.notice, { backgroundColor: tone.bg }]}
      accessibilityRole={kind === 'error' ? 'alert' : undefined}
      accessibilityLiveRegion="polite">
      <SymbolView name={tone.icon} size={20} tintColor={tone.fg} />
      <View style={styles.flex}>
        {title ? <Text style={[styles.noticeTitle, { color: tone.fg }]}>{title}</Text> : null}
        <Text style={[styles.noticeBody, { color: tone.fg }]}>{children}</Text>
      </View>
    </View>
  );
}

/** Shown on account screens when the Firebase environment variables aren't filled in. */
export function SetupNeeded({ colors }: { colors: PaletteColors }) {
  return (
    <Notice kind="info" title="Accounts aren’t set up yet" colors={colors}>
      {`Add your Firebase web-app settings to .env.local (see .env.example), then restart the dev server with "npx expo start -c".\n\nMissing: ${missingFirebaseEnv.join(', ')}`}
    </Notice>
  );
}

export function LinkButton({
  label,
  onPress,
  colors,
  hint,
}: {
  label: string;
  onPress: () => void;
  colors: PaletteColors;
  hint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={8}
      style={({ pressed }) => [styles.link, pressed && styles.pressedText]}>
      <Text style={[styles.linkText, { color: colors.brandText }]}>{label}</Text>
    </Pressable>
  );
}

export const authStyles = StyleSheet.create({
  form: {
    gap: Spacing.three,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.three,
    marginTop: Spacing.two,
  },
  switchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.three,
  },
  switchText: {
    fontSize: 15,
  },
  privacy: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: Spacing.four,
  },
});

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.six,
    gap: Spacing.four,
  },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    gap: Spacing.two,
    maxWidth: MaxContentWidth,
  },
  logo: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-8deg' }],
    marginBottom: Spacing.one,
  },
  title: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 23,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 15,
    fontWeight: '600',
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingHorizontal: Spacing.three,
  },
  input: {
    flex: 1,
    fontSize: 17,
    paddingVertical: Spacing.three,
  },
  showButton: {
    paddingLeft: Spacing.three,
    minHeight: 44,
    justifyContent: 'center',
  },
  showText: {
    fontSize: 15,
    fontWeight: '600',
  },
  fieldError: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
  },
  notice: {
    flexDirection: 'row',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: 16,
  },
  noticeTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 2,
  },
  noticeBody: {
    fontSize: 15,
    lineHeight: 21,
  },
  link: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: Spacing.one,
  },
  linkText: {
    fontSize: 15,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.8,
  },
  pressedText: {
    opacity: 0.6,
  },
});
