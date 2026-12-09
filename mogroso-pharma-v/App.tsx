// App.tsx
import 'react-native-gesture-handler';
import { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    AppState,
    KeyboardAvoidingView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';

import { loadSavedLanguage } from './src/i18n';
import { getDb } from './src/data/db/client';
import { seedDatabase } from './src/data/db/seed';
import { AuthRepo } from './src/data/repositories/auth.repo';
import { useSessionStore } from './src/store/session.store';
import { RootNavigator } from './src/navigation/RootNavigator';
import { AuthScreen } from './src/screens/auth/AuthScreen';
import { LockScreen } from './src/screens/auth/LockScreen';
import { autoBackupIfDue } from './src/lib/backup';

/** Au-delà de ce temps en arrière-plan, l'application se verrouille. */
const LOCK_AFTER_MS = 5 * 60 * 1000;

export default function App() {
    const [ready, setReady] = useState(false);
    const [needsSetup, setNeedsSetup] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { t } = useTranslation();
    const user = useSessionStore((s) => s.user);
    const locked = useSessionStore((s) => s.locked);
    const backgroundSince = useRef<number | null>(null);

    useEffect(() => {
        (async () => {
            try {
                await loadSavedLanguage();
                await getDb();
                await seedDatabase();
                setNeedsSetup(await AuthRepo.needsSetup());
                setReady(true);
            } catch (e) {
                console.error('[App] init error', e);
                setError(e instanceof Error ? e.message : String(e));
            }
        })();
    }, []);

    // Une fois connecté : sauvegarde Drive automatique si elle est due (silencieuse, sans fenêtre Google).
    useEffect(() => {
        if (user) autoBackupIfDue().catch((e) => console.warn('[backup] auto', e));
    }, [user]);

    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'background') {
                backgroundSince.current = Date.now();
            } else if (state === 'active' && backgroundSince.current !== null) {
                if (Date.now() - backgroundSince.current > LOCK_AFTER_MS) useSessionStore.getState().lock();
                backgroundSince.current = null;
            }
        });
        return () => subscription.remove();
    }, []);

    if (error) {
        return (
            <SafeAreaProvider>
                <View style={styles.center}>
                    <Text style={styles.errorTitle}>{t('app.initError')}</Text>
                    <Text style={styles.errorMsg}>{error}</Text>
                </View>
            </SafeAreaProvider>
        );
    }

    if (!ready) {
        return (
            <SafeAreaProvider>
                <View style={styles.center}>
                    <ActivityIndicator size="large" />
                    <Text style={styles.loading}>{t('app.loading')}</Text>
                </View>
            </SafeAreaProvider>
        );
    }

    return (
        <SafeAreaProvider>
            <StatusBar style="dark" />
            <KeyboardAvoidingView style={styles.flex} behavior="padding">
                {!user ? (
                    <AuthScreen mode={needsSetup ? 'setup' : 'login'} onSetupDone={() => setNeedsSetup(false)} />
                ) : locked ? (
                    <LockScreen />
                ) : (
                    <NavigationContainer>
                        <RootNavigator />
                    </NavigationContainer>
                )}
            </KeyboardAvoidingView>
        </SafeAreaProvider>
    );
}

const styles = StyleSheet.create({
    flex: { flex: 1 },
    center: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        backgroundColor: '#FAFAFA',
    },
    loading: { marginTop: 12, color: '#71717A' },
    errorTitle: { fontSize: 18, fontWeight: '700', color: '#DC2626' },
    errorMsg: { marginTop: 8, color: '#71717A', textAlign: 'center' },
});
