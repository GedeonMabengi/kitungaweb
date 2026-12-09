// src/lib/authorization.ts
import { useSessionStore } from '../store/session.store';

/** Permissions accordées par rôle. L'administrateur a tous les droits. */
const ROLE_PERMISSIONS: Record<string, string[]> = {
    gestionnaire_stock: [
        'articles.view', 'articles.create', 'articles.edit', 'articles.delete',
        'categories.create', 'categories.edit', 'categories.delete',
        'stock.manage', 'stock.movements.create', 'stock.reports',
        'reports.view',
    ],
    vendeur: [
        'articles.view',
        'sales.create',
        'cash.view', 'cash.open',
    ],
    caissier: [
        'articles.view',
        'sales.create', 'sales.edit', 'sales.reports',
        'cash.view', 'cash.open', 'cash.close', 'cash.input', 'cash.output', 'cash.manage', 'cash.reports',
        'reports.view',
    ],
};

export function permissionsForRoles(roles: string[]): string[] {
    return [...new Set(roles.flatMap((role) => ROLE_PERMISSIONS[role] ?? []))];
}

export function useAuthorization() {
    const user = useSessionStore((s) => s.user);

    const roles = user?.roles?.map((role) => role.name) ?? [];
    const permissions = user?.permissions ?? [];
    const isAdmin = roles.includes('admin');

    const hasRole = (role: string): boolean => roles.includes(role);

    const hasPermission = (permission: string | string[]): boolean => {
        if (isAdmin) return true;
        const wanted = Array.isArray(permission) ? permission : [permission];
        return wanted.some((item) => permissions.includes(item));
    };

    return { roles, permissions, isAdmin, hasRole, hasPermission };
}
