// src/data/repositories/stockMovements.repo.ts
import { getDb } from '../db/client';
import i18n from '../../i18n';
import { consumeFefo, recordMovement, stockOf, unitOf } from './batches';
import type { StockUnitCode } from '../types/article';
import type { StockMovementFilters, StockMovementRow } from '../types/stock';

type MovementCommon = {
    organization_id: number | null;
    article_id: number;
    user_id: number;
    unit_code: StockUnitCode;
    quantity: number;
    reason: string;
    reference: string | null;
    notes: string | null;
};

async function articleName(articleId: number): Promise<string> {
    const db = await getDb();
    const row = await db.getFirstAsync<{ name: string }>(
        `SELECT name FROM articles WHERE id = ? AND deleted_at IS NULL`,
        [articleId],
    );
    if (!row) throw new Error(i18n.t('articles.notFound'));
    return row.name;
}

export const StockMovementsRepo = {
    async list(filters: StockMovementFilters = {}): Promise<{ data: StockMovementRow[]; total: number }> {
        const db = await getDb();

        const where: string[] = ['1 = 1'];
        const params: (string | number)[] = [];

        if (filters.search) {
            where.push('(a.name LIKE ? OR a.barcode LIKE ?)');
            const s = `%${filters.search}%`;
            params.push(s, s);
        }
        if (filters.article_id) {
            where.push('m.article_id = ?');
            params.push(filters.article_id);
        }
        if (filters.movement_type) {
            where.push('m.movement_type = ?');
            params.push(filters.movement_type);
        }

        const whereSql = `WHERE ${where.join(' AND ')}`;

        const totalRow = await db.getFirstAsync<{ total: number }>(
            `SELECT COUNT(*) AS total
             FROM stock_movements m
             LEFT JOIN articles a ON a.id = m.article_id
             ${whereSql}`,
            params,
        );

        const page = filters.page ?? 1;
        const perPage = filters.per_page ?? 20;

        const rows = await db.getAllAsync<StockMovementRow>(
            `SELECT m.*,
                    a.name AS article_name,
                    (SELECT unit_code FROM article_units au
                      WHERE au.article_id = m.article_id AND au.base_quantity = 1) AS base_unit_code,
                    u.name AS user_name
             FROM stock_movements m
             LEFT JOIN articles a ON a.id = m.article_id
             LEFT JOIN users    u ON u.id = m.user_id
             ${whereSql}
             ORDER BY m.created_at DESC, m.id DESC
             LIMIT ? OFFSET ?`,
            [...params, perPage, (page - 1) * perPage],
        );

        return { data: rows, total: totalRow?.total ?? 0 };
    },

    /** Réception de marchandise : crée un nouveau lot. */
    async receive(
        input: MovementCommon & { expiration_date: string; batch_number: string | null },
    ): Promise<void> {
        const db = await getDb();
        await articleName(input.article_id);

        await db.withTransactionAsync(async () => {
            const unit = await unitOf(db, input.article_id, input.unit_code);
            const baseQuantity = input.quantity * unit.base_quantity;
            const stockBefore = await stockOf(db, input.article_id);

            const batch = await db.runAsync(
                `INSERT INTO article_batches
                    (organization_id, article_id, batch_number, expiration_date, initial_quantity, quantity)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [input.organization_id, input.article_id, input.batch_number, input.expiration_date, baseQuantity, baseQuantity],
            );

            await recordMovement(
                db,
                { ...input, movement_type: 'IN', base_quantity: baseQuantity, stock_before: stockBefore },
                [{ batch_id: batch.lastInsertRowId, quantity: baseQuantity }],
                1,
            );
        });
    },

    /**
     * Sortie de stock (casse, destruction, don…).
     * Sans lot précisé, on retire d'abord des lots qui expirent le plus tôt, périmés compris.
     */
    async remove(input: MovementCommon & { batch_id: number | null }): Promise<void> {
        const db = await getDb();
        const name = await articleName(input.article_id);

        await db.withTransactionAsync(async () => {
            const unit = await unitOf(db, input.article_id, input.unit_code);
            const baseQuantity = input.quantity * unit.base_quantity;
            const stockBefore = await stockOf(db, input.article_id);

            let allocations;
            if (input.batch_id) {
                const batch = await db.getFirstAsync<{ quantity: number }>(
                    `SELECT quantity FROM article_batches WHERE id = ? AND article_id = ?`,
                    [input.batch_id, input.article_id],
                );
                if (!batch || batch.quantity < baseQuantity) {
                    throw new Error(
                        i18n.t('errors.insufficientStock', { available: batch?.quantity ?? 0, requested: baseQuantity }),
                    );
                }
                await db.runAsync(
                    `UPDATE article_batches SET quantity = quantity - ?, updated_at = datetime('now') WHERE id = ?`,
                    [baseQuantity, input.batch_id],
                );
                allocations = [{ batch_id: input.batch_id, quantity: baseQuantity }];
            } else {
                allocations = await consumeFefo(db, input.article_id, baseQuantity, {
                    includeExpired: true,
                    articleName: name,
                });
            }

            await recordMovement(
                db,
                { ...input, movement_type: 'OUT', base_quantity: -baseQuantity, stock_before: stockBefore },
                allocations,
                -1,
            );
        });
    },

    /** Inventaire : la quantité saisie remplace le stock compté du lot. */
    async adjust(input: MovementCommon & { batch_id: number }): Promise<void> {
        const db = await getDb();
        await articleName(input.article_id);

        await db.withTransactionAsync(async () => {
            const unit = await unitOf(db, input.article_id, input.unit_code);
            const counted = input.quantity * unit.base_quantity;
            const batch = await db.getFirstAsync<{ quantity: number }>(
                `SELECT quantity FROM article_batches WHERE id = ? AND article_id = ?`,
                [input.batch_id, input.article_id],
            );
            if (!batch) throw new Error(i18n.t('errors.batchNotFound'));

            const delta = counted - batch.quantity;
            const stockBefore = await stockOf(db, input.article_id);

            await db.runAsync(
                `UPDATE article_batches SET quantity = ?, updated_at = datetime('now') WHERE id = ?`,
                [counted, input.batch_id],
            );

            await recordMovement(
                db,
                { ...input, movement_type: 'ADJUSTMENT', base_quantity: delta, stock_before: stockBefore },
                delta === 0 ? [] : [{ batch_id: input.batch_id, quantity: Math.abs(delta) }],
                delta >= 0 ? 1 : -1,
            );
        });
    },
};
