// src/screens/settings/ProfileScreen.tsx
// Écran « Paramètres » : réglages de la pharmacie et préférences de l'appareil.
import * as React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { Chip } from '../../components/ui/Chip';
import { Input } from '../../components/ui/Input';
import { FormField } from '../../components/forms/FormField';
import AlertError from '../../components/forms/AlertError';
import { SettingsRepo } from '../../data/repositories/settings.repo';
import { useOrganizationStore } from '../../store/organization.store';
import { useAuthorization } from '../../lib/authorization';
import { parseAmount } from '../../lib/currency';
import { setLanguage, type Language } from '../../i18n';
import { BackupCard } from './BackupCard';

const P = { bg: '#FAFAFA', fg: '#18181B', muted: '#71717A', emerald: '#047857' };

const LANGUAGES: { code: Language; label: string }[] = [
    { code: 'fr', label: 'Français' },
    { code: 'en', label: 'English' },
];

export default function ProfileScreen() {
    const { t, i18n } = useTranslation();
    const orgId = useOrganizationStore((s) => s.organization?.id ?? null);
    const { hasPermission } = useAuthorization();
    const canManage = hasPermission('settings.manage');

    const [alertDays, setAlertDays] = React.useState('');
    const [error, setError] = React.useState<string | null>(null);
    const [saved, setSaved] = React.useState(false);

    React.useEffect(() => {
        SettingsRepo.expiryAlertDays(orgId).then((d) => setAlertDays(String(d)));
    }, [orgId]);

    const save = async () => {
        setSaved(false);
        const days = parseAmount(alertDays);
        if (days === null || !Number.isInteger(days) || days < 1 || days > 730) {
            setError(t('settings.alertDaysInvalid'));
            return;
        }
        setError(null);
        await SettingsRepo.setExpiryAlertDays(orgId, days);
        setSaved(true);
    };

    return (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Card>
                <CardContent>
                    <Text style={styles.h2}>{t('settings.expiryAlerts')}</Text>
                    <Text style={styles.muted}>{t('settings.expiryAlertsHint')}</Text>
                    <View style={{ gap: 12, marginTop: 14 }}>
                        {error ? <AlertError errors={[error]} /> : null}
                        <FormField label={t('settings.alertDays')}>
                            <Input
                                value={alertDays}
                                onChangeText={(v) => {
                                    setAlertDays(v);
                                    setSaved(false);
                                }}
                                keyboardType="number-pad"
                                editable={canManage}
                            />
                        </FormField>
                        {canManage ? (
                            <Button onPress={save}>{t('common.save')}</Button>
                        ) : (
                            <Text style={styles.muted}>{t('settings.adminOnly')}</Text>
                        )}
                        {saved ? <Text style={styles.success}>{t('settings.saved')}</Text> : null}
                    </View>
                </CardContent>
            </Card>

            <Card>
                <CardContent>
                    <Text style={styles.h2}>{t('userMenu.language')}</Text>
                    <View style={styles.chips}>
                        {LANGUAGES.map((lang) => (
                            <Chip
                                key={lang.code}
                                label={lang.label}
                                selected={i18n.language === lang.code}
                                onPress={() => setLanguage(lang.code)}
                            />
                        ))}
                    </View>
                </CardContent>
            </Card>

            {canManage ? <BackupCard /> : null}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    content: { padding: 16, gap: 16, paddingBottom: 40, backgroundColor: P.bg },
    h2: { fontSize: 18, fontWeight: '700', color: P.fg },
    muted: { fontSize: 13, color: P.muted, marginTop: 4 },
    success: { fontSize: 13, color: P.emerald },
    chips: { flexDirection: 'row', gap: 8, marginTop: 12 },
});
