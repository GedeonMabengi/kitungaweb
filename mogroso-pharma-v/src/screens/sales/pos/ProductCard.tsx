// src/screens/sales/pos/ProductCard.tsx
import * as React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Badge } from '../../../components/ui/Badge';
import { formatDate } from '../../../lib/date';
import { baseUnitOf, stockStatusOf, type ArticleRow, type StockUnitCode } from '../../../data/types/article';

const P = {
    fg: '#18181B',
    muted: '#71717A',
    border: '#E4E4E7',
    card: '#FFFFFF',
    subtle: '#F9FAFB',
    selected: '#18181B',
};

export function ProductCard({
    article,
    inCart,
    formatCurrency,
    onAdd,
}: {
    article: ArticleRow;
    /** Quantité déjà au panier par forme */
    inCart: Partial<Record<StockUnitCode, number>>;
    formatCurrency: (n: number) => string;
    onAdd: (unitCode: StockUnitCode) => void;
}) {
    const { t } = useTranslation();
    const status = stockStatusOf(article);
    const base = baseUnitOf(article.units);
    const out = status === 'out';

    return (
        <View style={[styles.card, out && { opacity: 0.6 }]}>
            <View style={styles.top}>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.title} numberOfLines={2}>
                        {article.name}
                    </Text>
                    <Text style={styles.sub} numberOfLines={1}>
                        {article.category_name ?? t('common.noCategory')}
                        {article.next_expiration_date
                            ? ` · ${t('pos.expires', { date: formatDate(article.next_expiration_date) })}`
                            : ''}
                    </Text>
                </View>
                <Badge variant={out ? 'destructive' : status === 'low' ? 'secondary' : 'outline'}>
                    {out
                        ? t('stock.out')
                        : `${article.sellable_stock} ${base ? t(`enums.stockUnit.${base.unit_code}`) : ''}`}
                </Badge>
            </View>

            <View style={styles.units}>
                {article.units.map((u) => {
                    const qty = inCart[u.unit_code] ?? 0;
                    const tooBig = u.base_quantity > article.sellable_stock;
                    return (
                        <Pressable
                            key={u.unit_code}
                            disabled={out || tooBig}
                            onPress={() => onAdd(u.unit_code)}
                            accessibilityRole="button"
                            accessibilityLabel={t('pos.addUnit', { unit: t(`enums.stockUnit.${u.unit_code}`) })}
                            style={({ pressed }) => [
                                styles.unit,
                                qty > 0 && styles.unitSelected,
                                (out || tooBig) && styles.unitDisabled,
                                pressed && { opacity: 0.8 },
                            ]}
                        >
                            <Text style={[styles.unitName, qty > 0 && styles.textSelected]}>
                                {t(`enums.stockUnit.${u.unit_code}`)}
                                {qty > 0 ? ` × ${qty}` : ''}
                            </Text>
                            <Text style={[styles.unitPrice, qty > 0 && styles.textSelected]}>
                                {formatCurrency(u.price)}
                            </Text>
                        </Pressable>
                    );
                })}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    card: {
        flex: 1,
        backgroundColor: P.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: P.border,
        padding: 14,
        gap: 12,
    },
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    title: { fontSize: 15, fontWeight: '700', color: P.fg },
    sub: { fontSize: 12, color: P.muted, marginTop: 2 },
    units: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    unit: {
        minWidth: 96,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: P.border,
        backgroundColor: P.subtle,
    },
    unitSelected: { backgroundColor: P.selected, borderColor: P.selected },
    unitDisabled: { opacity: 0.4 },
    unitName: { fontSize: 12, color: P.muted },
    unitPrice: { fontSize: 15, fontWeight: '800', color: P.fg, marginTop: 2 },
    textSelected: { color: '#FFFFFF' },
});
