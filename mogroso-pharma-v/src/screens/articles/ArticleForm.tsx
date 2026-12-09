// src/screens/articles/ArticleForm.tsx
import * as React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { KeyboardAwareScrollView } from '../../components/layout/KeyboardAwareScrollView';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Checkbox } from '../../components/ui/Checkbox';
import { FormField } from '../../components/forms/FormField';
import AlertError from '../../components/forms/AlertError';
import { useForm } from '../../hooks/useForm';
import { useCategories } from '../../hooks/useCategories';
import { ArticlesRepo, type ArticleUnitInput } from '../../data/repositories/articles.repo';
import { useOrganizationStore } from '../../store/organization.store';
import { useSessionStore } from '../../store/session.store';
import { parseAmount } from '../../lib/currency';
import { isIsoDate } from '../../lib/date';
import { STOCK_UNITS, type ArticleRow, type StockUnitCode } from '../../data/types/article';
import type { RootStackParamList } from '../../navigation/types';

const P = {
    bg: '#FAFAFA',
    muted: '#71717A',
    fg: '#18181B',
    border: '#E4E4E7',
    card: '#FFFFFF',
};

type Nav = NativeStackNavigationProp<RootStackParamList>;

/** Saisie d'une forme de vente : prix et contenance en unités de base (texte brut du champ). */
type UnitDraft = { price: string; contains: string };

type FormData = {
    name: string;
    category_id: number | null;
    barcode: string;
    cost_price: string;
    alert_threshold: string;
    description: string;
    is_active: boolean;
    initial_quantity: string;
    initial_unit: StockUnitCode | null;
    expiration_date: string;
    batch_number: string;
};

type FormErrors = Partial<Record<keyof FormData | 'units', string>>;

export type ArticleFormProps = {
    mode: 'create' | 'edit';
    article?: ArticleRow | null;
};

function parseCount(value: string): number | null {
    const n = parseAmount(value);
    return n !== null && Number.isInteger(n) ? n : null;
}

export default function ArticleForm({ mode, article }: ArticleFormProps) {
    const { t } = useTranslation();
    const navigation = useNavigation<Nav>();
    const isEditing = mode === 'edit';
    const orgId = useOrganizationStore((s) => s.organization?.id ?? null);
    const userId = useSessionStore((s) => s.user?.id ?? 1);
    const { data: categories } = useCategories();
    const [globalErrors, setGlobalErrors] = React.useState<string[]>([]);
    const [errors, setErrors] = React.useState<FormErrors>({});

    const [units, setUnits] = React.useState<Partial<Record<StockUnitCode, UnitDraft>>>(() =>
        Object.fromEntries(
            (article?.units ?? []).map((u) => [u.unit_code, { price: String(u.price), contains: String(u.base_quantity) }]),
        ),
    );

    const form = useForm<FormData>({
        name: article?.name ?? '',
        category_id: article?.category_id ?? null,
        barcode: article?.barcode ?? '',
        cost_price: article?.cost_price != null ? String(article.cost_price) : '',
        alert_threshold: article?.alert_threshold != null ? String(article.alert_threshold) : '',
        description: article?.description ?? '',
        is_active: article ? article.is_active === 1 : true,
        initial_quantity: '',
        initial_unit: null,
        expiration_date: '',
        batch_number: '',
    });

    /** Formes choisies, de la plus petite à la plus grande. La première est l'unité de base. */
    const selected = STOCK_UNITS.filter((code) => units[code]);
    const baseUnit = selected[0] ?? null;
    const unitLabel = (code: StockUnitCode) => t(`enums.stockUnit.${code}`);

    const toggleUnit = (code: StockUnitCode) => {
        setUnits((current) => {
            const next = { ...current };
            if (next[code]) delete next[code];
            else next[code] = { price: '', contains: '' };
            return next;
        });
        setErrors((e) => ({ ...e, units: undefined }));
    };

    const setUnitField = (code: StockUnitCode, field: keyof UnitDraft, value: string) => {
        setUnits((current) => ({ ...current, [code]: { ...current[code]!, [field]: value } }));
    };

    /** Construit les formes de vente validées, ou retourne un message d'erreur. */
    const buildUnits = (): ArticleUnitInput[] | string => {
        if (selected.length === 0) return t('validation.unitsRequired');
        const result: ArticleUnitInput[] = [];
        for (const code of selected) {
            const draft = units[code]!;
            const price = parseAmount(draft.price);
            if (price === null || draft.price.trim() === '') return t('validation.unitPriceRequired', { unit: unitLabel(code) });
            const contains = code === baseUnit ? 1 : parseCount(draft.contains);
            if (contains === null || (code !== baseUnit && contains < 2)) {
                return t('validation.unitContainsRequired', { unit: unitLabel(code), base: unitLabel(baseUnit!) });
            }
            result.push({ unit_code: code, base_quantity: contains, price });
        }
        return result;
    };

    const validate = (): { units: ArticleUnitInput[] } | null => {
        const e: FormErrors = {};
        if (!form.data.name.trim()) e.name = t('validation.nameRequired');
        if (parseAmount(form.data.cost_price) === null) e.cost_price = t('validation.amountInvalid');
        if (parseCount(form.data.alert_threshold) === null) e.alert_threshold = t('validation.countInvalid');

        const built = buildUnits();
        if (typeof built === 'string') e.units = built;

        if (!isEditing) {
            const qty = parseCount(form.data.initial_quantity);
            if (qty === null) e.initial_quantity = t('validation.countInvalid');
            if (qty && qty > 0) {
                if (!form.data.initial_unit || !units[form.data.initial_unit]) e.initial_unit = t('validation.unitRequired');
                if (!isIsoDate(form.data.expiration_date)) e.expiration_date = t('validation.dateInvalid');
            }
        }

        setErrors(e);
        return Object.keys(e).length === 0 && typeof built !== 'string' ? { units: built } : null;
    };

    const submit = async () => {
        setGlobalErrors([]);
        const valid = validate();
        if (!valid) return;

        form.setProcessing(true);
        try {
            const common = {
                name: form.data.name.trim(),
                category_id: form.data.category_id,
                barcode: form.data.barcode.trim() || null,
                description: form.data.description.trim() || null,
                cost_price: form.data.cost_price.trim() ? parseAmount(form.data.cost_price) : null,
                alert_threshold: form.data.alert_threshold.trim() ? parseCount(form.data.alert_threshold) : null,
                is_active: form.data.is_active,
                units: valid.units,
            };

            if (isEditing && article) {
                await ArticlesRepo.update(article.id, common);
            } else {
                const qty = parseCount(form.data.initial_quantity) ?? 0;
                await ArticlesRepo.create({
                    ...common,
                    organization_id: orgId,
                    user_id: userId,
                    initial_stock:
                        qty > 0 && form.data.initial_unit
                            ? {
                                  unit_code: form.data.initial_unit,
                                  quantity: qty,
                                  expiration_date: form.data.expiration_date,
                                  batch_number: form.data.batch_number.trim() || null,
                              }
                            : null,
                });
            }
            navigation.goBack();
        } catch (e) {
            setGlobalErrors([e instanceof Error ? e.message : t('common.saveError')]);
        } finally {
            form.setProcessing(false);
        }
    };

    const setField = <K extends keyof FormData>(key: K, value: FormData[K]) => {
        form.setData(key, value);
        setErrors((e) => ({ ...e, [key]: undefined }));
    };

    return (
        <KeyboardAwareScrollView contentContainerStyle={styles.content}>
            {globalErrors.length > 0 ? <AlertError errors={globalErrors} title={t('common.error')} /> : null}

            <FormField label={t('common.name')} error={errors.name}>
                <Input
                    value={form.data.name}
                    onChangeText={(v) => setField('name', v)}
                    placeholder={t('articles.namePlaceholder')}
                    invalid={!!errors.name}
                />
            </FormField>

            <FormField label={t('articles.categoryOptional')}>
                <Select
                    value={form.data.category_id}
                    onValueChange={(v) => setField('category_id', v)}
                    placeholder={t('common.noCategory')}
                    title={t('common.category')}
                    options={[
                        { label: t('common.noCategory'), value: null as any },
                        ...categories.map((c) => ({ label: c.name, value: c.id })),
                    ]}
                />
            </FormField>

            {/* Types de stock */}
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>{t('articles.stockTypes')}</Text>
                <Text style={styles.hint}>{t('articles.stockTypesHint')}</Text>
                <View style={styles.chips}>
                    {STOCK_UNITS.map((code) => (
                        <Chip key={code} label={unitLabel(code)} selected={!!units[code]} onPress={() => toggleUnit(code)} />
                    ))}
                </View>

                {selected.map((code) => (
                    <View key={code} style={styles.unitRow}>
                        <Text style={styles.unitTitle}>
                            {unitLabel(code)}
                            {code === baseUnit ? ` · ${t('articles.baseUnit')}` : ''}
                        </Text>
                        <View style={styles.unitFields}>
                            <View style={{ flex: 1 }}>
                                <FormField label={t('articles.pricePerUnit', { unit: unitLabel(code) })}>
                                    <Input
                                        value={units[code]!.price}
                                        onChangeText={(v) => setUnitField(code, 'price', v)}
                                        keyboardType="decimal-pad"
                                        placeholder="0"
                                    />
                                </FormField>
                            </View>
                            {code !== baseUnit ? (
                                <View style={{ flex: 1 }}>
                                    <FormField label={t('articles.containsBase', { base: unitLabel(baseUnit!) })}>
                                        <Input
                                            value={units[code]!.contains}
                                            onChangeText={(v) => setUnitField(code, 'contains', v)}
                                            keyboardType="number-pad"
                                            placeholder="10"
                                        />
                                    </FormField>
                                </View>
                            ) : null}
                        </View>
                    </View>
                ))}
                {errors.units ? <Text style={styles.error}>{errors.units}</Text> : null}
            </View>

            <FormField
                label={baseUnit ? t('articles.costPricePer', { unit: unitLabel(baseUnit) }) : t('articles.costPrice')}
                error={errors.cost_price}
            >
                <Input
                    value={form.data.cost_price}
                    onChangeText={(v) => setField('cost_price', v)}
                    keyboardType="decimal-pad"
                    placeholder={t('common.optional')}
                />
            </FormField>

            <FormField
                label={baseUnit ? t('articles.alertThresholdIn', { unit: unitLabel(baseUnit) }) : t('articles.alertThreshold')}
                error={errors.alert_threshold}
            >
                <Input
                    value={form.data.alert_threshold}
                    onChangeText={(v) => setField('alert_threshold', v)}
                    keyboardType="number-pad"
                    placeholder={t('common.optional')}
                />
            </FormField>

            <FormField label={t('articles.barcode')}>
                <Input
                    value={form.data.barcode}
                    onChangeText={(v) => setField('barcode', v)}
                    placeholder={t('articles.barcodePlaceholder')}
                    autoCapitalize="none"
                />
            </FormField>

            {/* Stock initial = premier lot */}
            {!isEditing ? (
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>{t('articles.initialStock')}</Text>
                    <Text style={styles.hint}>{t('articles.initialStockHint')}</Text>
                    <View style={styles.unitFields}>
                        <View style={{ flex: 1 }}>
                            <FormField label={t('common.quantity')} error={errors.initial_quantity}>
                                <Input
                                    value={form.data.initial_quantity}
                                    onChangeText={(v) => setField('initial_quantity', v)}
                                    keyboardType="number-pad"
                                    placeholder="0"
                                    invalid={!!errors.initial_quantity}
                                />
                            </FormField>
                        </View>
                        <View style={{ flex: 1 }}>
                            <FormField label={t('common.unit')} error={errors.initial_unit}>
                                <Select
                                    value={form.data.initial_unit}
                                    onValueChange={(v) => setField('initial_unit', v)}
                                    placeholder={t('common.select')}
                                    title={t('common.unit')}
                                    options={selected.map((code) => ({ label: unitLabel(code), value: code }))}
                                />
                            </FormField>
                        </View>
                    </View>
                    <FormField label={t('articles.expirationDate')} error={errors.expiration_date}>
                        <Input
                            value={form.data.expiration_date}
                            onChangeText={(v) => setField('expiration_date', v)}
                            placeholder={t('common.datePlaceholder')}
                            keyboardType="numbers-and-punctuation"
                            autoCapitalize="none"
                            invalid={!!errors.expiration_date}
                        />
                    </FormField>
                    <FormField label={t('stock.batchNumber')}>
                        <Input
                            value={form.data.batch_number}
                            onChangeText={(v) => setField('batch_number', v)}
                            placeholder={t('common.optional')}
                            autoCapitalize="characters"
                        />
                    </FormField>
                </View>
            ) : null}

            <FormField label={t('common.description')}>
                <Input
                    value={form.data.description}
                    onChangeText={(v) => setField('description', v)}
                    placeholder={t('articles.descriptionPlaceholder')}
                    multiline
                    numberOfLines={4}
                    style={{ minHeight: 100, textAlignVertical: 'top' }}
                />
            </FormField>

            <Checkbox
                checked={form.data.is_active}
                onCheckedChange={(v) => setField('is_active', v)}
                label={t('articles.isActive')}
            />

            <View style={styles.actions}>
                <Button variant="outline" onPress={() => navigation.goBack()} style={{ flex: 1 }}>
                    {t('common.cancel')}
                </Button>
                <Button onPress={submit} loading={form.processing} style={{ flex: 1 }}>
                    {isEditing ? t('common.update') : t('articles.create')}
                </Button>
            </View>
        </KeyboardAwareScrollView>
    );
}

const styles = StyleSheet.create({
    content: { padding: 16, paddingBottom: 40, gap: 16, backgroundColor: P.bg },
    section: {
        gap: 10,
        padding: 14,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: P.border,
        backgroundColor: P.card,
    },
    sectionTitle: { fontSize: 15, fontWeight: '700', color: P.fg },
    hint: { fontSize: 13, color: P.muted },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    unitRow: { gap: 8, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: P.border },
    unitTitle: { fontSize: 14, fontWeight: '600', color: P.fg },
    unitFields: { flexDirection: 'row', gap: 10 },
    error: { fontSize: 13, color: '#DC2626' },
    actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
