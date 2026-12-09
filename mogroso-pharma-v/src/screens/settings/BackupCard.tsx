// src/screens/settings/BackupCard.tsx
import * as React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CloudUpload, History } from 'lucide-react-native';

import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import AlertError from '../../components/forms/AlertError';
import {
    backupNow,
    lastUploadAt,
    listDriveBackups,
    restoreFromDrive,
    type DriveBackup,
} from '../../lib/backup';
import { formatDate } from '../../lib/date';
import { seedDatabase } from '../../data/db/seed';
import { useSessionStore } from '../../store/session.store';

const P = { fg: '#18181B', muted: '#71717A', border: '#E4E4E7', emerald: '#047857' };

export function BackupCard() {
    const { t } = useTranslation();
    const signOut = useSessionStore((s) => s.signOut);
    const [lastUpload, setLastUpload] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState<'backup' | 'list' | 'restore' | null>(null);
    const [message, setMessage] = React.useState<string | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [backups, setBackups] = React.useState<DriveBackup[] | null>(null);

    React.useEffect(() => {
        lastUploadAt().then(setLastUpload);
    }, []);

    const run = async (kind: 'backup' | 'list', action: () => Promise<void>) => {
        setBusy(kind);
        setError(null);
        setMessage(null);
        try {
            await action();
        } catch (e) {
            setError(e instanceof Error ? e.message : t('common.errorOccurred'));
        } finally {
            setBusy(null);
        }
    };

    const doBackup = () =>
        run('backup', async () => {
            const outcome = await backupNow(true);
            if (outcome.uploaded) {
                setMessage(t('backup.uploaded'));
                setLastUpload(await lastUploadAt());
            } else {
                setMessage(t('backup.localOnly'));
                if (outcome.error) setError(outcome.error);
            }
        });

    const loadBackups = () => run('list', async () => setBackups(await listDriveBackups()));

    const confirmRestore = (backup: DriveBackup) =>
        Alert.alert(t('backup.restoreTitle'), t('backup.restoreConfirm', { date: formatDate(backup.createdTime, true) }), [
            { text: t('common.cancel'), style: 'cancel' },
            {
                text: t('backup.restore'),
                style: 'destructive',
                onPress: async () => {
                    setBusy('restore');
                    setError(null);
                    try {
                        await restoreFromDrive(backup);
                        await seedDatabase();
                        Alert.alert(t('backup.restoreTitle'), t('backup.restored'));
                        signOut();
                    } catch (e) {
                        setError(e instanceof Error ? e.message : t('common.errorOccurred'));
                    } finally {
                        setBusy(null);
                    }
                },
            },
        ]);

    return (
        <Card>
            <CardContent>
                <Text style={styles.h2}>{t('backup.title')}</Text>
                <Text style={styles.muted}>{t('backup.hint')}</Text>
                <Text style={styles.muted}>
                    {lastUpload
                        ? t('backup.lastUpload', { date: formatDate(lastUpload, true) })
                        : t('backup.neverUploaded')}
                </Text>

                <View style={{ gap: 10, marginTop: 14 }}>
                    {error ? <AlertError errors={[error]} /> : null}
                    {message ? <Text style={styles.success}>{message}</Text> : null}
                    <Button
                        onPress={doBackup}
                        loading={busy === 'backup'}
                        leftIcon={<CloudUpload size={16} color="#FAFAFA" />}
                    >
                        {t('backup.backupNow')}
                    </Button>
                    <Button
                        variant="outline"
                        onPress={loadBackups}
                        loading={busy === 'list'}
                        leftIcon={<History size={16} color="#18181B" />}
                    >
                        {t('backup.restoreFromDrive')}
                    </Button>

                    {backups ? (
                        backups.length === 0 ? (
                            <Text style={styles.muted}>{t('backup.noRemoteBackups')}</Text>
                        ) : (
                            backups.map((b) => (
                                <Pressable
                                    key={b.id}
                                    disabled={busy !== null}
                                    onPress={() => confirmRestore(b)}
                                    style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
                                >
                                    <Text style={styles.rowTitle}>{formatDate(b.createdTime, true)}</Text>
                                    <Text style={styles.muted}>
                                        {b.size ? t('backup.sizeKb', { n: Math.round(Number(b.size) / 1024) }) : b.name}
                                    </Text>
                                </Pressable>
                            ))
                        )
                    ) : null}
                </View>
            </CardContent>
        </Card>
    );
}

const styles = StyleSheet.create({
    h2: { fontSize: 18, fontWeight: '700', color: P.fg },
    muted: { fontSize: 13, color: P.muted, marginTop: 4 },
    success: { fontSize: 13, color: P.emerald },
    row: {
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: P.border,
        backgroundColor: '#F9FAFB',
    },
    rowTitle: { fontSize: 14, fontWeight: '600', color: P.fg },
});
