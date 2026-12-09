// src/data/repositories/settings.repo.ts
import { getDb } from '../db/client';

/** Délai d'alerte avant expiration, en jours (environ 2 mois). */
export const DEFAULT_EXPIRY_ALERT_DAYS = 60;

const EXPIRY_ALERT_DAYS = 'expiry_alert_days';

export const SettingsRepo = {
    async expiryAlertDays(orgId: number | null): Promise<number> {
        const db = await getDb();
        const row = await db.getFirstAsync<{ value: string }>(
            `SELECT value FROM settings WHERE organization_id = ? AND key = ?`,
            [orgId ?? 0, EXPIRY_ALERT_DAYS],
        );
        const days = Number(row?.value);
        return Number.isInteger(days) && days > 0 ? days : DEFAULT_EXPIRY_ALERT_DAYS;
    },

    async setExpiryAlertDays(orgId: number | null, days: number): Promise<void> {
        const db = await getDb();
        await db.runAsync(
            `INSERT INTO settings (organization_id, key, value) VALUES (?, ?, ?)
             ON CONFLICT (organization_id, key)
             DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
            [orgId ?? 0, EXPIRY_ALERT_DAYS, String(days)],
        );
    },
};
