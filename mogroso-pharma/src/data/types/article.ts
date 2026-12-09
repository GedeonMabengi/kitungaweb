// src/data/types/article.ts

/**
 * Formes de vente d'un produit pharmaceutique, de la plus petite à la plus grande.
 * La plus petite forme choisie pour un article devient son unité de base.
 */
export const STOCK_UNITS = [
    'TABLET',
    'CAPSULE',
    'SACHET',
    'AMPOULE',
    'HALF_BLISTER',
    'BLISTER',
    'BOTTLE',
    'TUBE',
    'BOX',
    'PACK',
] as const;

export type StockUnitCode = (typeof STOCK_UNITS)[number];

export type Article = {
    id: number;
    organization_id: number | null;
    category_id: number | null;
    name: string;
    barcode: string | null;
    description: string | null;
    /** Prix d'achat par unité de base */
    cost_price: number | null;
    /** Seuil d'alerte en unités de base */
    alert_threshold: number | null;
    is_active: number;
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
};

export type ArticleUnit = {
    id: number;
    article_id: number;
    unit_code: StockUnitCode;
    /** Nombre d'unités de base contenues dans cette forme (1 pour l'unité de base) */
    base_quantity: number;
    price: number;
};

export type ArticleBatch = {
    id: number;
    article_id: number;
    batch_number: string | null;
    expiration_date: string;
    initial_quantity: number;
    quantity: number;
    received_at: string;
};

/** Article enrichi : catégorie, stock agrégé des lots et formes de vente. */
export type ArticleRow = Article & {
    category_name: string | null;
    /** Stock total en unités de base */
    current_stock: number;
    /** Stock non périmé, donc vendable, en unités de base */
    sellable_stock: number;
    next_expiration_date: string | null;
    units: ArticleUnit[];
};

export type ArticleFilters = {
    search?: string;
    category_id?: number | null;
    stock_status?: StockStatus | '';
    page?: number;
    per_page?: number;
};

export type StockStatus = 'ok' | 'low' | 'out';

/** Forme de base d'un article : celle qui contient une seule unité de base. */
export function baseUnitOf(units: ArticleUnit[]): ArticleUnit | null {
    return units.find((u) => u.base_quantity === 1) ?? null;
}

/** Trie des formes de vente de la plus petite à la plus grande. */
export function sortUnits<T extends { unit_code: StockUnitCode; base_quantity: number }>(units: T[]): T[] {
    return [...units].sort(
        (a, b) =>
            a.base_quantity - b.base_quantity ||
            STOCK_UNITS.indexOf(a.unit_code) - STOCK_UNITS.indexOf(b.unit_code),
    );
}

export function stockStatusOf(article: Pick<ArticleRow, 'sellable_stock' | 'alert_threshold'>): StockStatus {
    if (article.sellable_stock <= 0) return 'out';
    if (article.alert_threshold != null && article.sellable_stock <= article.alert_threshold) return 'low';
    return 'ok';
}
