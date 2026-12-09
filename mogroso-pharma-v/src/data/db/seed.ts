// src/data/db/seed.ts
// Données de démo d'une pharmacie, insérées si la base est vide.
import { getDb } from './client';
import { useOrganizationStore } from '../../store/organization.store';
import { ArticlesRepo, type ArticleUnitInput } from '../repositories/articles.repo';
import { DEFAULT_EXPIRY_ALERT_DAYS, SettingsRepo } from '../repositories/settings.repo';

/** Date au format YYYY-MM-DD, décalée de `days` jours depuis aujourd'hui. */
function inDays(days: number): string {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function seedDatabase(): Promise<void> {
    const db = await getDb();

    const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM organizations');
    if ((row?.count ?? 0) > 0) {
        await syncOrganizationToStore();
        return;
    }

    const orgId = (
        await db.runAsync(`INSERT INTO organizations (name, currency) VALUES (?, ?)`, ['Pharmacie Mogroso', 'CDF'])
    ).lastInsertRowId;

    const userId = (
        await db.runAsync(
            `INSERT INTO users (organization_id, name, email, roles, permissions, is_active)
             VALUES (?, ?, ?, ?, ?, 1)`,
            [orgId, 'Administrateur', 'admin@mogroso.local', JSON.stringify(['admin']), JSON.stringify([])],
        )
    ).lastInsertRowId;
    await db.runAsync('UPDATE organizations SET owner_user_id = ? WHERE id = ?', [userId, orgId]);

    await SettingsRepo.setExpiryAlertDays(orgId, DEFAULT_EXPIRY_ALERT_DAYS);

    const categories = ['Antalgiques', 'Antibiotiques', 'Vitamines', 'Sirops', 'Hygiène'];
    const catIds: number[] = [];
    for (const name of categories) {
        const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        catIds.push(
            (await db.runAsync(`INSERT INTO categories (organization_id, name, slug) VALUES (?, ?, ?)`, [orgId, name, slug]))
                .lastInsertRowId,
        );
    }

    const products: Array<{
        name: string;
        cat: number;
        cost: number;
        threshold: number;
        units: ArticleUnitInput[];
        lots: Array<{ unit: ArticleUnitInput['unit_code']; qty: number; expiresIn: number; batch: string }>;
    }> = [
        {
            name: 'Paracétamol 500 mg',
            cat: 0,
            cost: 30,
            threshold: 100,
            units: [
                { unit_code: 'TABLET', base_quantity: 1, price: 50 },
                { unit_code: 'BLISTER', base_quantity: 10, price: 450 },
                { unit_code: 'BOX', base_quantity: 100, price: 4000 },
            ],
            lots: [
                { unit: 'BOX', qty: 3, expiresIn: 400, batch: 'PA-2401' },
                { unit: 'BOX', qty: 1, expiresIn: 45, batch: 'PA-2312' },
            ],
        },
        {
            name: 'Amoxicilline 500 mg',
            cat: 1,
            cost: 120,
            threshold: 50,
            units: [
                { unit_code: 'CAPSULE', base_quantity: 1, price: 200 },
                { unit_code: 'HALF_BLISTER', base_quantity: 6, price: 1100 },
                { unit_code: 'BLISTER', base_quantity: 12, price: 2100 },
            ],
            lots: [{ unit: 'BLISTER', qty: 10, expiresIn: 300, batch: 'AM-2402' }],
        },
        {
            name: 'Vitamine C 500 mg',
            cat: 2,
            cost: 40,
            threshold: 40,
            units: [
                { unit_code: 'TABLET', base_quantity: 1, price: 70 },
                { unit_code: 'BOX', base_quantity: 20, price: 1300 },
            ],
            lots: [
                { unit: 'BOX', qty: 5, expiresIn: 500, batch: 'VC-2403' },
                { unit: 'BOX', qty: 1, expiresIn: -10, batch: 'VC-2301' },
            ],
        },
        {
            name: 'Sirop contre la toux 125 ml',
            cat: 3,
            cost: 2500,
            threshold: 5,
            units: [
                { unit_code: 'BOTTLE', base_quantity: 1, price: 4000 },
                { unit_code: 'PACK', base_quantity: 12, price: 45000 },
            ],
            lots: [{ unit: 'BOTTLE', qty: 4, expiresIn: 200, batch: 'ST-2404' }],
        },
        {
            name: 'Gel hydroalcoolique 100 ml',
            cat: 4,
            cost: 1500,
            threshold: 10,
            units: [{ unit_code: 'TUBE', base_quantity: 1, price: 2500 }],
            lots: [{ unit: 'TUBE', qty: 30, expiresIn: 700, batch: 'GH-2405' }],
        },
    ];

    for (const p of products) {
        const [first, ...others] = p.lots;
        const articleId = await ArticlesRepo.create({
            organization_id: orgId,
            user_id: userId,
            name: p.name,
            category_id: catIds[p.cat],
            barcode: null,
            description: null,
            cost_price: p.cost,
            alert_threshold: p.threshold,
            is_active: true,
            units: p.units,
            initial_stock: {
                unit_code: first.unit,
                quantity: first.qty,
                expiration_date: inDays(first.expiresIn),
                batch_number: first.batch,
            },
        });
        for (const lot of others) {
            const unit = p.units.find((u) => u.unit_code === lot.unit)!;
            const qty = lot.qty * unit.base_quantity;
            await db.runAsync(
                `INSERT INTO article_batches
                    (organization_id, article_id, batch_number, expiration_date, initial_quantity, quantity)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [orgId, articleId, lot.batch, inDays(lot.expiresIn), qty, qty],
            );
        }
    }

    await db.runAsync(`INSERT OR IGNORE INTO sequences (key, last_value) VALUES ('sale', 0)`);
    await syncOrganizationToStore();
}

/** Charge la pharmacie courante depuis SQLite dans le store. */
async function syncOrganizationToStore(): Promise<void> {
    const db = await getDb();
    const org = await db.getFirstAsync<{ id: number; name: string; currency: string }>(
        'SELECT id, name, currency FROM organizations LIMIT 1',
    );
    if (org) {
        useOrganizationStore.getState().setOrganization(org);
    }
}
