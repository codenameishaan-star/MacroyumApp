import { type Href, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, type TextInputInstance, View } from 'react-native';

import { ActionButton } from '@/components/action-button';
import { AuthLayout, authStyles, LinkButton, Notice, SetupNeeded, TextField } from '@/components/auth-ui';
import { usePalette } from '@/constants/macroyum-palette';
import {
  authErrorMessage,
  MIN_PASSWORD_LENGTH,
  refreshUser,
  resendVerification,
  signUp,
  useAuth,
  validateConfirm,
  validateEmail,
  validateNewPassword,
} from '@/lib/auth';

export default function SignUpScreen() {
  const router = useRouter();
  const colors = usePalette();
  const auth = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // After the account is created: which email we sent the link to.
  const [created, setCreated] = useState<{ email: string; sent: boolean } | null>(null);
  const [checkMessage, setCheckMessage] = useState<{ kind: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);

  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const emailError = submitted ? validateEmail(email) : null;
  const passwordError = submitted ? validateNewPassword(password) : null;
  const confirmError = submitted ? validateConfirm(password, confirm) : null;

  const submit = async () => {
    setSubmitted(true);
    setError(null);
    if (validateEmail(email) || validateNewPassword(password) || validateConfirm(password, confirm)) return;
    setBusy(true);
    try {
      const { verificationSent } = await signUp(email, password);
      setCreated({ email: email.trim(), sent: verificationSent });
      setPassword('');
      setConfirm('');
      // Onboarding: ask about allergies first; Save or Skip returns to the "Check your email" step below.
      router.push('/account/avoid?onboarding=1' as Href);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const checkVerified = async () => {
    setChecking(true);
    setCheckMessage(null);
    try {
      const verified = await refreshUser();
      setCheckMessage(
        verified
          ? { kind: 'success', text: 'Your email is verified. You’re all set!' }
          : { kind: 'info', text: 'Not verified yet. Tap the link in the email, then try again.' }
      );
    } catch (e) {
      setCheckMessage({ kind: 'error', text: authErrorMessage(e) });
    } finally {
      setChecking(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setCheckMessage(null);
    try {
      await resendVerification();
      setCheckMessage({ kind: 'success', text: `We sent another verification email to ${created?.email}.` });
    } catch (e) {
      setCheckMessage({ kind: 'error', text: authErrorMessage(e) });
    } finally {
      setResending(false);
    }
  };

  // ----- Step 2: account created -----
  if (created) {
    const verified = auth.status === 'signed_in' && auth.user.emailVerified;
    return (
      <AuthLayout colors={colors} title={verified ? 'You’re verified' : 'Check your email'}>
        {verified ? (
          <Notice kind="success" title="Account ready" colors={colors}>
            {`${created.email} is verified. You’re signed in.`}
          </Notice>
        ) : created.sent ? (
          <Notice kind="success" title="Account created" colors={colors}>
            {`We sent a verification link to ${created.email}.`}
          </Notice>
        ) : (
          <Notice kind="error" title="Account created, but the email didn’t send" colors={colors}>
            {`Your account for ${created.email} was created. Tap “Resend email” to try sending the verification link again.`}
          </Notice>
        )}

        {!verified && (
          <View style={authStyles.form}>
            <Text style={{ color: colors.text, fontSize: 16, lineHeight: 24 }}>
              {'What to do next:\n'}
              {'1. Open the email from Firebase (check your spam or junk folder too).\n'}
              {'2. Tap the verification link — it opens in your browser.\n'}
              {'3. Come back here and tap “I’ve verified my email”.'}
            </Text>
            {checkMessage && (
              <Notice kind={checkMessage.kind} colors={colors}>
                {checkMessage.text}
              </Notice>
            )}
            <View style={authStyles.actions}>
              <ActionButton label="I’ve verified my email" variant="primary" onPress={checkVerified} loading={checking} colors={colors} />
            </View>
            <View style={authStyles.actions}>
              <ActionButton label="Resend email" variant="secondary" onPress={resend} loading={resending} colors={colors} />
            </View>
          </View>
        )}

        <View style={authStyles.actions}>
          <ActionButton
            label={verified ? 'Continue' : 'Continue to Macroyum'}
            variant={verified ? 'primary' : 'secondary'}
            onPress={() => router.dismissTo('/' as Href)}
            colors={colors}
          />
        </View>
        {!verified && (
          <Text style={[authStyles.privacy, { color: colors.textSecondary }]}>
            You can keep using Macroyum while you verify. You can also verify later from Your account.
          </Text>
        )}
      </AuthLayout>
    );
  }

  // ----- Step 1: form -----
  return (
    <AuthLayout
      colors={colors}
      title="Create your account"
      step="Step 1 of 2"
      subtitle="Sign up with your email. Your saved scans and taste picks stay on this phone.">
      {auth.status === 'not_configured' ? (
        <SetupNeeded colors={colors} />
      ) : (
        <View style={authStyles.form}>
          {error && (
            <Notice kind="error" colors={colors}>
              {error}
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
            textContentType="emailAddress"
            returnKeyType="next"
            placeholder="name@example.com"
            onSubmitEditing={() => passwordRef.current?.focus()}
            submitBehavior="submit"
          />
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
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
            onSubmitEditing={() => confirmRef.current?.focus()}
            submitBehavior="submit"
          />
          <TextField
            ref={confirmRef}
            label="Confirm password"
            password
            colors={colors}
            value={confirm}
            onChangeText={setConfirm}
            error={confirmError}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            placeholder="Re-enter your password"
            onSubmitEditing={submit}
          />
          <View style={authStyles.actions}>
            <ActionButton label="Create account" variant="primary" onPress={submit} loading={busy} colors={colors} />
          </View>
        </View>
      )}

      <View style={authStyles.switchRow}>
        <Text style={[authStyles.switchText, { color: colors.textSecondary }]}>Already have an account? </Text>
        <LinkButton label="Sign in" onPress={() => router.replace('/account/sign-in')} colors={colors} />
      </View>
    </AuthLayout>
  );
}
