// src/data/repositories/users.repo.ts
import { getDb } from '../db/client';
import i18n from '../../i18n';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../../lib/password';
import type { UserFilters, UserRow, UserStats, UserWithRoles } from '../types/user';
import { toUserWithRoles } from '../types/user';

/** Colonnes publiques : jamais les hash de mot de passe. */
const USER_COLUMNS = `id, organization_id, name, email, phone, is_active, last_login_at,
                      roles, permissions, created_at, updated_at`;

function assertPassword(password: string): void {
    if (password.length < MIN_PASSWORD_LENGTH) {
        throw new Error(i18n.t('validation.passwordTooShort', { n: MIN_PASSWORD_LENGTH }));
    }
}

/** Empêche de retirer le dernier administrateur actif (sinon plus personne ne peut gérer l'app). */
async function assertNotLastAdmin(userId: number): Promise<void> {
    const db = await getDb();
    const target = await db.getFirstAsync<{ roles: string | null; is_active: number }>(
        `SELECT roles, is_active FROM users WHERE id = ?`,
        [userId],
    );
    if (!target || target.is_active !== 1 || !target.roles?.includes('"admin"')) return;
    const others = await db.getFirstAsync<{ c: number }>(
        `SELECT COUNT(*) AS c FROM users WHERE id <> ? AND is_active = 1 AND roles LIKE '%"admin"%'`,
        [userId],
    );
    if ((others?.c ?? 0) === 0) throw new Error(i18n.t('errors.lastAdmin'));
}

export const UsersRepo = {
    async list(orgId: number | null, filters: UserFilters = {}): Promise<UserWithRoles[]> {
        const db = await getDb();

        const where: string[] = ['1 = 1'];
        const params: (string | number)[] = [];

        if (orgId) {
            where.push('organization_id = ?');
            params.push(orgId);
        }
        if (filters.search) {
            where.push('(name LIKE ? OR email LIKE ?)');
            const q = `%${filters.search}%`;
            params.push(q, q);
        }
        if (filters.active === '1') where.push('is_active = 1');
        if (filters.active === '0') where.push('is_active = 0');
        if (filters.role) {
            where.push('roles LIKE ?');
            params.push(`%"${filters.role}"%`);
        }

        const rows = await db.getAllAsync<UserRow>(
            `SELECT ${USER_COLUMNS} FROM users WHERE ${where.join(' AND ')} ORDER BY name ASC`,
            params,
        );
        return rows.map(toUserWithRoles);
    },

    async find(id: number): Promise<UserWithRoles | null> {
        const db = await getDb();
        const row = await db.getFirstAsync<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [id]);
        return row ? toUserWithRoles(row) : null;
    },

    async stats(userId: number): Promise<UserStats> {
        const db = await getDb();
        const sales = await db.getFirstAsync<{ count: number; amount: number }>(
            `SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS amount
             FROM sales
             WHERE user_id = ? AND deleted_at IS NULL AND payment_status <> 'CANCELLED'`,
            [userId],
        );
        const movements = await db.getFirstAsync<{ count: number }>(
            `SELECT COUNT(*) AS count FROM stock_movements WHERE user_id = ?`,
            [userId],
        );
        return {
            total_sales: sales?.count ?? 0,
            total_sales_amount: sales?.amount ?? 0,
            stock_movements: movements?.count ?? 0,
        };
    },

    async create(input: {
        organization_id: number | null;
        name: string;
        email: string;
        phone: string | null;
        password: string;
        role: string;
        is_active: boolean;
    }): Promise<number> {
        assertPassword(input.password);
        const db = await getDb();
        const email = input.email.trim().toLowerCase();

        const existing = await db.getFirstAsync<{ id: number }>(`SELECT id FROM users WHERE email = ?`, [email]);
        if (existing) throw new Error(i18n.t('errors.emailTaken'));

        const r = await db.runAsync(
            `INSERT INTO users (organization_id, name, email, phone, password_hash, is_active, roles, permissions)
             VALUES (?, ?, ?, ?, ?, ?, ?, '[]')`,
            [
                input.organization_id,
                input.name.trim(),
                email,
                input.phone,
                await hashPassword(input.password),
                input.is_active ? 1 : 0,
                JSON.stringify([input.role]),
            ],
        );
        return r.lastInsertRowId;
    },

    async update(
        id: number,
        input: {
            name: string;
            email: string;
            phone: string | null;
            password?: string | null;
            role: string;
            is_active: boolean;
        },
    ): Promise<void> {
        const db = await getDb();
        const email = input.email.trim().toLowerCase();

        const existing = await db.getFirstAsync<{ id: number }>(
            `SELECT id FROM users WHERE email = ? AND id <> ?`,
            [email, id],
        );
        if (existing) throw new Error(i18n.t('errors.emailTakenOther'));

        if (input.role !== 'admin' || !input.is_active) await assertNotLastAdmin(id);

        await db.runAsync(
            `UPDATE users
             SET name = ?, email = ?, phone = ?, is_active = ?, roles = ?, updated_at = datetime('now')
             WHERE id = ?`,
            [input.name.trim(), email, input.phone, input.is_active ? 1 : 0, JSON.stringify([input.role]), id],
        );

        if (input.password) {
            assertPassword(input.password);
            await db.runAsync(
                `UPDATE users SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?`,
                [await hashPassword(input.password), id],
            );
        }
    },

    async toggleActive(id: number): Promise<boolean> {
        const db = await getDb();
        const row = await db.getFirstAsync<{ is_active: number }>(`SELECT is_active FROM users WHERE id = ?`, [id]);
        if (!row) throw new Error(i18n.t('users.notFound'));
        if (row.is_active === 1) await assertNotLastAdmin(id);
        const next = row.is_active === 1 ? 0 : 1;
        await db.runAsync(`UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?`, [next, id]);
        return next === 1;
    },

    /** Supprime un compte sans historique. Sinon la cascade effacerait ses ventes : il faut le désactiver. */
    async remove(id: number): Promise<void> {
        await assertNotLastAdmin(id);
        const db = await getDb();
        const history = await db.getFirstAsync<{ c: number }>(
            `SELECT (SELECT COUNT(*) FROM sales WHERE user_id = ?)
                  + (SELECT COUNT(*) FROM stock_movements WHERE user_id = ?)
                  + (SELECT COUNT(*) FROM cash_registers WHERE user_id = ?) AS c`,
            [id, id, id],
        );
        if ((history?.c ?? 0) > 0) throw new Error(i18n.t('errors.userHasHistory'));
        await db.runAsync(`DELETE FROM users WHERE id = ?`, [id]);
    },
};
