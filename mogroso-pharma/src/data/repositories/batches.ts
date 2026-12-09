// src/data/repositories/batches.ts
// Opérations sur les lots, à appeler depuis une transaction.
import type { SQLiteDatabase } from 'expo-sqlite';
import i18n from '../../i18n';
import type { StockMovementType } from '../types/stock';

export type BatchAllocation = { batch_id: number; quantity: number };

type BatchStock = { id: number; quantity: number };

/**
 * Répartit `quantity` unités entre des lots déjà triés par date d'expiration croissante
 * (premier expiré, premier sorti). Retourne null si le stock des lots ne suffit pas.
 */
export function allocateFefo(batches: BatchStock[], quantity: number): BatchAllocation[] | null {
    const allocations: BatchAllocation[] = [];
    let remaining = quantity;
    for (const batch of batches) {
        if (remaining <= 0) break;
        const take = Math.min(batch.quantity, remaining);
        if (take > 0) {
            allocations.push({ batch_id: batch.id, quantity: take });
            remaining -= take;
        }
    }
    return remaining > 0 ? null : allocations;
}

/** Stock total d'un article, en unités de base. */
export async function stockOf(db: SQLiteDatabase, articleId: number): Promise<number> {
    const row = await db.getFirstAsync<{ total: number }>(
        `SELECT COALESCE(SUM(quantity), 0) AS total FROM article_batches WHERE article_id = ?`,
        [articleId],
    );
    return row?.total ?? 0;
}

/** Contenance d'une forme de vente de l'article, ou erreur si l'article ne la propose pas. */
export async function unitOf(
    db: SQLiteDatabase,
    articleId: number,
    unitCode: string,
): Promise<{ base_quantity: number; price: number }> {
    const unit = await db.getFirstAsync<{ base_quantity: number; price: number }>(
        `SELECT base_quantity, price FROM article_units WHERE article_id = ? AND unit_code = ?`,
        [articleId, unitCode],
    );
    if (!unit) {
        throw new Error(i18n.t('errors.unitNotAvailable', { unit: i18n.t(`enums.stockUnit.${unitCode}`) }));
    }
    return unit;
}

/**
 * Retire `quantity` unités de base des lots de l'article, premier expiré premier sorti.
 * Les lots périmés sont exclus sauf si `includeExpired` est vrai (destruction, casse).
 */
export async function consumeFefo(
    db: SQLiteDatabase,
    articleId: number,
    quantity: number,
    options: { includeExpired: boolean; articleName: string },
): Promise<BatchAllocation[]> {
    const batches = await db.getAllAsync<BatchStock>(
        `SELECT id, quantity FROM article_batches
         WHERE article_id = ? AND quantity > 0
           ${options.includeExpired ? '' : "AND date(expiration_date) >= date('now')"}
         ORDER BY expiration_date ASC, id ASC`,
        [articleId],
    );
    const allocations = allocateFefo(batches, quantity);
    if (!allocations) {
        const available = batches.reduce((sum, b) => sum + b.quantity, 0);
        throw new Error(
            i18n.t(options.includeExpired ? 'errors.insufficientStockFor' : 'errors.insufficientSellableStock', {
                name: options.articleName,
                available,
                requested: quantity,
            }),
        );
    }
    for (const a of allocations) {
        await db.runAsync(
            `UPDATE article_batches SET quantity = quantity - ?, updated_at = datetime('now') WHERE id = ?`,
            [a.quantity, a.batch_id],
        );
    }
    return allocations;
}

/** Remet des quantités dans les lots (annulation de vente). */
export async function restoreBatches(db: SQLiteDatabase, allocations: BatchAllocation[]): Promise<void> {
    for (const a of allocations) {
        await db.runAsync(
            `UPDATE article_batches SET quantity = quantity + ?, updated_at = datetime('now') WHERE id = ?`,
            [a.quantity, a.batch_id],
        );
    }
}

/** Enregistre un mouvement de stock et sa répartition par lot. */
export async function recordMovement(
    db: SQLiteDatabase,
    input: {
        organization_id: number | null;
        article_id: number;
        user_id: number;
        sale_item_id?: number | null;
        movement_type: StockMovementType;
        unit_code: string;
        quantity: number;
        /** Variation signée en unités de base */
        base_quantity: number;
        stock_before: number;
        reason: string | null;
        reference?: string | null;
        notes?: string | null;
    },
    allocations: BatchAllocation[],
    /** +1 si les allocations ajoutent du stock, -1 si elles en retirent */
    sign: 1 | -1,
): Promise<number> {
    const result = await db.runAsync(
        `INSERT INTO stock_movements
            (organization_id, article_id, user_id, sale_item_id, movement_type,
             unit_code, quantity, base_quantity, stock_before, stock_after,
             reason, reference, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            input.organization_id,
            input.article_id,
            input.user_id,
            input.sale_item_id ?? null,
            input.movement_type,
            input.unit_code,
            input.quantity,
            input.base_quantity,
            input.stock_before,
            input.stock_before + input.base_quantity,
            input.reason,
            input.reference ?? null,
            input.notes ?? null,
        ],
    );
    const movementId = result.lastInsertRowId;
    for (const a of allocations) {
        await db.runAsync(
            `INSERT INTO stock_movement_batches (movement_id, batch_id, quantity) VALUES (?, ?, ?)`,
            [movementId, a.batch_id, sign * a.quantity],
        );
    }
    return movementId;
}
