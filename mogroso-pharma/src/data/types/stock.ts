// src/data/types/stock.ts
import type { StockUnitCode } from './article';

export type StockMovementType = 'IN' | 'OUT' | 'ADJUSTMENT' | 'SALE' | 'RETURN';

export type StockMovement = {
    id: number;
    organization_id: number | null;
    article_id: number;
    user_id: number;
    sale_item_id: number | null;
    movement_type: StockMovementType;
    /** Forme saisie et quantité dans cette forme */
    unit_code: StockUnitCode;
    quantity: number;
    /** Variation signée en unités de base */
    base_quantity: number;
    stock_before: number;
    stock_after: number;
    reason: string | null;
    reference: string | null;
    notes: string | null;
    created_at: string;
};

/** Mouvement enrichi (JOIN article + user) */
export type StockMovementRow = StockMovement & {
    article_name: string | null;
    base_unit_code: StockUnitCode | null;
    user_name: string | null;
};

export type StockMovementFilters = {
    search?: string;
    article_id?: number | null;
    movement_type?: StockMovementType | '';
    page?: number;
    per_page?: number;
};
