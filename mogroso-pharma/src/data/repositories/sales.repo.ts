// src/data/repositories/sales.repo.ts
import { getDb } from '../db/client';
import i18n from '../../i18n';
import {
    consumeFefo,
    recordMovement,
    restoreBatches,
    stockOf,
    unitOf,
    type BatchAllocation,
} from './batches';
import type { NewSaleInput, SaleFilters, SaleItemRow, SaleRow } from '../types/sale';

export const SalesRepo = {
    async list(orgId: number | null, filters: SaleFilters = {}): Promise<{ data: SaleRow[]; total: number }> {
        const db = await getDb();

        const where: string[] = ['s.deleted_at IS NULL'];
        const params: (string | number)[] = [];

        if (orgId) {
            where.push('s.organization_id = ?');
            params.push(orgId);
        }
        if (filters.search) {
            where.push('(s.reference LIKE ? OR s.customer_name LIKE ?)');
            const q = `%${filters.search}%`;
            params.push(q, q);
        }
        if (filters.status) {
            where.push('s.payment_status = ?');
            params.push(filters.status);
        }
        if (filters.payment_method) {
            where.push('s.payment_method = ?');
            params.push(filters.payment_method);
        }

        const whereSql = `WHERE ${where.join(' AND ')}`;

        const totalRow = await db.getFirstAsync<{ total: number }>(
            `SELECT COUNT(*) AS total FROM sales s ${whereSql}`,
            params,
        );

        const rows = await db.getAllAsync<SaleRow>(
            `SELECT s.*, u.name AS user_name
             FROM sales s
             LEFT JOIN users u ON u.id = s.user_id
             ${whereSql}
             ORDER BY s.created_at DESC, s.id DESC
             LIMIT 100`,
            params,
        );

        return { data: rows, total: totalRow?.total ?? 0 };
    },

    async find(saleId: number): Promise<{ sale: SaleRow | null; items: SaleItemRow[] }> {
        const db = await getDb();

        const sale = await db.getFirstAsync<SaleRow>(
            `SELECT s.*, u.name AS user_name
             FROM sales s
             LEFT JOIN users u ON u.id = s.user_id
             WHERE s.id = ?`,
            [saleId],
        );

        const items = await db.getAllAsync<SaleItemRow>(
            `SELECT si.*, a.name AS article_name
             FROM sale_items si
             LEFT JOIN articles a ON a.id = si.article_id
             WHERE si.sale_id = ?
             ORDER BY si.id ASC`,
            [saleId],
        );

        return { sale, items };
    },

    /**
     * Enregistre une vente. Les prix viennent de la base, pas de l'écran.
     * Le stock est retiré des lots non périmés, premier expiré premier sorti.
     */
    async create(input: NewSaleInput): Promise<{ sale_id: number; reference: string; total: number }> {
        if (input.items.length === 0) throw new Error(i18n.t('pos.emptyCart'));
        const db = await getDb();

        let saleId = 0;
        let reference = '';
        let totalAmount = 0;

        await db.withTransactionAsync(async () => {
            // 1) Prix et contenance de chaque ligne
            const lines = [];
            let subtotal = 0;
            for (const item of input.items) {
                if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
                    throw new Error(i18n.t('validation.quantityPositive'));
                }
                const article = await db.getFirstAsync<{ name: string }>(
                    `SELECT name FROM articles WHERE id = ? AND deleted_at IS NULL AND is_active = 1`,
                    [item.article_id],
                );
                if (!article) throw new Error(i18n.t('errors.articleNotFound', { id: item.article_id }));
                const unit = await unitOf(db, item.article_id, item.unit_code);
                const lineSubtotal = item.quantity * unit.price;
                subtotal += lineSubtotal;
                lines.push({ ...item, name: article.name, unit, subtotal: lineSubtotal });
            }

            if (input.discount < 0 || input.discount > subtotal) throw new Error(i18n.t('pos.invalidDiscount'));
            totalAmount = subtotal - input.discount;
            if (input.amount_paid < totalAmount) throw new Error(i18n.t('pos.insufficientPayment'));

            // 2) Référence unique
            await db.runAsync(`INSERT OR IGNORE INTO sequences (key, last_value) VALUES ('sale', 0)`);
            await db.runAsync(
                `UPDATE sequences SET last_value = last_value + 1, updated_at = datetime('now') WHERE key = 'sale'`,
            );
            const seqRow = await db.getFirstAsync<{ last_value: number }>(
                `SELECT last_value FROM sequences WHERE key = 'sale'`,
            );
            const now = new Date();
            const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
            reference = `FAC-${ymd}-${String(seqRow?.last_value ?? 1).padStart(4, '0')}`;

            // 3) Vente
            const saleRes = await db.runAsync(
                `INSERT INTO sales
                    (organization_id, user_id, cash_register_id, reference,
                     subtotal, discount, tax, total_amount, payment_method,
                     payment_status, amount_paid, change_amount,
                     customer_name, customer_phone, notes)
                 VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'PAID', ?, ?, ?, ?, ?)`,
                [
                    input.organization_id,
                    input.user_id,
                    input.cash_register_id,
                    reference,
                    subtotal,
                    input.discount,
                    totalAmount,
                    input.payment_method,
                    input.amount_paid,
                    input.amount_paid - totalAmount,
                    input.customer_name,
                    input.customer_phone,
                    input.notes,
                ],
            );
            saleId = saleRes.lastInsertRowId;

            // 4) Lignes + sortie de stock par lot
            for (const line of lines) {
                const itemRes = await db.runAsync(
                    `INSERT INTO sale_items
                        (organization_id, sale_id, article_id, unit_code, quantity,
                         base_quantity, unit_price, subtotal)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        input.organization_id,
                        saleId,
                        line.article_id,
                        line.unit_code,
                        line.quantity,
                        line.unit.base_quantity,
                        line.unit.price,
                        line.subtotal,
                    ],
                );

                const baseQuantity = line.quantity * line.unit.base_quantity;
                const stockBefore = await stockOf(db, line.article_id);
                const allocations = await consumeFefo(db, line.article_id, baseQuantity, {
                    includeExpired: false,
                    articleName: line.name,
                });
                await recordMovement(
                    db,
                    {
                        organization_id: input.organization_id,
                        article_id: line.article_id,
                        user_id: input.user_id,
                        sale_item_id: itemRes.lastInsertRowId,
                        movement_type: 'SALE',
                        unit_code: line.unit_code,
                        quantity: line.quantity,
                        base_quantity: -baseQuantity,
                        stock_before: stockBefore,
                        reason: i18n.t('enums.movementType.SALE'),
                        reference,
                    },
                    allocations,
                    -1,
                );
            }

            // 5) Seul l'argent liquide entre dans le tiroir-caisse
            if (input.cash_register_id && input.payment_method === 'CASH') {
                await db.runAsync(
                    `INSERT INTO cash_inputs
                        (organization_id, cash_register_id, sale_id, user_id, amount, source, reference)
                     VALUES (?, ?, ?, ?, ?, 'SALE', ?)`,
                    [input.organization_id, input.cash_register_id, saleId, input.user_id, totalAmount, reference],
                );
                await db.runAsync(
                    `UPDATE cash_registers
                     SET total_input = total_input + ?, updated_at = datetime('now')
                     WHERE id = ?`,
                    [totalAmount, input.cash_register_id],
                );
            }
        });

        return { sale_id: saleId, reference, total: totalAmount };
    },

    /** Annule une vente : remet le stock dans les lots d'origine et retire l'encaissement. */
    async cancel(saleId: number, userId: number): Promise<void> {
        const db = await getDb();

        await db.withTransactionAsync(async () => {
            const sale = await db.getFirstAsync<{
                reference: string;
                payment_status: string;
                cash_register_id: number | null;
                organization_id: number | null;
            }>(
                `SELECT reference, payment_status, cash_register_id, organization_id FROM sales WHERE id = ?`,
                [saleId],
            );
            if (!sale) throw new Error(i18n.t('sales.notFound'));
            if (sale.payment_status === 'CANCELLED') throw new Error(i18n.t('errors.saleAlreadyCancelled'));

            const movements = await db.getAllAsync<{
                id: number;
                article_id: number;
                unit_code: string;
                quantity: number;
                base_quantity: number;
            }>(
                `SELECT m.id, m.article_id, m.unit_code, m.quantity, m.base_quantity
                 FROM stock_movements m
                 JOIN sale_items si ON si.id = m.sale_item_id
                 WHERE si.sale_id = ? AND m.movement_type = 'SALE'`,
                [saleId],
            );

            for (const m of movements) {
                const rows = await db.getAllAsync<{ batch_id: number; quantity: number }>(
                    `SELECT batch_id, quantity FROM stock_movement_batches WHERE movement_id = ?`,
                    [m.id],
                );
                const allocations: BatchAllocation[] = rows.map((r) => ({ batch_id: r.batch_id, quantity: -r.quantity }));
                const stockBefore = await stockOf(db, m.article_id);
                await restoreBatches(db, allocations);
                await recordMovement(
                    db,
                    {
                        organization_id: sale.organization_id,
                        article_id: m.article_id,
                        user_id: userId,
                        movement_type: 'RETURN',
                        unit_code: m.unit_code,
                        quantity: m.quantity,
                        base_quantity: -m.base_quantity,
                        stock_before: stockBefore,
                        reason: i18n.t('errors.saleCancellationReason'),
                        reference: sale.reference,
                    },
                    allocations,
                    1,
                );
            }

            if (sale.cash_register_id) {
                const cashInput = await db.getFirstAsync<{ id: number; amount: number }>(
                    `SELECT id, amount FROM cash_inputs WHERE sale_id = ?`,
                    [saleId],
                );
                if (cashInput) {
                    await db.runAsync(`DELETE FROM cash_inputs WHERE id = ?`, [cashInput.id]);
                    await db.runAsync(
                        `UPDATE cash_registers
                         SET total_input = MAX(0, total_input - ?), updated_at = datetime('now')
                         WHERE id = ?`,
                        [cashInput.amount, sale.cash_register_id],
                    );
                }
            }

            await db.runAsync(
                `UPDATE sales SET payment_status = 'CANCELLED', updated_at = datetime('now') WHERE id = ?`,
                [saleId],
            );
        });
    },
};
