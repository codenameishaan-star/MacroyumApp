import { type Href, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, type TextInputInstance, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { AuthLayout, authStyles, LinkButton, Notice, SetupNeeded, TextField } from '@/components/auth-ui';
import { usePalette } from '@/constants/macroyum-palette';
import { authErrorMessage, sendPasswordReset, signIn, useAuth, validateEmail } from '@/lib/auth';

export default function SignInScreen() {
  const router = useRouter();
  const colors = usePalette();
  const auth = useAuth();

  const [mode, setMode] = useState<'sign_in' | 'reset'>('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const emailError = submitted ? validateEmail(email) : null;
  const passwordError = submitted && mode === 'sign_in' && !password ? 'Enter your password.' : null;

  const switchMode = (next: 'sign_in' | 'reset') => {
    setMode(next);
    setSubmitted(false);
    setError(null);
    setResetSentTo(null);
  };

  const submitSignIn = async () => {
    setSubmitted(true);
    setError(null);
    if (validateEmail(email) || !password) return;
    setBusy(true);
    try {
      await signIn(email, password);
      if (router.canGoBack()) router.back();
      else router.replace('/' as Href);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async () => {
    setSubmitted(true);
    setError(null);
    setResetSentTo(null);
    if (validateEmail(email)) return;
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setResetSentTo(email.trim());
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const isReset = mode === 'reset';

  return (
    <AuthLayout
      colors={colors}
      title={isReset ? 'Reset your password' : 'Welcome back'}
      subtitle={
        isReset
          ? 'Enter your account email and we’ll send you a link to choose a new password.'
          : 'Sign in with your email and password.'
      }>
      {auth.status === 'not_configured' ? (
        <SetupNeeded colors={colors} />
      ) : (
        <View style={authStyles.form}>
          {error && (
            <Notice kind="error" colors={colors}>
              {error}
            </Notice>
          )}
          {isReset && resetSentTo && (
            <Notice kind="success" title="Check your email" colors={colors}>
              {`If an account exists for ${resetSentTo}, we’ve sent a password reset link. Open it, choose a new password, then come back and sign in. Check your spam folder if you don’t see it.`}
            </Notice>
          )}

          <TextField
            label="Email"
            colors={colors}
            value={email}
            onChangeText={setEmail}
            error={emailError}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            textContentType={isReset ? 'emailAddress' : 'username'}
            returnKeyType={isReset ? 'send' : 'next'}
            placeholder="name@example.com"
            onSubmitEditing={isReset ? submitReset : () => passwordRef.current?.focus()}
            submitBehavior={isReset ? 'blurAndSubmit' : 'submit'}
          />

          {!isReset && (
            <TextField
              ref={passwordRef}
              label="Password"
              password
              colors={colors}
              value={password}
              onChangeText={setPassword}
              error={passwordError}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="current-password"
              textContentType="password"
              returnKeyType="go"
              placeholder="Your password"
              onSubmitEditing={submitSignIn}
            />
          )}

          <View style={authStyles.actions}>
            <ActionButton
              label={isReset ? 'Send reset link' : 'Sign in'}
              variant="primary"
              onPress={isReset ? submitReset : submitSignIn}
              loading={busy}
              colors={colors}
            />
          </View>

          <View style={authStyles.switchRow}>
            <LinkButton
              label={isReset ? 'Back to sign in' : 'Forgot password?'}
              onPress={() => switchMode(isReset ? 'sign_in' : 'reset')}
              colors={colors}
            />
          </View>
        </View>
      )}

      <View style={authStyles.switchRow}>
        <Text style={[authStyles.switchText, { color: colors.textSecondary }]}>New to Macroyum? </Text>
        <LinkButton label="Create an account" onPress={() => router.replace('/account/sign-up')} colors={colors} />
      </View>
      <Text style={[authStyles.privacy, { color: colors.textSecondary }]}>
        Your account is only used to sign you in. Saved scans and taste picks stay on this phone and aren’t uploaded.
      </Text>
    </AuthLayout>
  );
}
