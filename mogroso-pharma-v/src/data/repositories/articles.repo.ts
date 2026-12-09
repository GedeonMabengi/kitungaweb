// src/data/repositories/articles.repo.ts
import type { SQLiteDatabase } from 'expo-sqlite';
import { getDb } from '../db/client';
import i18n from '../../i18n';
import { recordMovement } from './batches';
import type {
    ArticleBatch,
    ArticleFilters,
    ArticleRow,
    ArticleUnit,
    StockUnitCode,
} from '../types/article';

export type ArticleUnitInput = {
    unit_code: StockUnitCode;
    base_quantity: number;
    price: number;
};

export type ArticleInput = {
    name: string;
    category_id: number | null;
    barcode: string | null;
    description: string | null;
    cost_price: number | null;
    alert_threshold: number | null;
    is_active: boolean;
    units: ArticleUnitInput[];
};

export type InitialStockInput = {
    unit_code: StockUnitCode;
    quantity: number;
    expiration_date: string;
    batch_number: string | null;
};

const SELECT_ARTICLE = `
    SELECT a.*, c.name AS category_name,
           s.current_stock, s.sellable_stock, s.next_expiration_date
    FROM articles a
    LEFT JOIN categories c   ON c.id = a.category_id
    LEFT JOIN article_stock s ON s.article_id = a.id`;

/** Vérifie la cohérence des formes de vente : au moins une, codes uniques, une seule unité de base. */
function assertValidUnits(units: ArticleUnitInput[]): void {
    if (units.length === 0) throw new Error(i18n.t('validation.unitsRequired'));
    const codes = new Set(units.map((u) => u.unit_code));
    if (codes.size !== units.length) throw new Error(i18n.t('validation.unitsDuplicated'));
    if (units.filter((u) => u.base_quantity === 1).length !== 1) {
        throw new Error(i18n.t('validation.unitsSingleBase'));
    }
    for (const u of units) {
        if (!Number.isInteger(u.base_quantity) || u.base_quantity < 1 || !(u.price >= 0)) {
            throw new Error(i18n.t('validation.unitsInvalid'));
        }
    }
}

async function attachUnits(db: SQLiteDatabase, rows: Omit<ArticleRow, 'units'>[]): Promise<ArticleRow[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const units = await db.getAllAsync<ArticleUnit>(
        `SELECT * FROM article_units
         WHERE article_id IN (${ids.map(() => '?').join(',')})
         ORDER BY base_quantity ASC`,
        ids,
    );
    return rows.map((r) => ({ ...r, units: units.filter((u) => u.article_id === r.id) }));
}

async function saveUnits(db: SQLiteDatabase, articleId: number, units: ArticleUnitInput[]): Promise<void> {
    const codes = units.map((u) => u.unit_code);
    await db.runAsync(
        `DELETE FROM article_units
         WHERE article_id = ? AND unit_code NOT IN (${codes.map(() => '?').join(',')})`,
        [articleId, ...codes],
    );
    for (const u of units) {
        await db.runAsync(
            `INSERT INTO article_units (article_id, unit_code, base_quantity, price)
             VALUES (?, ?, ?, ?)
             ON CONFLICT (article_id, unit_code)
             DO UPDATE SET base_quantity = excluded.base_quantity,
                           price = excluded.price,
                           updated_at = datetime('now')`,
            [articleId, u.unit_code, u.base_quantity, u.price],
        );
    }
}

export const ArticlesRepo = {
    async list(filters: ArticleFilters = {}): Promise<{ data: ArticleRow[]; total: number }> {
        const db = await getDb();

        const where: string[] = ['a.deleted_at IS NULL'];
        const params: (string | number)[] = [];

        if (filters.search) {
            where.push('(a.name LIKE ? OR a.barcode LIKE ?)');
            const s = `%${filters.search}%`;
            params.push(s, s);
        }
        if (filters.category_id) {
            where.push('a.category_id = ?');
            params.push(filters.category_id);
        }
        if (filters.stock_status === 'out') {
            where.push('s.sellable_stock <= 0');
        } else if (filters.stock_status === 'low') {
            where.push('s.sellable_stock > 0 AND a.alert_threshold IS NOT NULL AND s.sellable_stock <= a.alert_threshold');
        } else if (filters.stock_status === 'ok') {
            where.push('s.sellable_stock > 0 AND (a.alert_threshold IS NULL OR s.sellable_stock > a.alert_threshold)');
        }

        const whereSql = `WHERE ${where.join(' AND ')}`;

        const totalRow = await db.getFirstAsync<{ total: number }>(
            `SELECT COUNT(*) AS total
             FROM articles a
             LEFT JOIN article_stock s ON s.article_id = a.id
             ${whereSql}`,
            params,
        );

        const page = filters.page ?? 1;
        const perPage = filters.per_page ?? 20;

        const rows = await db.getAllAsync<Omit<ArticleRow, 'units'>>(
            `${SELECT_ARTICLE}
             ${whereSql}
             ORDER BY a.name ASC
             LIMIT ? OFFSET ?`,
            [...params, perPage, (page - 1) * perPage],
        );

        return { data: await attachUnits(db, rows), total: totalRow?.total ?? 0 };
    },

    async find(id: number): Promise<ArticleRow | null> {
        const db = await getDb();
        const row = await db.getFirstAsync<Omit<ArticleRow, 'units'>>(
            `${SELECT_ARTICLE} WHERE a.id = ? AND a.deleted_at IS NULL`,
            [id],
        );
        if (!row) return null;
        const [article] = await attachUnits(db, [row]);
        return article;
    },

    /** Lots encore en stock, du plus proche de l'expiration au plus lointain. */
    async batches(articleId: number): Promise<ArticleBatch[]> {
        const db = await getDb();
        return db.getAllAsync<ArticleBatch>(
            `SELECT id, article_id, batch_number, expiration_date, initial_quantity, quantity, received_at
             FROM article_batches
             WHERE article_id = ? AND quantity > 0
             ORDER BY expiration_date ASC, id ASC`,
            [articleId],
        );
    },

    /** Quantité vendue (unités de base) et chiffre d'affaires d'un article. */
    async stats(articleId: number): Promise<{ total_sold: number; total_revenue: number }> {
        const db = await getDb();
        const row = await db.getFirstAsync<{ total_sold: number; total_revenue: number }>(
            `SELECT COALESCE(SUM(si.quantity * si.base_quantity), 0) AS total_sold,
                    COALESCE(SUM(si.subtotal), 0) AS total_revenue
             FROM sale_items si
             JOIN sales s ON s.id = si.sale_id
             WHERE si.article_id = ?
               AND s.deleted_at IS NULL
               AND s.payment_status <> 'CANCELLED'`,
            [articleId],
        );
        return row ?? { total_sold: 0, total_revenue: 0 };
    },

    async recentMovements(
        articleId: number,
        limit = 10,
    ): Promise<
        Array<{
            id: number;
            movement_type: string;
            unit_code: StockUnitCode;
            quantity: number;
            stock_before: number;
            stock_after: number;
            reason: string | null;
            created_at: string;
            user_name: string | null;
        }>
    > {
        const db = await getDb();
        return db.getAllAsync(
            `SELECT m.id, m.movement_type, m.unit_code, m.quantity,
                    m.stock_before, m.stock_after, m.reason, m.created_at,
                    u.name AS user_name
             FROM stock_movements m
             LEFT JOIN users u ON u.id = m.user_id
             WHERE m.article_id = ?
             ORDER BY m.created_at DESC, m.id DESC
             LIMIT ?`,
            [articleId, limit],
        );
    },

    async create(
        input: ArticleInput & {
            organization_id: number | null;
            user_id: number;
            initial_stock: InitialStockInput | null;
        },
    ): Promise<number> {
        assertValidUnits(input.units);
        const db = await getDb();
        let articleId = 0;

        await db.withTransactionAsync(async () => {
            const result = await db.runAsync(
                `INSERT INTO articles
                    (organization_id, category_id, name, barcode, description,
                     cost_price, alert_threshold, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    input.organization_id,
                    input.category_id,
                    input.name,
                    input.barcode,
                    input.description,
                    input.cost_price,
                    input.alert_threshold,
                    input.is_active ? 1 : 0,
                ],
            );
            articleId = result.lastInsertRowId;

            await saveUnits(db, articleId, input.units);

            const initial = input.initial_stock;
            if (initial && initial.quantity > 0) {
                const unit = input.units.find((u) => u.unit_code === initial.unit_code);
                if (!unit) throw new Error(i18n.t('validation.unitsInvalid'));
                const baseQuantity = initial.quantity * unit.base_quantity;

                const batch = await db.runAsync(
                    `INSERT INTO article_batches
                        (organization_id, article_id, batch_number, expiration_date, initial_quantity, quantity)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [input.organization_id, articleId, initial.batch_number, initial.expiration_date, baseQuantity, baseQuantity],
                );

                await recordMovement(
                    db,
                    {
                        organization_id: input.organization_id,
                        article_id: articleId,
                        user_id: input.user_id,
                        movement_type: 'IN',
                        unit_code: initial.unit_code,
                        quantity: initial.quantity,
                        base_quantity: baseQuantity,
                        stock_before: 0,
                        reason: i18n.t('stock.initialStockReason'),
                    },
                    [{ batch_id: batch.lastInsertRowId, quantity: baseQuantity }],
                    1,
                );
            }
        });

        return articleId;
    },

    async update(id: number, input: ArticleInput): Promise<void> {
        assertValidUnits(input.units);
        const db = await getDb();

        await db.withTransactionAsync(async () => {
            const currentBase = await db.getFirstAsync<{ unit_code: string }>(
                `SELECT unit_code FROM article_units WHERE article_id = ? AND base_quantity = 1`,
                [id],
            );
            const nextBase = input.units.find((u) => u.base_quantity === 1);
            const hasStock = await db.getFirstAsync<{ c: number }>(
                `SELECT COUNT(*) AS c FROM article_batches WHERE article_id = ? AND quantity > 0`,
                [id],
            );
            // Changer d'unité de base fausserait le stock existant, compté dans l'ancienne.
            if (currentBase && nextBase && currentBase.unit_code !== nextBase.unit_code && (hasStock?.c ?? 0) > 0) {
                throw new Error(i18n.t('validation.baseUnitLocked'));
            }

            await db.runAsync(
                `UPDATE articles
                 SET category_id = ?, name = ?, barcode = ?, description = ?,
                     cost_price = ?, alert_threshold = ?, is_active = ?,
                     updated_at = datetime('now')
                 WHERE id = ?`,
                [
                    input.category_id,
                    input.name,
                    input.barcode,
                    input.description,
                    input.cost_price,
                    input.alert_threshold,
                    input.is_active ? 1 : 0,
                    id,
                ],
            );
            await saveUnits(db, id, input.units);
        });
    },

    async softDelete(id: number): Promise<void> {
        const db = await getDb();
        await db.runAsync(
            `UPDATE articles
             SET deleted_at = datetime('now'), updated_at = datetime('now')
             WHERE id = ?`,
            [id],
        );
    },
};
