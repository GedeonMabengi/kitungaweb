// src/data/types/reports.ts
import type { StockUnitCode } from './article';

export type ReportsFilters = {
    start_date?: string; // YYYY-MM-DD
    end_date?: string;
};

export type SalesTotals = {
    count: number;
    amount: number;
};

export type SalesByDay = {
    date: string;
    count: number;
    total: number;
};

export type SalesByUser = {
    user_id: number | null;
    user_name: string | null;
    count: number;
    total: number;
};

export type TopArticle = {
    id: number;
    name: string;
    /** Quantité vendue en unités de base */
    total_quantity: number;
    base_unit_code: StockUnitCode | null;
    total_revenue: number;
};

export type RecentSaleRow = {
    id: number;
    reference: string;
    customer_name: string | null;
    user_name: string | null;
    total_amount: number;
    created_at: string;
};

export type CashTotals = {
    opening: number;
    inputs: number;
    outputs: number;
    difference: number;
};

export type DailyCashSummary = {
    id: number;
    date: string;
    user_name: string | null;
    status: 'OPEN' | 'CLOSED';
    opening_balance: number;
    total_input: number;
    total_output: number;
    difference: number | null;
};

export type StockTotals = {
    stockValue: number;
    lowStockCount: number;
    expiringSoonCount: number;
    expiredCount: number;
};

export type LowStockArticle = {
    id: number;
    name: string;
    /** Stock vendable en unités de base */
    current_stock: number;
    alert_threshold: number;
    base_unit_code: StockUnitCode | null;
};

/** Lot en stock proche de l'expiration (ou déjà expiré). */
export type ExpiringBatch = {
    batch_id: number;
    article_id: number;
    name: string;
    batch_number: string | null;
    expiration_date: string;
    /** Quantité du lot en unités de base */
    quantity: number;
    base_unit_code: StockUnitCode | null;
};

export type MovementSummary = {
    movement_type: string;
    count: number;
};

export type RecentMovementRow = {
    id: number;
    article_name: string | null;
    user_name: string | null;
    movement_type: string;
    unit_code: StockUnitCode;
    quantity: number;
    created_at: string;
};

/** Plage par défaut : mois en cours. */
export function defaultRange(): { start_date: string; end_date: string } {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const first = new Date(y, m, 1);
    const last = new Date(y, m + 1, 0);
    const fmt = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
            d.getDate(),
        ).padStart(2, '0')}`;
    return { start_date: fmt(first), end_date: fmt(last) };
}