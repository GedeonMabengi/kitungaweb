// src/data/db/migrations.ts

/**
 * Chaque entrée = une version.
 * L'index + 1 = numéro de version.
 * On n'édite JAMAIS une migration déjà livrée : on en ajoute une nouvelle.
 *
 * Toutes les quantités de stock sont stockées dans l'unité de base de l'article
 * (sa plus petite forme de vente, ex. le comprimé).
 */
export const MIGRATIONS: string[] = [
    // ---------------------------------------------------------------
    // v1 — Schéma pharmacie
    // ---------------------------------------------------------------
    `
    -- =========================
    -- ORGANIZATIONS (la pharmacie)
    -- =========================
    CREATE TABLE organizations (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        name            TEXT    NOT NULL,
        owner_user_id   INTEGER,
        phone           TEXT,
        address         TEXT,
        currency        TEXT    NOT NULL DEFAULT 'CDF',
        created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    -- =========================
    -- SETTINGS (clé / valeur par pharmacie)
    -- =========================
    CREATE TABLE settings (
        organization_id INTEGER NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        key             TEXT    NOT NULL,
        value           TEXT    NOT NULL,
        updated_at      TEXT    NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (organization_id, key)
    );

    -- =========================
    -- USERS
    -- =========================
    CREATE TABLE users (
        id                      INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id         INTEGER REFERENCES organizations(id) ON DELETE SET NULL,
        name                    TEXT    NOT NULL,
        email                   TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        phone                   TEXT,
        password_hash           TEXT,
        pin_hash                TEXT,
        is_active               INTEGER NOT NULL DEFAULT 1,
        failed_login_attempts   INTEGER NOT NULL DEFAULT 0,
        locked_until            TEXT,
        last_login_at           TEXT,
        roles                   TEXT,   -- JSON array : ["admin"]
        permissions             TEXT,   -- JSON array : ["articles.view", ...]
        created_at              TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at              TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_users_org ON users(organization_id);

    -- =========================
    -- CATEGORIES
    -- =========================
    CREATE TABLE categories (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        name            TEXT    NOT NULL,
        slug            TEXT    NOT NULL,
        description     TEXT,
        is_active       INTEGER NOT NULL DEFAULT 1,
        created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at      TEXT    NOT NULL DEFAULT (datetime('now')),
        deleted_at      TEXT,
        UNIQUE (organization_id, slug)
    );
    CREATE INDEX idx_categories_org_active ON categories(organization_id, is_active);

    -- =========================
    -- ARTICLES (produits pharmaceutiques)
    -- =========================
    CREATE TABLE articles (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        category_id         INTEGER REFERENCES categories(id) ON DELETE SET NULL,
        name                TEXT    NOT NULL,
        barcode             TEXT,
        description         TEXT,
        cost_price          REAL,               -- prix d'achat par unité de base
        alert_threshold     INTEGER,            -- en unités de base
        is_active           INTEGER NOT NULL DEFAULT 1,
        created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        deleted_at          TEXT
    );
    CREATE INDEX idx_articles_org      ON articles(organization_id);
    CREATE INDEX idx_articles_category ON articles(category_id);
    CREATE INDEX idx_articles_name     ON articles(name);
    CREATE INDEX idx_articles_barcode  ON articles(barcode);

    -- =========================
    -- ARTICLE UNITS (types de stock vendables)
    -- =========================
    CREATE TABLE article_units (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        article_id      INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
        unit_code       TEXT    NOT NULL,
        base_quantity   INTEGER NOT NULL CHECK (base_quantity >= 1),
        price           REAL    NOT NULL CHECK (price >= 0),
        created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at      TEXT    NOT NULL DEFAULT (datetime('now')),
        UNIQUE (article_id, unit_code)
    );

    -- =========================
    -- ARTICLE BATCHES (lots avec date d'expiration)
    -- =========================
    CREATE TABLE article_batches (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        article_id          INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
        batch_number        TEXT,
        expiration_date     TEXT    NOT NULL,   -- YYYY-MM-DD
        initial_quantity    INTEGER NOT NULL CHECK (initial_quantity >= 0),
        quantity            INTEGER NOT NULL CHECK (quantity >= 0),
        received_at         TEXT    NOT NULL DEFAULT (datetime('now')),
        created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_batches_article_expiry ON article_batches(article_id, expiration_date);
    CREATE INDEX idx_batches_expiry         ON article_batches(expiration_date);

    -- Stock agrégé par article (total, vendable = non périmé, prochaine expiration)
    CREATE VIEW article_stock AS
    SELECT
        a.id AS article_id,
        COALESCE(SUM(b.quantity), 0) AS current_stock,
        COALESCE(SUM(CASE WHEN date(b.expiration_date) >= date('now') THEN b.quantity ELSE 0 END), 0) AS sellable_stock,
        MIN(CASE WHEN b.quantity > 0 THEN b.expiration_date END) AS next_expiration_date
    FROM articles a
    LEFT JOIN article_batches b ON b.article_id = a.id
    GROUP BY a.id;

    -- =========================
    -- CASH REGISTERS
    -- =========================
    CREATE TABLE cash_registers (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        date                TEXT    NOT NULL, -- YYYY-MM-DD
        opening_balance     REAL    NOT NULL DEFAULT 0,
        total_input         REAL    NOT NULL DEFAULT 0,
        total_output        REAL    NOT NULL DEFAULT 0,
        expected_balance    REAL    NOT NULL DEFAULT 0,
        actual_balance      REAL,
        difference          REAL,
        status              TEXT    NOT NULL DEFAULT 'OPEN'
                                    CHECK (status IN ('OPEN','CLOSED')),
        opened_at           TEXT    NOT NULL DEFAULT (datetime('now')),
        closed_at           TEXT,
        opening_notes       TEXT,
        closing_notes       TEXT,
        created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        UNIQUE (user_id, date)
    );
    CREATE INDEX idx_cash_reg_status ON cash_registers(status, date);

    -- =========================
    -- SALES
    -- =========================
    CREATE TABLE sales (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        cash_register_id    INTEGER REFERENCES cash_registers(id) ON DELETE SET NULL,
        reference           TEXT    NOT NULL UNIQUE,
        subtotal            REAL    NOT NULL DEFAULT 0,
        discount            REAL    NOT NULL DEFAULT 0,
        tax                 REAL    NOT NULL DEFAULT 0,
        total_amount        REAL    NOT NULL DEFAULT 0,
        payment_method      TEXT    NOT NULL DEFAULT 'CASH'
                                    CHECK (payment_method IN ('CASH','CARD','MOBILE','CREDIT','OTHER')),
        payment_status      TEXT    NOT NULL DEFAULT 'PAID'
                                    CHECK (payment_status IN ('PENDING','PARTIAL','PAID','CANCELLED')),
        amount_paid         REAL    NOT NULL DEFAULT 0,
        change_amount       REAL    NOT NULL DEFAULT 0,
        customer_name       TEXT,
        customer_phone      TEXT,
        notes               TEXT,
        created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        deleted_at          TEXT
    );
    CREATE INDEX idx_sales_user_date ON sales(user_id, created_at);
    CREATE INDEX idx_sales_status    ON sales(payment_status);
    CREATE INDEX idx_sales_org_date  ON sales(organization_id, created_at);

    -- =========================
    -- SALE ITEMS (une ligne = un article vendu dans une forme donnée)
    -- =========================
    CREATE TABLE sale_items (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        sale_id         INTEGER NOT NULL REFERENCES sales(id)    ON DELETE CASCADE,
        article_id      INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
        unit_code       TEXT    NOT NULL,
        quantity        INTEGER NOT NULL CHECK (quantity > 0),
        base_quantity   INTEGER NOT NULL CHECK (base_quantity >= 1), -- contenance de la forme au moment de la vente
        unit_price      REAL    NOT NULL,
        subtotal        REAL    NOT NULL,
        created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_sale_items_sale    ON sale_items(sale_id);
    CREATE INDEX idx_sale_items_article ON sale_items(article_id);

    -- =========================
    -- STOCK MOVEMENTS
    -- =========================
    CREATE TABLE stock_movements (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        article_id      INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
        user_id         INTEGER NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
        sale_item_id    INTEGER REFERENCES sale_items(id) ON DELETE SET NULL,
        movement_type   TEXT    NOT NULL
                                CHECK (movement_type IN ('IN','OUT','ADJUSTMENT','SALE','RETURN')),
        unit_code       TEXT    NOT NULL,       -- forme saisie par l'utilisateur
        quantity        INTEGER NOT NULL,       -- quantité dans cette forme
        base_quantity   INTEGER NOT NULL,       -- variation en unités de base (signée)
        stock_before    INTEGER NOT NULL,       -- en unités de base
        stock_after     INTEGER NOT NULL,       -- en unités de base
        reason          TEXT,
        reference       TEXT,
        notes           TEXT,
        created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_stock_mvt_article   ON stock_movements(article_id, created_at);
    CREATE INDEX idx_stock_mvt_type      ON stock_movements(movement_type);
    CREATE INDEX idx_stock_mvt_sale_item ON stock_movements(sale_item_id);

    -- Répartition d'un mouvement entre les lots (quantité signée, en unités de base)
    CREATE TABLE stock_movement_batches (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        movement_id     INTEGER NOT NULL REFERENCES stock_movements(id) ON DELETE CASCADE,
        batch_id        INTEGER NOT NULL REFERENCES article_batches(id) ON DELETE CASCADE,
        quantity        INTEGER NOT NULL
    );
    CREATE INDEX idx_mvt_batches_movement ON stock_movement_batches(movement_id);

    -- =========================
    -- CASH INPUTS
    -- =========================
    CREATE TABLE cash_inputs (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        cash_register_id    INTEGER NOT NULL REFERENCES cash_registers(id) ON DELETE CASCADE,
        sale_id             INTEGER REFERENCES sales(id) ON DELETE SET NULL,
        user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount              REAL    NOT NULL,
        source              TEXT    NOT NULL DEFAULT 'SALE'
                                    CHECK (source IN ('SALE','DEPOSIT','REFUND','OTHER')),
        reference           TEXT,
        notes               TEXT,
        created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_cash_inputs_reg ON cash_inputs(cash_register_id, created_at);

    -- =========================
    -- CASH OUTPUTS
    -- =========================
    CREATE TABLE cash_outputs (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        organization_id     INTEGER REFERENCES organizations(id) ON DELETE CASCADE,
        cash_register_id    INTEGER NOT NULL REFERENCES cash_registers(id) ON DELETE CASCADE,
        user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount              REAL    NOT NULL,
        reason              TEXT    NOT NULL,
        beneficiary         TEXT,
        reference           TEXT,
        notes               TEXT,
        created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at          TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX idx_cash_outputs_reg ON cash_outputs(cash_register_id, created_at);

    -- =========================
    -- COMPTEUR DE RÉFÉRENCE (factures)
    -- =========================
    CREATE TABLE sequences (
        key         TEXT    PRIMARY KEY,
        last_value  INTEGER NOT NULL DEFAULT 0,
        updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );
    `,
];
