// src/screens/auth/LockScreen.tsx
// Affiché après une inactivité : empreinte digitale si disponible, sinon mot de passe.
import * as React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import * as LocalAuthentication from 'expo-local-authentication';
import { Fingerprint, Lock } from 'lucide-react-native';

import { KeyboardAwareScrollView } from '../../components/layout/KeyboardAwareScrollView';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/forms/FormField';
import AlertError from '../../components/forms/AlertError';
import { AuthRepo } from '../../data/repositories/auth.repo';
import { useSessionStore } from '../../store/session.store';

export function LockScreen() {
    const { t } = useTranslation();
    const user = useSessionStore((s) => s.user);
    const unlock = useSessionStore((s) => s.unlock);
    const signOut = useSessionStore((s) => s.signOut);

    const [password, setPassword] = React.useState('');
    const [error, setError] = React.useState<string | null>(null);
    const [processing, setProcessing] = React.useState(false);
    const [biometricAvailable, setBiometricAvailable] = React.useState(false);

    const tryBiometric = React.useCallback(async () => {
        const result = await LocalAuthentication.authenticateAsync({
            promptMessage: t('auth.unlockPrompt'),
            cancelLabel: t('common.cancel'),
            disableDeviceFallback: false,
        });
        if (result.success) unlock();
    }, [t, unlock]);

    React.useEffect(() => {
        (async () => {
            const available =
                (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
            setBiometricAvailable(available);
            if (available) tryBiometric();
        })();
    }, [tryBiometric]);

    const submit = async () => {
        if (!user || !password) return;
        setError(null);
        setProcessing(true);
        const ok = await AuthRepo.checkPassword(user.id, password);
        setProcessing(false);
        setPassword('');
        if (ok) unlock();
        else setError(t('auth.wrongPassword'));
    };

    return (
        <SafeAreaView style={styles.safe}>
            <KeyboardAwareScrollView contentContainerStyle={styles.content}>
                <View style={styles.header}>
                    <View style={styles.icon}>
                        <Lock size={28} color="#18181B" />
                    </View>
                    <Text style={styles.title}>{t('auth.lockedTitle')}</Text>
                    <Text style={styles.subtitle}>{t('auth.lockedSubtitle', { name: user?.name ?? '' })}</Text>
                </View>

                {error ? <AlertError errors={[error]} /> : null}

                {biometricAvailable ? (
                    <Button
                        variant="outline"
                        onPress={tryBiometric}
                        leftIcon={<Fingerprint size={18} color="#18181B" />}
                        size="lg"
                    >
                        {t('auth.useFingerprint')}
                    </Button>
                ) : null}

                <FormField label={t('users.password')}>
                    <Input
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry
                        autoCapitalize="none"
                        autoComplete="current-password"
                        onSubmitEditing={submit}
                    />
                </FormField>
                <Button onPress={submit} loading={processing} size="lg">
                    {t('auth.unlock')}
                </Button>
                <Button variant="ghost" onPress={signOut}>
                    {t('userMenu.logout')}
                </Button>
            </KeyboardAwareScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: '#FAFAFA' },
    content: { padding: 24, gap: 16, justifyContent: 'center' },
    header: { alignItems: 'center', gap: 8, marginBottom: 8 },
    icon: {
        width: 64,
        height: 64,
        borderRadius: 20,
        backgroundColor: '#F4F4F5',
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: { fontSize: 22, fontWeight: '800', color: '#18181B', textAlign: 'center' },
    subtitle: { fontSize: 14, color: '#71717A', textAlign: 'center' },
});
