// src/screens/stock/movements/StockMovementCreateScreen.tsx
import * as React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { KeyboardAwareScrollView } from '../../../components/layout/KeyboardAwareScrollView';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { FormField } from '../../../components/forms/FormField';
import AlertError from '../../../components/forms/AlertError';
import { useForm } from '../../../hooks/useForm';
import { useArticles } from '../../../hooks/useArticles';
import { ArticlesRepo } from '../../../data/repositories/articles.repo';
import { StockMovementsRepo } from '../../../data/repositories/stockMovements.repo';
import { useOrganizationStore } from '../../../store/organization.store';
import { useSessionStore } from '../../../store/session.store';
import { parseAmount } from '../../../lib/currency';
import { formatDate, isIsoDate } from '../../../lib/date';
import { baseUnitOf, type ArticleBatch, type StockUnitCode } from '../../../data/types/article';
import type { RootStackParamList } from '../../../navigation/types';

const P = {
    bg: '#FAFAFA',
    muted: '#71717A',
    border: '#E4E4E7',
    card: '#FFFFFF',
};

type Nav = NativeStackNavigationProp<RootStackParamList>;
type ManualMovement = 'IN' | 'OUT' | 'ADJUSTMENT';

type FormData = {
    article_id: number | null;
    movement_type: ManualMovement;
    unit_code: StockUnitCode | null;
    quantity: string;
    batch_id: number | null;
    expiration_date: string;
    batch_number: string;
    reason: string;
    reference: string;
    notes: string;
};

export default function StockMovementCreateScreen() {
    const { t } = useTranslation();
    const navigation = useNavigation<Nav>();
    const orgId = useOrganizationStore((s) => s.organization?.id ?? null);
    const userId = useSessionStore((s) => s.user?.id ?? 1);

    const { data: articles } = useArticles({ per_page: 500, page: 1 });
    const [batches, setBatches] = React.useState<ArticleBatch[]>([]);
    const [globalErrors, setGlobalErrors] = React.useState<string[]>([]);

    const form = useForm<FormData>({
        article_id: null,
        movement_type: 'IN',
        unit_code: null,
        quantity: '',
        batch_id: null,
        expiration_date: '',
        batch_number: '',
        reason: '',
        reference: '',
        notes: '',
    });

    const article = React.useMemo(
        () => articles.find((a) => a.id === form.data.article_id) ?? null,
        [articles, form.data.article_id],
    );
    const baseUnit = article ? baseUnitOf(article.units) : null;
    const unitLabel = (code: StockUnitCode) => t(`enums.stockUnit.${code}`);
    const type = form.data.movement_type;

    // Nouvel article : forme par défaut = unité de base, et chargement de ses lots.
    React.useEffect(() => {
        form.setData('unit_code', baseUnit?.unit_code ?? null);
        form.setData('batch_id', null);
        if (!article) {
            setBatches([]);
            return;
        }
        ArticlesRepo.batches(article.id).then(setBatches);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [article?.id]);

    const validate = (): boolean => {
        const e: typeof form.errors = {};
        if (!form.data.article_id) e.article_id = t('validation.articleRequired');
        if (!form.data.unit_code) e.unit_code = t('validation.unitRequired');
        const q = parseAmount(form.data.quantity);
        const quantityOk = q !== null && Number.isInteger(q) && (type === 'ADJUSTMENT' ? q >= 0 : q > 0);
        if (!quantityOk) e.quantity = t('validation.quantityPositive');
        if (type === 'IN' && !isIsoDate(form.data.expiration_date)) e.expiration_date = t('validation.dateInvalid');
        if (type === 'ADJUSTMENT' && !form.data.batch_id) e.batch_id = t('validation.batchRequired');
        if (!form.data.reason.trim()) e.reason = t('validation.reasonRequired');
        form.setErrors(e);
        return Object.keys(e).length === 0;
    };

    const submit = async () => {
        setGlobalErrors([]);
        if (!validate()) return;

        form.setProcessing(true);
        try {
            const common = {
                organization_id: orgId,
                article_id: form.data.article_id!,
                user_id: userId,
                unit_code: form.data.unit_code!,
                quantity: parseAmount(form.data.quantity)!,
                reason: form.data.reason.trim(),
                reference: form.data.reference.trim() || null,
                notes: form.data.notes.trim() || null,
            };
            if (type === 'IN') {
                await StockMovementsRepo.receive({
                    ...common,
                    expiration_date: form.data.expiration_date,
                    batch_number: form.data.batch_number.trim() || null,
                });
            } else if (type === 'OUT') {
                await StockMovementsRepo.remove({ ...common, batch_id: form.data.batch_id });
            } else {
                await StockMovementsRepo.adjust({ ...common, batch_id: form.data.batch_id! });
            }
            navigation.goBack();
        } catch (e) {
            setGlobalErrors([e instanceof Error ? e.message : t('common.saveError')]);
        } finally {
            form.setProcessing(false);
        }
    };

    const batchLabel = (b: ArticleBatch) =>
        t('stock.batchOption', {
            batch: b.batch_number || t('stock.noBatchNumber'),
            date: formatDate(b.expiration_date),
            qty: `${b.quantity} ${baseUnit ? unitLabel(baseUnit.unit_code) : ''}`,
        });

    return (
        <KeyboardAwareScrollView contentContainerStyle={styles.content}>
            {globalErrors.length > 0 ? <AlertError errors={globalErrors} title={t('common.error')} /> : null}

            <FormField label={t('stock.movementType')}>
                <Select
                    value={type}
                    onValueChange={(v) => form.setData('movement_type', v as ManualMovement)}
                    options={[
                        { label: t('enums.movementType.IN'), value: 'IN' },
                        { label: t('enums.movementType.OUT'), value: 'OUT' },
                        { label: t('enums.movementType.ADJUSTMENT'), value: 'ADJUSTMENT' },
                    ]}
                />
            </FormField>

            <FormField label={t('articles.badgeOne')} error={form.errors.article_id}>
                <Select
                    value={form.data.article_id}
                    onValueChange={(v) => form.setData('article_id', v)}
                    placeholder={t('stock.chooseArticle')}
                    title={t('articles.badgeOne')}
                    options={articles.map((a) => {
                        const base = baseUnitOf(a.units);
                        return {
                            label: t('stock.articleOption', {
                                name: a.name,
                                stock: `${a.current_stock} ${base ? unitLabel(base.unit_code) : ''}`,
                            }),
                            value: a.id,
                        };
                    })}
                />
            </FormField>

            {article && baseUnit ? (
                <View style={styles.summary}>
                    <Text style={styles.summaryLabel}>{t('stock.currentStock')}</Text>
                    <Text style={styles.summaryValue}>
                        {article.current_stock} {unitLabel(baseUnit.unit_code)}
                    </Text>
                </View>
            ) : null}

            {type !== 'IN' && article ? (
                <FormField
                    label={type === 'ADJUSTMENT' ? t('stock.batch') : t('stock.batchOptional')}
                    error={form.errors.batch_id}
                >
                    <Select
                        value={form.data.batch_id}
                        onValueChange={(v) => form.setData('batch_id', v)}
                        placeholder={type === 'OUT' ? t('stock.batchAuto') : t('stock.chooseBatch')}
                        title={t('stock.batch')}
                        options={[
                            ...(type === 'OUT' ? [{ label: t('stock.batchAuto'), value: null as any }] : []),
                            ...batches.map((b) => ({ label: batchLabel(b), value: b.id })),
                        ]}
                    />
                </FormField>
            ) : null}

            <View style={styles.row}>
                <View style={{ flex: 1 }}>
                    <FormField
                        label={type === 'ADJUSTMENT' ? t('stock.countedQuantity') : t('common.quantity')}
                        error={form.errors.quantity}
                    >
                        <Input
                            value={form.data.quantity}
                            onChangeText={(v) => form.setData('quantity', v)}
                            keyboardType="number-pad"
                            placeholder="0"
                            invalid={!!form.errors.quantity}
                        />
                    </FormField>
                </View>
                <View style={{ flex: 1 }}>
                    <FormField label={t('common.unit')} error={form.errors.unit_code}>
                        <Select
                            value={form.data.unit_code}
                            onValueChange={(v) => form.setData('unit_code', v)}
                            placeholder={t('common.select')}
                            title={t('common.unit')}
                            options={(article?.units ?? []).map((u) => ({ label: unitLabel(u.unit_code), value: u.unit_code }))}
                        />
                    </FormField>
                </View>
            </View>

            {type === 'IN' ? (
                <>
                    <FormField label={t('articles.expirationDate')} error={form.errors.expiration_date}>
                        <Input
                            value={form.data.expiration_date}
                            onChangeText={(v) => form.setData('expiration_date', v)}
                            placeholder={t('common.datePlaceholder')}
                            keyboardType="numbers-and-punctuation"
                            autoCapitalize="none"
                            invalid={!!form.errors.expiration_date}
                        />
                    </FormField>
                    <FormField label={t('stock.batchNumber')}>
                        <Input
                            value={form.data.batch_number}
                            onChangeText={(v) => form.setData('batch_number', v)}
                            placeholder={t('common.optional')}
                            autoCapitalize="characters"
                        />
                    </FormField>
                </>
            ) : null}

            <FormField label={t('stock.reason')} error={form.errors.reason}>
                <Input
                    value={form.data.reason}
                    onChangeText={(v) => form.setData('reason', v)}
                    placeholder={t('stock.reasonPlaceholder')}
                    invalid={!!form.errors.reason}
                />
            </FormField>

            <FormField label={t('common.reference')}>
                <Input
                    value={form.data.reference}
                    onChangeText={(v) => form.setData('reference', v)}
                    placeholder={t('stock.referencePlaceholder')}
                    autoCapitalize="none"
                />
            </FormField>

            <FormField label={t('common.notes')}>
                <Input
                    value={form.data.notes}
                    onChangeText={(v) => form.setData('notes', v)}
                    placeholder={t('common.notesPlaceholder')}
                    multiline
                    numberOfLines={4}
                    style={{ minHeight: 100, textAlignVertical: 'top' }}
                />
            </FormField>

            <View style={styles.actions}>
                <Button variant="outline" onPress={() => navigation.goBack()} style={{ flex: 1 }}>
                    {t('common.cancel')}
                </Button>
                <Button onPress={submit} loading={form.processing} style={{ flex: 1 }}>
                    {t('common.save')}
                </Button>
            </View>
        </KeyboardAwareScrollView>
    );
}

const styles = StyleSheet.create({
    content: { padding: 16, paddingBottom: 40, gap: 16, backgroundColor: P.bg },
    row: { flexDirection: 'row', gap: 10 },
    summary: {
        padding: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: P.border,
        backgroundColor: P.card,
        gap: 4,
    },
    summaryLabel: { fontSize: 11, color: P.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
    summaryValue: { fontSize: 20, fontWeight: '800', color: '#18181B' },
    actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
