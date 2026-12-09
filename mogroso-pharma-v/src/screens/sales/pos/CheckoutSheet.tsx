// src/screens/sales/pos/CheckoutSheet.tsx
import * as React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CreditCard, Minus, Plus, Trash2, Wallet } from 'lucide-react-native';

import { Button } from '../../../components/ui/Button';
import { Chip } from '../../../components/ui/Chip';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import {
    BottomSheet,
    BottomSheetBody,
    BottomSheetHeader,
    BottomSheetTitle,
} from '../../../components/ui/BottomSheet';
import { FormField } from '../../../components/forms/FormField';
import AlertError from '../../../components/forms/AlertError';
import { SalesRepo } from '../../../data/repositories/sales.repo';
import { parseAmount } from '../../../lib/currency';
import type { PaymentMethod } from '../../../data/types/sale';
import type { StockUnitCode } from '../../../data/types/article';
import { linePrice, type CartLine } from './cart';

const P = {
    fg: '#18181B',
    muted: '#71717A',
    border: '#E4E4E7',
    rose: '#B91C1C',
    dark: '#0F172A',
};

const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'MOBILE', 'CARD', 'CREDIT', 'OTHER'];

export type SaleResult = { sale_id: number; reference: string; total: number };

export function CheckoutSheet({
    visible,
    cart,
    organizationId,
    userId,
    cashRegisterId,
    formatCurrency,
    onClose,
    onChangeQuantity,
    onChangeUnit,
    onRemove,
    onClear,
    onSuccess,
}: {
    visible: boolean;
    cart: CartLine[];
    organizationId: number | null;
    userId: number;
    cashRegisterId: number;
    formatCurrency: (n: number) => string;
    onClose: () => void;
    /** Retourne un message d'erreur si le stock ne suffit pas */
    onChangeQuantity: (index: number, delta: number) => string | null;
    onChangeUnit: (index: number, unitCode: StockUnitCode) => string | null;
    onRemove: (index: number) => void;
    onClear: () => void;
    onSuccess: (result: SaleResult) => void;
}) {
    const { t } = useTranslation();
    const [customerName, setCustomerName] = React.useState('');
    const [customerPhone, setCustomerPhone] = React.useState('');
    const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>('CASH');
    const [discount, setDiscount] = React.useState('');
    const [amountPaid, setAmountPaid] = React.useState('');
    const [amountPaidEdited, setAmountPaidEdited] = React.useState(false);
    const [errors, setErrors] = React.useState<string[]>([]);
    const [processing, setProcessing] = React.useState(false);

    const subtotal = cart.reduce((sum, l) => sum + linePrice(l), 0);
    const discountValue = parseAmount(discount);
    const total = Math.max(0, subtotal - (discountValue ?? 0));
    const amountPaidValue = amountPaidEdited ? parseAmount(amountPaid) : total;
    const change = Math.max(0, (amountPaidValue ?? 0) - total);

    const resetForm = () => {
        setCustomerName('');
        setCustomerPhone('');
        setPaymentMethod('CASH');
        setDiscount('');
        setAmountPaid('');
        setAmountPaidEdited(false);
        setErrors([]);
    };

    const report = (message: string | null) => setErrors(message ? [message] : []);

    const submit = async () => {
        setErrors([]);
        if (cart.length === 0) return report(t('pos.emptyCart'));
        if (discountValue === null || discountValue > subtotal) return report(t('pos.invalidDiscount'));
        if (amountPaidValue === null) return report(t('validation.amountInvalid'));
        if (amountPaidValue < total) return report(t('pos.insufficientPayment'));

        setProcessing(true);
        try {
            const result = await SalesRepo.create({
                organization_id: organizationId,
                user_id: userId,
                cash_register_id: cashRegisterId,
                items: cart.map((l) => ({ article_id: l.article.id, unit_code: l.unit_code, quantity: l.quantity })),
                payment_method: paymentMethod,
                amount_paid: amountPaidValue,
                discount: discountValue,
                customer_name: customerName.trim() || null,
                customer_phone: customerPhone.trim() || null,
                notes: null,
            });
            resetForm();
            onSuccess(result);
        } catch (e) {
            report(e instanceof Error ? e.message : t('pos.saleError'));
        } finally {
            setProcessing(false);
        }
    };

    if (!visible) return null;

    return (
        <BottomSheet visible onClose={onClose} maxHeightRatio={0.92}>
            <BottomSheetHeader>
                <BottomSheetTitle>{t('pos.checkoutTitle')}</BottomSheetTitle>
            </BottomSheetHeader>
            <BottomSheetBody scrollable>
                {errors.length > 0 ? <AlertError errors={errors} /> : null}

                <View style={{ gap: 8 }}>
                    {cart.map((line, index) => (
                        <View key={`${line.article.id}-${line.unit_code}`} style={styles.line}>
                            <View style={styles.lineTop}>
                                <Text style={styles.lineTitle} numberOfLines={1}>
                                    {line.article.name}
                                </Text>
                                <Text style={styles.lineTotal}>{formatCurrency(linePrice(line))}</Text>
                            </View>
                            {line.article.units.length > 1 ? (
                                <View style={styles.chips}>
                                    {line.article.units.map((u) => (
                                        <Chip
                                            key={u.unit_code}
                                            label={t(`enums.stockUnit.${u.unit_code}`)}
                                            selected={u.unit_code === line.unit_code}
                                            onPress={() => report(onChangeUnit(index, u.unit_code))}
                                        />
                                    ))}
                                </View>
                            ) : null}
                            <View style={styles.lineBottom}>
                                <Text style={styles.lineMeta}>
                                    {t('sales.perUnit', {
                                        price: formatCurrency(
                                            line.article.units.find((u) => u.unit_code === line.unit_code)?.price ?? 0,
                                        ),
                                    })}
                                </Text>
                                <View style={styles.qtyGroup}>
                                    <Pressable
                                        onPress={() => report(onChangeQuantity(index, -1))}
                                        style={styles.qtyBtn}
                                        accessibilityLabel={t('pos.decrease')}
                                    >
                                        <Minus size={14} color={P.fg} />
                                    </Pressable>
                                    <Text style={styles.qtyText}>{line.quantity}</Text>
                                    <Pressable
                                        onPress={() => report(onChangeQuantity(index, 1))}
                                        style={styles.qtyBtn}
                                        accessibilityLabel={t('pos.increase')}
                                    >
                                        <Plus size={14} color={P.fg} />
                                    </Pressable>
                                    <Pressable
                                        onPress={() => onRemove(index)}
                                        style={styles.qtyBtn}
                                        accessibilityLabel={t('common.delete')}
                                    >
                                        <Trash2 size={14} color={P.rose} />
                                    </Pressable>
                                </View>
                            </View>
                        </View>
                    ))}
                </View>

                <FormField label={t('pos.customerOptional')}>
                    <Input value={customerName} onChangeText={setCustomerName} placeholder={t('pos.customerName')} />
                </FormField>
                <FormField label={t('pos.phoneOptional')}>
                    <Input
                        value={customerPhone}
                        onChangeText={setCustomerPhone}
                        placeholder="+243…"
                        keyboardType="phone-pad"
                    />
                </FormField>

                <FormField label={t('sales.paymentMethod')}>
                    <Select
                        value={paymentMethod}
                        onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
                        options={PAYMENT_METHODS.map((m) => ({ label: t(`enums.paymentMethod.${m}`), value: m }))}
                    />
                </FormField>

                <FormField label={t('sales.discount')}>
                    <Input value={discount} onChangeText={setDiscount} keyboardType="decimal-pad" placeholder="0" />
                </FormField>

                <FormField label={t('pos.amountPaidEditable')}>
                    <Input
                        value={amountPaidEdited ? amountPaid : total > 0 ? String(total) : ''}
                        onChangeText={(value) => {
                            setAmountPaidEdited(true);
                            setAmountPaid(value);
                        }}
                        keyboardType="decimal-pad"
                        placeholder="0"
                    />
                </FormField>

                <View style={styles.totalsBox}>
                    <TotalRow label={t('sales.subtotal')} value={formatCurrency(subtotal)} />
                    <TotalRow label={t('sales.discount')} value={formatCurrency(discountValue ?? 0)} />
                    <TotalRow label={t('sales.change')} value={formatCurrency(change)} />
                    <View style={[styles.totalRow, styles.totalRowBig]}>
                        <Text style={styles.totalLabelBig}>{t('sales.totalUpper')}</Text>
                        <Text style={styles.totalValueBig}>{formatCurrency(total)}</Text>
                    </View>
                </View>

                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <Button
                        variant="outline"
                        onPress={() => {
                            resetForm();
                            onClear();
                        }}
                        style={{ flex: 1 }}
                    >
                        {t('pos.clearCart')}
                    </Button>
                    <Button
                        onPress={submit}
                        loading={processing}
                        leftIcon={
                            paymentMethod === 'CASH' ? (
                                <Wallet size={16} color="#FAFAFA" />
                            ) : (
                                <CreditCard size={16} color="#FAFAFA" />
                            )
                        }
                        style={{ flex: 2 }}
                    >
                        {t('pos.submitSale')}
                    </Button>
                </View>
            </BottomSheetBody>
        </BottomSheet>
    );
}

function TotalRow({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>{label}</Text>
            <Text style={styles.totalValue}>{value}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    line: {
        gap: 8,
        padding: 10,
        borderRadius: 10,
        backgroundColor: '#F9FAFB',
        borderWidth: 1,
        borderColor: P.border,
    },
    lineTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
    lineTitle: { flex: 1, fontSize: 14, fontWeight: '600', color: P.fg },
    lineTotal: { fontSize: 14, fontWeight: '700', color: P.fg },
    lineBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    lineMeta: { fontSize: 12, color: P.muted },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    qtyGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    qtyBtn: {
        width: 32,
        height: 32,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: P.border,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#FFFFFF',
    },
    qtyText: { minWidth: 24, textAlign: 'center', fontWeight: '700', color: P.fg },
    totalsBox: { marginTop: 8, padding: 14, borderRadius: 12, backgroundColor: P.dark, gap: 8 },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    totalLabel: { color: '#CBD5E1', fontSize: 13 },
    totalValue: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
    totalRowBig: {
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: 'rgba(255,255,255,0.15)',
        paddingTop: 10,
        marginTop: 4,
    },
    totalLabelBig: { color: '#CBD5E1', fontSize: 12, letterSpacing: 1.5, fontWeight: '700' },
    totalValueBig: { color: '#FFFFFF', fontSize: 22, fontWeight: '800' },
});
