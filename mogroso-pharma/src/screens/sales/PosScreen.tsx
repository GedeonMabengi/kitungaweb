// src/screens/sales/PosScreen.tsx
// Parcours : catalogue → choix des formes → « Passer à la vente » → formulaire → validation → reçu.
import * as React from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Package, ShoppingCart } from 'lucide-react-native';

import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { useArticles } from '../../hooks/useArticles';
import { useCategories } from '../../hooks/useCategories';
import { useCashDashboard } from '../../hooks/useCash';
import { useOrganizationCurrency } from '../../hooks/useOrganizationCurrency';
import { useOrganizationStore } from '../../store/organization.store';
import { useSessionStore } from '../../store/session.store';
import type { StockUnitCode } from '../../data/types/article';
import type { RootStackParamList } from '../../navigation/types';
import { changeQuantity, changeUnit, linePrice, type CartLine } from './pos/cart';
import { ProductCard } from './pos/ProductCard';
import { CheckoutSheet, type SaleResult } from './pos/CheckoutSheet';
import { SaleSuccessModal } from './pos/SaleSuccessModal';

const P = {
    bg: '#FAFAFA',
    fg: '#18181B',
    muted: '#71717A',
    border: '#E4E4E7',
    card: '#FFFFFF',
    dark: '#0F172A',
    amber: '#B45309',
    rose: '#B91C1C',
};

type Nav = NativeStackNavigationProp<RootStackParamList>;

export default function PosScreen() {
    const { t } = useTranslation();
    const navigation = useNavigation<Nav>();
    const { width } = useWindowDimensions();
    const numColumns = width >= 700 ? 2 : 1;

    const orgId = useOrganizationStore((s) => s.organization?.id ?? null);
    const orgName = useOrganizationStore((s) => s.organization?.name) || t('pos.defaultShopName');
    const userId = useSessionStore((s) => s.user?.id ?? 1);
    const { formatCurrency } = useOrganizationCurrency();
    const { openRegister, loading: loadingRegister, refresh: refreshRegister } = useCashDashboard();

    const [search, setSearch] = React.useState('');
    const [categoryId, setCategoryId] = React.useState<number | null>(null);
    const { data: categories } = useCategories();
    const {
        data: articles,
        loading: loadingArticles,
        setFilters,
        refresh: refreshArticles,
    } = useArticles({ per_page: 200, page: 1 });

    const [cart, setCart] = React.useState<CartLine[]>([]);
    const [checkoutOpen, setCheckoutOpen] = React.useState(false);
    const [stockWarning, setStockWarning] = React.useState<string | null>(null);
    const [saleSuccess, setSaleSuccess] = React.useState<SaleResult | null>(null);

    useFocusEffect(
        React.useCallback(() => {
            refreshRegister();
            refreshArticles();
        }, [refreshRegister, refreshArticles]),
    );

    React.useEffect(() => {
        const timer = setTimeout(() => setFilters({ search, category_id: categoryId, per_page: 200, page: 1 }), 250);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search, categoryId]);

    const sellable = articles.filter((a) => a.is_active === 1 && a.units.length > 0);
    const cartTotal = cart.reduce((sum, l) => sum + linePrice(l), 0);
    const cartCount = cart.length;

    /** Applique un changement de panier, ou retourne le message à afficher si le stock ne suffit pas. */
    const applyCart = (next: CartLine[] | null, articleName: string): string | null => {
        if (!next) return t('pos.notEnoughStock', { name: articleName });
        setCart(next);
        if (next.length === 0) setCheckoutOpen(false);
        return null;
    };

    const addToCart = (articleId: number, unitCode: StockUnitCode) => {
        const article = articles.find((a) => a.id === articleId);
        if (!article) return;
        setStockWarning(applyCart(changeQuantity(cart, article, unitCode, 1), article.name));
    };

    const inCartFor = (articleId: number) =>
        Object.fromEntries(cart.filter((l) => l.article.id === articleId).map((l) => [l.unit_code, l.quantity]));

    if (loadingRegister) {
        return (
            <View style={styles.center}>
                <Skeleton height={200} borderRadius={12} />
            </View>
        );
    }

    if (!openRegister) {
        return (
            <SafeAreaView style={styles.safe} edges={['bottom']}>
                <View style={styles.blockedWrap}>
                    <View style={styles.blockedIcon}>
                        <ShoppingCart size={32} color={P.amber} />
                    </View>
                    <Text style={styles.blockedTitle}>{t('pos.blockedTitle')}</Text>
                    <Text style={styles.blockedText}>{t('pos.blockedText')}</Text>
                    <Button
                        onPress={() => navigation.navigate('Main', { screen: 'Cash.Dashboard' } as any)}
                        style={{ marginTop: 16 }}
                    >
                        {t('pos.goToCash')}
                    </Button>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safe} edges={['bottom']}>
            <View style={styles.topBar}>
                <View style={{ flex: 1 }}>
                    <Text style={styles.topLabel}>{t('pos.activeRegister')}</Text>
                    <Text style={styles.topValue}>{formatCurrency(openRegister.opening_balance)}</Text>
                </View>
                <Badge variant="default">{t('pos.day', { date: openRegister.date })}</Badge>
            </View>

            <View style={styles.filters}>
                <Input
                    placeholder={t('articles.searchPlaceholder')}
                    value={search}
                    onChangeText={setSearch}
                    autoCapitalize="none"
                />
                <Select
                    value={categoryId}
                    onValueChange={(v) => setCategoryId(v)}
                    placeholder={t('articles.allCategories')}
                    title={t('common.category')}
                    options={[
                        { label: t('articles.allCategories'), value: null as any },
                        ...categories.map((c) => ({ label: c.name, value: c.id })),
                    ]}
                />
                {stockWarning ? <Text style={styles.warning}>{stockWarning}</Text> : null}
            </View>

            <FlatList
                data={sellable}
                keyExtractor={(item) => String(item.id)}
                numColumns={numColumns}
                key={numColumns}
                contentContainerStyle={styles.listContent}
                columnWrapperStyle={numColumns > 1 ? { gap: 10 } : undefined}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                    <ProductCard
                        article={item}
                        inCart={inCartFor(item.id)}
                        formatCurrency={formatCurrency}
                        onAdd={(unit) => addToCart(item.id, unit)}
                    />
                )}
                ListEmptyComponent={
                    loadingArticles ? (
                        <View style={{ gap: 10 }}>
                            {[1, 2, 3].map((i) => (
                                <Skeleton key={i} height={120} borderRadius={12} />
                            ))}
                        </View>
                    ) : (
                        <View style={styles.empty}>
                            <Package size={32} color={P.muted} />
                            <Text style={styles.muted}>{t('articles.empty')}</Text>
                        </View>
                    )
                }
            />

            {cartCount > 0 ? (
                <Pressable
                    onPress={() => setCheckoutOpen(true)}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.cartBar, pressed && { opacity: 0.95 }]}
                >
                    <View style={styles.cartBarLeft}>
                        <View style={styles.cartBarIcon}>
                            <ShoppingCart size={18} color="#FFFFFF" />
                        </View>
                        <View>
                            <Text style={styles.cartBarCount}>{t('pos.goToCheckout')}</Text>
                            <Text style={styles.cartBarLabel}>
                                {t(cartCount > 1 ? 'pos.linesMany' : 'pos.linesOne', { n: cartCount })}
                            </Text>
                        </View>
                    </View>
                    <Text style={styles.cartBarTotal}>{formatCurrency(cartTotal)}</Text>
                </Pressable>
            ) : null}

            <CheckoutSheet
                visible={checkoutOpen}
                cart={cart}
                organizationId={orgId}
                userId={userId}
                cashRegisterId={openRegister.id}
                formatCurrency={formatCurrency}
                onClose={() => setCheckoutOpen(false)}
                onChangeQuantity={(index, delta) =>
                    applyCart(changeQuantity(cart, cart[index].article, cart[index].unit_code, delta), cart[index].article.name)
                }
                onChangeUnit={(index, unit) => applyCart(changeUnit(cart, index, unit), cart[index].article.name)}
                onRemove={(index) => applyCart(cart.filter((_, i) => i !== index), '')}
                onClear={() => applyCart([], '')}
                onSuccess={(result) => {
                    setCheckoutOpen(false);
                    setCart([]);
                    setStockWarning(null);
                    setSaleSuccess(result);
                    refreshArticles();
                    refreshRegister();
                }}
            />

            <SaleSuccessModal
                sale={saleSuccess}
                organizationName={orgName}
                formatCurrency={formatCurrency}
                onClose={() => setSaleSuccess(null)}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    safe: { flex: 1, backgroundColor: P.bg },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: P.card,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: P.border,
    },
    topLabel: { fontSize: 11, color: P.muted, textTransform: 'uppercase', letterSpacing: 1 },
    topValue: { fontSize: 18, fontWeight: '800', color: P.fg, marginTop: 2 },
    filters: {
        paddingHorizontal: 16,
        paddingVertical: 12,
        gap: 8,
        backgroundColor: P.card,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: P.border,
    },
    warning: { fontSize: 13, color: P.rose },
    listContent: { padding: 16, gap: 10, paddingBottom: 100 },
    blockedWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
    blockedIcon: {
        width: 64,
        height: 64,
        borderRadius: 20,
        backgroundColor: '#FEF3C7',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 10,
    },
    blockedTitle: { fontSize: 22, fontWeight: '800', color: P.fg, textAlign: 'center' },
    blockedText: { fontSize: 14, color: P.muted, textAlign: 'center' },
    cartBar: {
        position: 'absolute',
        bottom: 16,
        left: 16,
        right: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 12,
        backgroundColor: P.dark,
        borderRadius: 14,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 12,
        elevation: 8,
    },
    cartBarLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    cartBarIcon: {
        width: 36,
        height: 36,
        borderRadius: 10,
        backgroundColor: 'rgba(255,255,255,0.15)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    cartBarCount: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
    cartBarLabel: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
    cartBarTotal: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
    empty: { padding: 40, alignItems: 'center', gap: 12 },
    muted: { color: P.muted, fontSize: 14 },
});
