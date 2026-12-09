// src/data/repositories/auth.repo.ts
import { getDb } from '../db/client';
import i18n from '../../i18n';
import { hashPassword, MIN_PASSWORD_LENGTH, verifyPassword } from '../../lib/password';
import { permissionsForRoles } from '../../lib/authorization';
import type { AuthUser } from '../../store/session.store';
import { parseRoles } from '../types/user';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 5;

type UserAuthRow = {
    id: number;
    name: string;
    email: string;
    password_hash: string | null;
    is_active: number;
    failed_login_attempts: number;
    locked_until: string | null;
    roles: string | null;
};

function toAuthUser(row: UserAuthRow): AuthUser {
    const roles = parseRoles(row.roles);
    return {
        id: row.id,
        name: row.name,
        email: row.email,
        roles: roles.map((name) => ({ name })),
        permissions: permissionsForRoles(roles),
    };
}

export const AuthRepo = {
    /** Vrai tant qu'aucun compte n'a de mot de passe : il faut créer le compte administrateur. */
    async needsSetup(): Promise<boolean> {
        const db = await getDb();
        const row = await db.getFirstAsync<{ c: number }>(
            `SELECT COUNT(*) AS c FROM users WHERE password_hash IS NOT NULL`,
        );
        return (row?.c ?? 0) === 0;
    },

    /** Premier lancement : donne un nom, un email et un mot de passe au compte administrateur. */
    async setupAdmin(input: { name: string; email: string; password: string }): Promise<AuthUser> {
        if (!(await AuthRepo.needsSetup())) throw new Error(i18n.t('auth.alreadySetUp'));
        if (input.password.length < MIN_PASSWORD_LENGTH) {
            throw new Error(i18n.t('validation.passwordTooShort', { n: MIN_PASSWORD_LENGTH }));
        }
        const db = await getDb();
        const admin = await db.getFirstAsync<{ id: number }>(
            `SELECT id FROM users WHERE roles LIKE '%"admin"%' ORDER BY id ASC LIMIT 1`,
        );
        if (!admin) throw new Error(i18n.t('users.notFound'));

        await db.runAsync(
            `UPDATE users
             SET name = ?, email = ?, password_hash = ?, is_active = 1,
                 last_login_at = datetime('now'), updated_at = datetime('now')
             WHERE id = ?`,
            [input.name.trim(), input.email.trim().toLowerCase(), await hashPassword(input.password), admin.id],
        );
        const row = await db.getFirstAsync<UserAuthRow>(`SELECT * FROM users WHERE id = ?`, [admin.id]);
        return toAuthUser(row!);
    },

    async login(email: string, password: string): Promise<AuthUser> {
        const db = await getDb();
        const row = await db.getFirstAsync<UserAuthRow>(`SELECT * FROM users WHERE email = ?`, [
            email.trim().toLowerCase(),
        ]);

        // Même message si l'email est inconnu ou le mot de passe faux, pour ne rien révéler.
        const invalid = new Error(i18n.t('auth.invalidCredentials'));
        if (!row) {
            await verifyPassword(password, null);
            throw invalid;
        }
        // datetime('now') de SQLite est en UTC, au format "YYYY-MM-DD HH:MM:SS".
        if (row.locked_until && new Date(`${row.locked_until.replace(' ', 'T')}Z`) > new Date()) {
            throw new Error(i18n.t('auth.lockedOut', { n: LOCK_MINUTES }));
        }

        const ok = await verifyPassword(password, row.password_hash);
        if (!ok) {
            const attempts = row.failed_login_attempts + 1;
            const lock = attempts >= MAX_FAILED_ATTEMPTS;
            await db.runAsync(
                `UPDATE users
                 SET failed_login_attempts = ?,
                     locked_until = CASE WHEN ? THEN datetime('now', '+' || ? || ' minutes') ELSE NULL END
                 WHERE id = ?`,
                [lock ? 0 : attempts, lock ? 1 : 0, LOCK_MINUTES, row.id],
            );
            throw lock ? new Error(i18n.t('auth.lockedOut', { n: LOCK_MINUTES })) : invalid;
        }
        if (row.is_active !== 1) throw new Error(i18n.t('auth.inactiveAccount'));

        await db.runAsync(
            `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?`,
            [row.id],
        );
        return toAuthUser(row);
    },

    /** Vérifie le mot de passe de l'utilisateur connecté (déverrouillage). */
    async checkPassword(userId: number, password: string): Promise<boolean> {
        const db = await getDb();
        const row = await db.getFirstAsync<{ password_hash: string | null; is_active: number }>(
            `SELECT password_hash, is_active FROM users WHERE id = ?`,
            [userId],
        );
        return !!row && row.is_active === 1 && (await verifyPassword(password, row.password_hash));
    },
};
