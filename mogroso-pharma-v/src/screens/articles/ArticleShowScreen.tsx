// src/screens/articles/ArticleShowScreen.tsx
import * as React from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Pencil } from 'lucide-react-native';

import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card, CardContent } from '../../components/ui/Card';
import { Separator } from '../../components/ui/Separator';
import { ArticlesRepo } from '../../data/repositories/articles.repo';
import { SettingsRepo } from '../../data/repositories/settings.repo';
import { useOrganizationCurrency } from '../../hooks/useOrganizationCurrency';
import { useOrganizationStore } from '../../store/organization.store';
import { formatDate } from '../../lib/date';
import {
    baseUnitOf,
    type ArticleBatch,
    type ArticleRow,
    type StockUnitCode,
} from '../../data/types/article';
import type { RootStackParamList } from '../../navigation/types';

const P = {
    bg: '#FAFAFA',
    fg: '#18181B',
    muted: '#71717A',
    border: '#E4E4E7',
    card: '#FFFFFF',
    subtleBg: '#F9FAFB',
    amber: '#B45309',
    rose: '#B91C1C',
};

type Route = RouteProp<RootStackParamList, 'Articles.Show'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;
type Movement = Awaited<ReturnType<typeof ArticlesRepo.recentMovements>>[number];

/** Nombre de jours entre aujourd'hui et une date YYYY-MM-DD (négatif si passée). */
function daysUntil(isoDate: string): number {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((new Date(`${isoDate}T00:00:00`).getTime() - today.getTime()) / 86_400_000);
}

export default function ArticleShowScreen() {
    const { t } = useTranslation();
    const { id } = useRoute<Route>().params;
    const navigation = useNavigation<Nav>();
    const { formatCurrency } = useOrganizationCurrency();
    const orgId = useOrganizationStore((s) => s.organization?.id ?? null);

    const [article, setArticle] = React.useState<ArticleRow | null>(null);
    const [batches, setBatches] = React.useState<ArticleBatch[]>([]);
    const [stats, setStats] = React.useState({ total_sold: 0, total_revenue: 0 });
    const [movements, setMovements] = React.useState<Movement[]>([]);
    const [alertDays, setAlertDays] = React.useState(0);
    const [loading, setLoading] = React.useState(true);

    useFocusEffect(
        React.useCallback(() => {
            (async () => {
                const [a, b, s, m, days] = await Promise.all([
                    ArticlesRepo.find(id),
                    ArticlesRepo.batches(id),
                    ArticlesRepo.stats(id),
                    ArticlesRepo.recentMovements(id, 10),
                    SettingsRepo.expiryAlertDays(orgId),
                ]);
                setArticle(a);
                setBatches(b);
                setStats(s);
                setMovements(m);
                setAlertDays(days);
                setLoading(false);
            })();
        }, [id, orgId]),
    );

    if (loading) {
        return (
            <View style={styles.center}>
                <ActivityIndicator size="large" />
            </View>
        );
    }

    if (!article) {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>{t('articles.notFound')}</Text>
            </View>
        );
    }

    const baseUnit = baseUnitOf(article.units);
    const unitLabel = (code: StockUnitCode) => t(`enums.stockUnit.${code}`);
    const inBase = (n: number) => (baseUnit ? `${n} ${unitLabel(baseUnit.unit_code)}` : String(n));

    return (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <View style={{ gap: 10 }}>
                <Badge variant="secondary">{t('articles.badgeOne')}</Badge>
                <Text style={styles.h1}>{article.name}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button
                        onPress={() => navigation.navigate('Articles.Edit', { id: article.id })}
                        leftIcon={<Pencil size={16} color="#FAFAFA" />}
                        style={{ flex: 1 }}
                    >
                        {t('common.edit')}
                    </Button>
                    <Button variant="outline" onPress={() => navigation.goBack()} style={{ flex: 1 }}>
                        {t('common.back')}
                    </Button>
                </View>
            </View>

            <View style={styles.statsRow}>
                <StatCard label={t('articles.sellableStock')} value={inBase(article.sellable_stock)} />
                <StatCard label={t('articles.revenue')} value={formatCurrency(stats.total_revenue)} />
            </View>

            {/* Formes de vente */}
            <Card>
                <CardContent>
                    <Text style={styles.h2}>{t('articles.stockTypes')}</Text>
                    <View style={{ gap: 8, marginTop: 12 }}>
                        {article.units.map((u) => (
                            <View key={u.unit_code} style={styles.row}>
                                <View style={{ flex: 1 }}>
                                    <Text style={styles.rowTitle}>{unitLabel(u.unit_code)}</Text>
                                    <Text style={styles.muted}>
                                        {u.base_quantity === 1
                                            ? t('articles.baseUnit')
                                            : t('articles.containsCount', {
                                                  n: u.base_quantity,
                                                  base: baseUnit ? unitLabel(baseUnit.unit_code) : '',
                                              })}
                                    </Text>
                                </View>
                                <Text style={styles.rowValue}>{formatCurrency(u.price)}</Text>
                            </View>
                        ))}
                    </View>
                </CardContent>
            </Card>

            {/* Lots */}
            <Card>
                <CardContent>
                    <Text style={styles.h2}>{t('articles.batches')}</Text>
                    <View style={{ gap: 8, marginTop: 12 }}>
                        {batches.length === 0 ? (
                            <View style={styles.emptyBox}>
                                <Text style={styles.muted}>{t('articles.noBatches')}</Text>
                            </View>
                        ) : (
                            batches.map((b) => {
                                const days = daysUntil(b.expiration_date);
                                const color = days < 0 ? P.rose : days <= alertDays ? P.amber : P.fg;
                                return (
                                    <View key={b.id} style={styles.row}>
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.rowTitle}>{b.batch_number || t('stock.noBatchNumber')}</Text>
                                            <Text style={[styles.muted, { color }]}>
                                                {days < 0
                                                    ? t('reports.expiredOn', { date: formatDate(b.expiration_date) })
                                                    : t('reports.expiresOn', { date: formatDate(b.expiration_date) })}
                                            </Text>
                                        </View>
                                        <Text style={styles.rowValue}>{inBase(b.quantity)}</Text>
                                    </View>
                                );
                            })
                        )}
                    </View>
                </CardContent>
            </Card>

            {/* Fiche produit */}
            <Card>
                <CardContent>
                    <Text style={styles.sectionLabel}>{t('common.information')}</Text>
                    <Text style={styles.h2}>{t('articles.productSheet')}</Text>
                    <View style={styles.dl}>
                        <Field label={t('common.category')} value={article.category_name ?? t('common.noCategory')} />
                        <Field label={t('articles.barcode')} value={article.barcode ?? '-'} />
                        <Field
                            label={t('articles.costPrice')}
                            value={article.cost_price != null ? formatCurrency(article.cost_price) : '-'}
                        />
                        <Field
                            label={t('articles.alertThreshold')}
                            value={article.alert_threshold != null ? inBase(article.alert_threshold) : '-'}
                        />
                        <Field label={t('articles.totalStock')} value={inBase(article.current_stock)} />
                        <Field label={t('articles.totalSold')} value={inBase(stats.total_sold)} />
                    </View>
                    <Separator style={{ marginVertical: 14 }} />
                    <View style={styles.descriptionBox}>
                        <Text style={styles.muted}>{article.description || t('articles.noDescription')}</Text>
                    </View>
                </CardContent>
            </Card>

            {/* Mouvements */}
            <Card>
                <CardContent>
                    <Text style={styles.h2}>{t('articles.recentMovements')}</Text>
                    <View style={{ gap: 10, marginTop: 14 }}>
                        {movements.length === 0 ? (
                            <View style={styles.emptyBox}>
                                <Text style={styles.muted}>{t('articles.noMovements')}</Text>
                            </View>
                        ) : (
                            movements.map((m) => (
                                <View key={m.id} style={styles.row}>
                                    <View style={{ flex: 1, minWidth: 0 }}>
                                        <Text style={styles.rowTitle}>{t(`enums.movementType.${m.movement_type}`)}</Text>
                                        <Text style={styles.muted} numberOfLines={1}>
                                            {m.reason || t('stock.noReason')} · {m.user_name ?? '-'}
                                        </Text>
                                    </View>
                                    <View style={{ alignItems: 'flex-end' }}>
                                        <Text style={styles.rowValue}>
                                            {m.quantity} {unitLabel(m.unit_code)}
                                        </Text>
                                        <Text style={styles.muted}>
                                            {m.stock_before} → {m.stock_after}
                                        </Text>
                                    </View>
                                </View>
                            ))
                        )}
                    </View>
                </CardContent>
            </Card>
        </ScrollView>
    );
}

function StatCard({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.statCard}>
            <Text style={styles.statLabel}>{label}</Text>
            <Text style={styles.statValue} numberOfLines={1}>
                {value}
            </Text>
        </View>
    );
}

function Field({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.field}>
            <Text style={styles.fieldLabel}>{label}</Text>
            <Text style={styles.fieldValue} numberOfLines={2}>
                {value}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: P.bg },
    content: { padding: 16, gap: 16, paddingBottom: 40, backgroundColor: P.bg },
    h1: { fontSize: 22, fontWeight: '800', color: P.fg },
    h2: { fontSize: 18, fontWeight: '700', color: P.fg },
    muted: { fontSize: 13, color: P.muted },
    statsRow: { flexDirection: 'row', gap: 8 },
    statCard: {
        flex: 1,
        backgroundColor: P.card,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: P.border,
        padding: 12,
        gap: 6,
    },
    statLabel: { fontSize: 11, color: P.muted, textTransform: 'uppercase', letterSpacing: 0.4 },
    statValue: { fontSize: 18, fontWeight: '700', color: P.fg },
    sectionLabel: { fontSize: 11, color: P.muted, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 },
    dl: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14, rowGap: 12 },
    field: { width: '50%', paddingRight: 12 },
    fieldLabel: { fontSize: 12, color: P.muted },
    fieldValue: { fontSize: 14, fontWeight: '600', color: P.fg, marginTop: 2 },
    descriptionBox: { backgroundColor: P.subtleBg, padding: 12, borderRadius: 10 },
    emptyBox: {
        padding: 20,
        borderRadius: 10,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: P.border,
        alignItems: 'center',
    },
    row: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        padding: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: P.border,
        backgroundColor: P.subtleBg,
    },
    rowTitle: { fontSize: 14, fontWeight: '600', color: P.fg, marginBottom: 2 },
    rowValue: { fontSize: 14, fontWeight: '700', color: P.fg },
});
