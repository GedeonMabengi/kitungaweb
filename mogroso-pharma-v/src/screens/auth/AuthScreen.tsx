// src/screens/auth/AuthScreen.tsx
// Premier lancement : création du compte administrateur. Ensuite : connexion.
import * as React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { KeyboardAwareScrollView } from '../../components/layout/KeyboardAwareScrollView';
import { AppLogo } from '../../components/layout/AppLogo';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/forms/FormField';
import AlertError from '../../components/forms/AlertError';
import { AuthRepo } from '../../data/repositories/auth.repo';
import { useSessionStore } from '../../store/session.store';
import { MIN_PASSWORD_LENGTH } from '../../lib/password';

export function AuthScreen({ mode, onSetupDone }: { mode: 'setup' | 'login'; onSetupDone: () => void }) {
    const { t } = useTranslation();
    const signIn = useSessionStore((s) => s.signIn);
    const isSetup = mode === 'setup';

    const [name, setName] = React.useState('');
    const [email, setEmail] = React.useState('');
    const [password, setPassword] = React.useState('');
    const [confirmation, setConfirmation] = React.useState('');
    const [error, setError] = React.useState<string | null>(null);
    const [processing, setProcessing] = React.useState(false);

    const submit = async () => {
        setError(null);
        if (isSetup) {
            if (!name.trim()) return setError(t('validation.nameRequired'));
            if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError(t('validation.emailInvalid'));
            if (password.length < MIN_PASSWORD_LENGTH) {
                return setError(t('validation.passwordTooShort', { n: MIN_PASSWORD_LENGTH }));
            }
            if (password !== confirmation) return setError(t('validation.passwordMismatch'));
        } else if (!email.trim() || !password) {
            return setError(t('auth.fillAllFields'));
        }

        setProcessing(true);
        try {
            const user = isSetup
                ? await AuthRepo.setupAdmin({ name, email, password })
                : await AuthRepo.login(email, password);
            if (isSetup) onSetupDone();
            signIn(user);
        } catch (e) {
            setError(e instanceof Error ? e.message : t('common.errorOccurred'));
        } finally {
            setPassword('');
            setConfirmation('');
            setProcessing(false);
        }
    };

    return (
        <SafeAreaView style={styles.safe}>
            <KeyboardAwareScrollView contentContainerStyle={styles.content}>
                <View style={styles.header}>
                    <AppLogo />
                    <Text style={styles.title}>{isSetup ? t('auth.setupTitle') : t('auth.loginTitle')}</Text>
                    <Text style={styles.subtitle}>{isSetup ? t('auth.setupSubtitle') : t('auth.loginSubtitle')}</Text>
                </View>

                {error ? <AlertError errors={[error]} /> : null}

                {isSetup ? (
                    <FormField label={t('common.name')}>
                        <Input value={name} onChangeText={setName} placeholder={t('users.fullName')} autoComplete="name" />
                    </FormField>
                ) : null}

                <FormField label={t('common.email')}>
                    <Input
                        value={email}
                        onChangeText={setEmail}
                        placeholder={t('users.emailPlaceholder')}
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        autoComplete="email"
                    />
                </FormField>

                <FormField label={t('users.password')}>
                    <Input
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry
                        autoCapitalize="none"
                        autoComplete={isSetup ? 'new-password' : 'current-password'}
                        onSubmitEditing={isSetup ? undefined : submit}
                    />
                </FormField>

                {isSetup ? (
                    <FormField label={t('users.passwordConfirmation')}>
                        <Input
                            value={confirmation}
                            onChangeText={setConfirmation}
                            secureTextEntry
                            autoCapitalize="none"
                            autoComplete="new-password"
                            onSubmitEditing={submit}
                        />
                    </FormField>
                ) : null}

                <Button onPress={submit} loading={processing} size="lg">
                    {isSetup ? t('auth.createAdmin') : t('auth.signIn')}
                </Button>
            </KeyboardAwareScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: '#FAFAFA' },
    content: { padding: 24, gap: 16, justifyContent: 'center' },
    header: { gap: 8, marginBottom: 8 },
    title: { fontSize: 24, fontWeight: '800', color: '#18181B', marginTop: 16 },
    subtitle: { fontSize: 14, color: '#71717A' },
});
