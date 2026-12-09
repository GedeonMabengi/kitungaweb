// src/screens/sales/pos/SaleSuccessModal.tsx
import * as React from 'react';
import { Alert, Modal, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Printer } from 'lucide-react-native';

import { Button } from '../../../components/ui/Button';
import AlertError from '../../../components/forms/AlertError';
import { SalesRepo } from '../../../data/repositories/sales.repo';
import { PrinterService } from '../../../lib/printerNative';
import { SystemPrinterService } from '../../../lib/systemPrinter';
import type { SaleResult } from './CheckoutSheet';

export function SaleSuccessModal({
    sale,
    organizationName,
    formatCurrency,
    onClose,
}: {
    sale: SaleResult | null;
    organizationName: string;
    formatCurrency: (n: number) => string;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const [printing, setPrinting] = React.useState(false);
    const [printError, setPrintError] = React.useState<string | null>(null);

    const printReceipt = async (mode: 'bluetooth' | 'system') => {
        if (!sale || printing) return;
        setPrintError(null);
        setPrinting(true);
        try {
            const { sale: row, items } = await SalesRepo.find(sale.sale_id);
            if (!row) throw new Error(t('pos.saleNotFoundForPrint'));
            if (mode === 'system') {
                await SystemPrinterService.printReceipt(row, items, organizationName, formatCurrency);
            } else {
                const result = await PrinterService.printReceipt(row, items, organizationName, formatCurrency);
                if (!result.success) setPrintError(result.error ?? t('printer.printFailed'));
            }
        } catch (e) {
            setPrintError(e instanceof Error ? e.message : t('printer.printError'));
        } finally {
            setPrinting(false);
        }
    };

    const choosePrintMode = () =>
        Alert.alert(t('printer.modeTitle'), t('printer.modeMessage'), [
            { text: t('printer.modeBluetooth'), onPress: () => void printReceipt('bluetooth') },
            { text: t('printer.modeSystem'), onPress: () => void printReceipt('system') },
            { text: t('common.cancel'), style: 'cancel' },
        ]);

    const close = () => {
        setPrintError(null);
        onClose();
    };

    return (
        <Modal visible={!!sale} transparent animationType="fade" onRequestClose={close} statusBarTranslucent>
            <View style={styles.overlay}>
                <View style={styles.card}>
                    <View style={styles.iconWrap}>
                        <CheckCircle2 size={48} color="#047857" />
                    </View>
                    <Text style={styles.title}>{t('pos.saleRecorded')}</Text>
                    <Text style={styles.ref}>{sale?.reference}</Text>
                    <Text style={styles.total}>{sale ? formatCurrency(sale.total) : ''}</Text>

                    {printError ? (
                        <View style={{ marginTop: 12, width: '100%' }}>
                            <AlertError errors={[printError]} title={t('printer.printing')} />
                        </View>
                    ) : null}

                    <View style={styles.actions}>
                        <Button variant="outline" onPress={close} style={{ flex: 1 }}>
                            {t('common.close')}
                        </Button>
                        <Button
                            onPress={choosePrintMode}
                            loading={printing}
                            leftIcon={<Printer size={16} color="#FAFAFA" />}
                            style={{ flex: 2 }}
                        >
                            {t('printer.printReceipt')}
                        </Button>
                    </View>
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.55)',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
    },
    card: {
        width: '100%',
        maxWidth: 420,
        backgroundColor: '#FFFFFF',
        borderRadius: 20,
        padding: 24,
        alignItems: 'center',
        gap: 6,
    },
    iconWrap: {
        width: 72,
        height: 72,
        borderRadius: 36,
        backgroundColor: '#ECFDF5',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 8,
    },
    title: { fontSize: 18, fontWeight: '700', color: '#18181B' },
    ref: { fontSize: 14, color: '#71717A', marginTop: 2 },
    total: { fontSize: 28, fontWeight: '800', color: '#18181B', marginTop: 8 },
    actions: { flexDirection: 'row', gap: 8, width: '100%', marginTop: 20 },
});
