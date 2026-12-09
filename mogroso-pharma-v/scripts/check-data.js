// Test d'intégration : vrai schéma + vrais repositories, sur node:sqlite.
// Lancé par : npm run check:data (voir scripts/check-data.sh)
const path = require('path');
const assert = require('assert/strict');
const Module = require('module');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const BUILD = path.resolve(process.argv[2]);
const memory = new Map();

// --- Doublures des modules natifs -------------------------------------------
const stubs = {
    'expo-sqlite': {
        defaultDatabaseDirectory: '/tmp',
        async openDatabaseAsync() {
            const db = new DatabaseSync(':memory:');
            const norm = (p) => (p ?? []).map((v) => (typeof v === 'boolean' ? Number(v) : v));
            return {
                async execAsync(sql) { db.exec(sql); },
                async runAsync(sql, params) {
                    const r = db.prepare(sql).run(...norm(params));
                    return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
                },
                async getFirstAsync(sql, params) { return db.prepare(sql).get(...norm(params)) ?? null; },
                async getAllAsync(sql, params) { return db.prepare(sql).all(...norm(params)); },
                async withTransactionAsync(fn) {
                    db.exec('BEGIN');
                    try { await fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
                },
                async closeAsync() { db.close(); },
            };
        },
    },
    'expo-file-system/legacy': {},
    'expo-localization': { getLocales: () => [{ languageCode: 'fr' }] },
    '@react-native-async-storage/async-storage': {
        default: {
            getItem: async (k) => memory.get(k) ?? null,
            setItem: async (k, v) => void memory.set(k, v),
            removeItem: async (k) => void memory.delete(k),
        },
    },
    'expo-crypto': { getRandomBytes: (n) => new Uint8Array(crypto.randomBytes(n)) },
    'react-i18next': { initReactI18next: { type: '3rdParty', init() {} } },
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
    if (stubs[request]) return { __esModule: true, ...stubs[request] };
    return originalLoad.call(this, request, parent, isMain);
};
const req = (p) => require(path.join(BUILD, p));

(async () => {
    const { getDb } = req('src/data/db/client');
    const { seedDatabase } = req('src/data/db/seed');
    const { AuthRepo } = req('src/data/repositories/auth.repo');
    const { ArticlesRepo } = req('src/data/repositories/articles.repo');
    const { SalesRepo } = req('src/data/repositories/sales.repo');
    const { CashRepo } = req('src/data/repositories/cash.repo');
    const { StockMovementsRepo } = req('src/data/repositories/stockMovements.repo');
    const { ReportsRepo } = req('src/data/repositories/reports.repo');
    const { UsersRepo } = req('src/data/repositories/users.repo');
    const { allocateFefo } = req('src/data/repositories/batches');
    const cart = req('src/screens/sales/pos/cart');
    const { parseAmount } = req('src/lib/currency');
    const { isIsoDate } = req('src/lib/date');

    let step = 0;
    const ok = (label) => console.log(`  ✓ ${++step}. ${label}`);

    // Fonctions pures
    assert.deepEqual(allocateFefo([{ id: 1, quantity: 5 }, { id: 2, quantity: 10 }], 8), [
        { batch_id: 1, quantity: 5 }, { batch_id: 2, quantity: 3 },
    ]);
    assert.equal(allocateFefo([{ id: 1, quantity: 5 }], 6), null);
    assert.equal(parseAmount('1 000'), 1000);
    assert.equal(parseAmount('1,5'), 1.5);
    assert.equal(parseAmount('-3'), null);
    assert.equal(isIsoDate('2026-02-28'), true);
    assert.equal(isIsoDate('2026-02-30'), false);
    ok('fonctions pures (lots, montants, dates)');

    await getDb();
    await seedDatabase();
    const db = await getDb();

    // Authentification
    assert.equal(await AuthRepo.needsSetup(), true);
    const admin = await AuthRepo.setupAdmin({ name: 'Admin', email: 'Admin@Pharma.cd', password: 'secret-123' });
    assert.equal(await AuthRepo.needsSetup(), false);
    const logged = await AuthRepo.login('admin@pharma.cd', 'secret-123');
    assert.equal(logged.id, admin.id);
    for (let i = 0; i < 4; i++) {
        await assert.rejects(AuthRepo.login('admin@pharma.cd', 'mauvais'), /incorrect/);
    }
    await assert.rejects(AuthRepo.login('admin@pharma.cd', 'mauvais'), /Trop d’essais/);
    await assert.rejects(AuthRepo.login('admin@pharma.cd', 'secret-123'), /Trop d’essais/);
    await db.runAsync(`UPDATE users SET locked_until = NULL WHERE id = ?`, [admin.id]);
    const hash = await db.getFirstAsync(`SELECT password_hash FROM users WHERE id = ?`, [admin.id]);
    assert.match(hash.password_hash, /^pbkdf2_sha256\$20000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    const listed = await UsersRepo.list(null);
    assert.equal('password_hash' in listed[0], false);
    await assert.rejects(UsersRepo.toggleActive(admin.id), /dernier administrateur/);
    ok('authentification : configuration, connexion, blocage après 5 essais, hash, dernier admin protégé');

    // Stock initial et lots
    const { data: articles } = await ArticlesRepo.list({ per_page: 50 });
    const para = articles.find((a) => a.name.startsWith('Paracétamol'));
    const vitc = articles.find((a) => a.name.startsWith('Vitamine C'));
    assert.equal(para.current_stock, 400);
    assert.equal(para.sellable_stock, 400);
    assert.equal(vitc.current_stock, 120);
    assert.equal(vitc.sellable_stock, 100);
    assert.deepEqual(para.units.map((u) => [u.unit_code, u.base_quantity]), [['TABLET', 1], ['BLISTER', 10], ['BOX', 100]]);
    ok('lots du seed : stock total, stock vendable sans les périmés, formes de vente');

    // Vente : plaquettes + comprimés, premier expiré premier sorti
    await CashRepo.open({ organization_id: 1, user_id: admin.id, opening_balance: 10000, notes: null });
    const register = await db.getFirstAsync(`SELECT id FROM cash_registers WHERE status = 'OPEN'`);
    const sale = await SalesRepo.create({
        organization_id: 1, user_id: admin.id, cash_register_id: register.id,
        items: [
            { article_id: para.id, unit_code: 'BLISTER', quantity: 2 },
            { article_id: para.id, unit_code: 'TABLET', quantity: 3 },
        ],
        payment_method: 'CASH', amount_paid: 2000, discount: 50,
        customer_name: null, customer_phone: null, notes: null,
    });
    assert.equal(sale.total, 1000);
    const lots = await ArticlesRepo.batches(para.id);
    assert.equal(lots[0].batch_number, 'PA-2312');
    assert.equal(lots[0].quantity, 77);
    assert.equal(lots[1].quantity, 300);
    const reg1 = await db.getFirstAsync(`SELECT total_input FROM cash_registers WHERE id = ?`, [register.id]);
    assert.equal(reg1.total_input, 1000);
    const stored = await SalesRepo.find(sale.sale_id);
    assert.equal(stored.sale.change_amount, 1000);
    assert.deepEqual(stored.items.map((i) => [i.unit_code, i.quantity, i.unit_price, i.subtotal]), [
        ['BLISTER', 2, 450, 900], ['TABLET', 3, 50, 150],
    ]);
    ok('vente en plaquettes + comprimés : prix de la base, stock retiré du lot qui expire le plus tôt, caisse créditée');

    // Paiement mobile : pas d'entrée dans le tiroir-caisse
    await SalesRepo.create({
        organization_id: 1, user_id: admin.id, cash_register_id: register.id,
        items: [{ article_id: para.id, unit_code: 'TABLET', quantity: 1 }],
        payment_method: 'MOBILE', amount_paid: 50, discount: 0,
        customer_name: null, customer_phone: null, notes: null,
    });
    const reg2 = await db.getFirstAsync(`SELECT total_input FROM cash_registers WHERE id = ?`, [register.id]);
    assert.equal(reg2.total_input, 1000);
    ok('paiement Mobile Money : vente enregistrée sans gonfler le tiroir-caisse');

    // Refus : périmés exclus, paiement insuffisant, remise excessive
    const sell = (items, extra = {}) => SalesRepo.create({
        organization_id: 1, user_id: admin.id, cash_register_id: register.id, items,
        payment_method: 'CASH', amount_paid: 1e9, discount: 0,
        customer_name: null, customer_phone: null, notes: null, ...extra,
    });
    await assert.rejects(sell([{ article_id: vitc.id, unit_code: 'TABLET', quantity: 101 }]), /non périmé insuffisant/);
    await assert.rejects(sell([{ article_id: vitc.id, unit_code: 'TABLET', quantity: 1 }], { amount_paid: 10 }), /insuffisant/);
    await assert.rejects(sell([{ article_id: vitc.id, unit_code: 'TABLET', quantity: 1 }], { discount: 1000 }), /remise/i);
    await assert.rejects(sell([{ article_id: vitc.id, unit_code: 'BLISTER', quantity: 1 }]), /n’est pas vendu/);
    const vitcAfter = await ArticlesRepo.find(vitc.id);
    assert.equal(vitcAfter.current_stock, 120);
    ok('refus : stock périmé exclu, paiement insuffisant, remise excessive, forme non proposée — sans rien modifier');

    // Annulation : stock remis dans les mêmes lots, caisse débitée
    await SalesRepo.cancel(sale.sale_id, admin.id);
    const lotsBack = await ArticlesRepo.batches(para.id);
    assert.equal(lotsBack[0].quantity, 99);
    const reg3 = await db.getFirstAsync(`SELECT total_input FROM cash_registers WHERE id = ?`, [register.id]);
    assert.equal(reg3.total_input, 0);
    await assert.rejects(SalesRepo.cancel(sale.sale_id, admin.id), /déjà annulée/);
    ok('annulation : stock remis dans les lots d’origine, encaissement retiré, double annulation refusée');

    // Mouvements manuels
    await StockMovementsRepo.receive({
        organization_id: 1, article_id: vitc.id, user_id: admin.id, unit_code: 'BOX', quantity: 2,
        reason: 'Livraison', reference: 'BL-1', notes: null, expiration_date: '2030-01-31', batch_number: 'VC-NEW',
    });
    await StockMovementsRepo.remove({
        organization_id: 1, article_id: vitc.id, user_id: admin.id, unit_code: 'BOX', quantity: 1,
        reason: 'Destruction périmés', reference: null, notes: null, batch_id: null,
    });
    const vitcLots = await ArticlesRepo.batches(vitc.id);
    assert.equal(vitcLots.some((b) => b.batch_number === 'VC-2301'), false);
    const target = vitcLots.find((b) => b.batch_number === 'VC-NEW');
    assert.equal(target.quantity, 40);
    await StockMovementsRepo.adjust({
        organization_id: 1, article_id: vitc.id, user_id: admin.id, unit_code: 'TABLET', quantity: 35,
        reason: 'Inventaire', reference: null, notes: null, batch_id: target.id,
    });
    const vitcFinal = await ArticlesRepo.find(vitc.id);
    assert.equal(vitcFinal.current_stock, 100 + 35);
    const lastMove = await db.getFirstAsync(`SELECT * FROM stock_movements ORDER BY id DESC LIMIT 1`);
    assert.deepEqual([lastMove.movement_type, lastMove.base_quantity, lastMove.stock_before, lastMove.stock_after], ['ADJUSTMENT', -5, 140, 135]);
    ok('entrée = nouveau lot, sortie automatique = lot périmé d’abord, inventaire = écart signé');

    // Rapports et alertes d'expiration
    const expiring = await ReportsRepo.expiringBatches(1, { days: 60, expired: false, limit: 10 });
    assert.deepEqual(expiring.map((b) => b.batch_number), ['PA-2312']);
    const totals = await ReportsRepo.stockTotals(1, 60);
    assert.equal(totals.expiredCount, 0);
    assert.equal(totals.expiringSoonCount, 1);
    ok('alertes : lot expirant sous 60 jours détecté, lot périmé détruit n’apparaît plus');

    // Modification d'article : unité de base verrouillée tant qu'il y a du stock
    await assert.rejects(
        ArticlesRepo.update(para.id, {
            name: para.name, category_id: null, barcode: null, description: null, cost_price: null, alert_threshold: null,
            is_active: true, units: [{ unit_code: 'BLISTER', base_quantity: 1, price: 450 }],
        }),
        /unité de base/,
    );
    ok('changement d’unité de base refusé quand l’article a du stock');

    // Panier
    const fresh = await ArticlesRepo.find(vitc.id);
    let c = cart.changeQuantity([], fresh, 'BOX', 1);
    assert.equal(fresh.sellable_stock, 135);
    c = cart.changeQuantity(c, fresh, 'TABLET', 115);
    assert.equal(cart.baseUsed(c, fresh.id), 135);
    assert.equal(cart.changeQuantity(c, fresh, 'TABLET', 1), null);
    assert.deepEqual(cart.changeUnit(c, 1, 'BOX'), null);
    ok('panier : réservation en unités de base, dépassement du stock refusé');

    // Tableau de bord
    const { DashboardRepo } = req('src/data/repositories/dashboard.repo');
    const stats = await DashboardRepo.stats(1);
    assert.equal(stats.totalArticles, 5);
    assert.equal(stats.todaySalesCount, 1);
    const soon = await DashboardRepo.expiringBatches(1, 60, 5);
    assert.equal(soon.length, 1);
    ok('tableau de bord : compteurs et expirations proches');

    // Utilisateurs : mot de passe haché, historique protégé
    const sellerId = await UsersRepo.create({
        organization_id: 1, name: 'Vendeur', email: 'vendeur@pharma.cd', phone: null,
        password: 'motdepasse1', role: 'vendeur', is_active: true,
    });
    await assert.rejects(
        UsersRepo.create({ organization_id: 1, name: 'X', email: 'x@pharma.cd', phone: null, password: 'court', role: 'vendeur', is_active: true }),
        /au moins 8/,
    );
    const seller = await AuthRepo.login('vendeur@pharma.cd', 'motdepasse1');
    assert.ok(seller.permissions.includes('sales.create'));
    assert.ok(!seller.permissions.includes('users.manage'));
    await UsersRepo.remove(sellerId);
    await assert.rejects(UsersRepo.remove(admin.id), /dernier administrateur|historique|ventes/);
    ok('utilisateurs : création hachée, mot de passe trop court refusé, permissions du rôle, suppression protégée');

    console.log(`\n${step} vérifications réussies.`);
})().catch((e) => {
    console.error('\nÉCHEC :', e);
    process.exit(1);
});
