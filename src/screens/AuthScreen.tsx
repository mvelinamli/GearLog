import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/Button';
import { FormInput } from '../components/FormInput';
import { COLORS, RADIUS, SPACING } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { validateEmail, validatePassword } from '../utils/validators';

type AuthMode = 'login' | 'signup';

export function AuthScreen() {
  const { signIn, signUp, isConfigured } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handleSubmit = async () => {
    setErrorMessage(null);
    setInfoMessage(null);

    const emailErr = validateEmail(email);
    if (emailErr) {
      setErrorMessage(emailErr);
      return;
    }

    const passErr = validatePassword(password);
    if (passErr) {
      setErrorMessage(passErr);
      return;
    }

    if (mode === 'signup' && password !== confirmPassword) {
      setErrorMessage('Şifreler birbiriyle eşleşmiyor.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await signIn(email, password);
        if (res.error) setErrorMessage(res.error);
      } else {
        const res = await signUp(email, password);
        if (res.error) {
          setErrorMessage(res.error);
        } else if (res.needsEmailConfirmation) {
          setInfoMessage(
            'Hesabınız oluşturuldu ancak oturum otomatik açılmadı. Bu ortamda e-posta doğrulaması gerekiyorsa gelen kutunuzu kontrol edin; aksi halde e-posta ve şifrenizle doğrudan giriş yapmayı deneyin.'
          );
          setMode('login');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.hero}>
            <View style={styles.logoBadge}>
              <Ionicons name="settings-outline" size={34} color={COLORS.accent} />
            </View>
            <Text style={styles.brand}>GearLog</Text>
            <Text style={styles.subtitle}>
              Otomobil ve motosiklet bakım, kilometre ve fatura takip defteriniz
            </Text>
          </View>

          {!isConfigured ? (
            <View style={styles.configBanner} accessibilityRole="alert">
              <Ionicons name="warning-outline" size={20} color={COLORS.warning} />
              <Text style={styles.configBannerText}>
                Supabase bağlantı bilgileri (.env) henüz ayarlanmadı. Gerçek giriş ve
                kayıt için EXPO_PUBLIC_SUPABASE_URL ve EXPO_PUBLIC_SUPABASE_ANON_KEY
                değerlerini tanımlayın.
              </Text>
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.segmented} accessibilityRole="tablist">
              <Pressable
                onPress={() => switchMode('login')}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'login' }}
                style={[styles.tab, mode === 'login' && styles.tabActive]}
                testID="auth-tab-login"
              >
                <Text style={[styles.tabText, mode === 'login' && styles.tabTextActive]}>
                  Giriş Yap
                </Text>
              </Pressable>
              <Pressable
                onPress={() => switchMode('signup')}
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'signup' }}
                style={[styles.tab, mode === 'signup' && styles.tabActive]}
                testID="auth-tab-signup"
              >
                <Text style={[styles.tabText, mode === 'signup' && styles.tabTextActive]}>
                  Kayıt Ol
                </Text>
              </Pressable>
            </View>

            {mode === 'signup' ? (
              <Text style={styles.signupGuidance} testID="auth-signup-guidance">
                E-posta adresiniz ve şifrenizle hesap oluşturup hemen giriş
                yapabilirsiniz.
              </Text>
            ) : null}

            <FormInput
              label="E-posta Adresi"
              required
              value={email}
              onChangeText={setEmail}
              placeholder="ornek@eposta.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
              testID="auth-email-input"
            />

            <FormInput
              label="Şifre"
              required
              value={password}
              onChangeText={setPassword}
              placeholder="En az 6 karakter"
              secureTextEntry
              autoCapitalize="none"
              textContentType={mode === 'signup' ? 'newPassword' : 'password'}
              testID="auth-password-input"
            />

            {mode === 'signup' ? (
              <FormInput
                label="Şifre Tekrar"
                required
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Şifrenizi tekrar girin"
                secureTextEntry
                autoCapitalize="none"
                textContentType="newPassword"
                testID="auth-confirm-password-input"
              />
            ) : null}

            {errorMessage ? (
              <View style={styles.errorBox} accessibilityRole="alert">
                <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
                <Text style={styles.errorText}>{errorMessage}</Text>
              </View>
            ) : null}

            {infoMessage ? (
              <View
                style={styles.infoBox}
                accessibilityRole="summary"
                testID="auth-info-box"
              >
                <Ionicons name="checkmark-circle" size={18} color={COLORS.success} />
                <Text style={styles.infoText}>{infoMessage}</Text>
              </View>
            ) : null}

            <Button
              title={mode === 'login' ? 'Giriş Yap' : 'Hesap Oluştur'}
              onPress={handleSubmit}
              variant="accent"
              loading={submitting}
              style={styles.submitBtn}
              testID="auth-submit-button"
            />
          </View>

          <Text style={styles.footerNote}>
            Verileriniz Supabase Row Level Security ile yalnızca sizin hesabınıza özel
            olarak korunur.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.primary,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  hero: {
    alignItems: 'center',
    marginBottom: SPACING.xxl,
  },
  logoBadge: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  brand: {
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.white,
    letterSpacing: 0.5,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    color: '#CBD5E1',
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 300,
  },
  configBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    backgroundColor: COLORS.warningSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    marginBottom: SPACING.lg,
  },
  configBannerText: {
    flex: 1,
    fontSize: 13,
    color: COLORS.warning,
    lineHeight: 18,
    fontWeight: '500',
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.xl,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADIUS.md,
    padding: 4,
    marginBottom: SPACING.lg,
  },
  tab: {
    flex: 1,
    minHeight: 40,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: COLORS.surface,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  tabTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  signupGuidance: {
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 19,
    marginBottom: SPACING.md,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.dangerSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.md,
  },
  errorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '500',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    backgroundColor: COLORS.successSoft,
    padding: SPACING.md,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.md,
  },
  infoText: {
    flex: 1,
    color: COLORS.success,
    fontSize: 13,
    fontWeight: '500',
  },
  submitBtn: {
    marginTop: SPACING.xs,
  },
  footerNote: {
    marginTop: SPACING.xl,
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18,
  },
});
