// src/hooks/useOrganizationCurrency.ts
import { useOrganizationStore } from '../store/organization.store';
import { formatMoney } from '../lib/currency';

export function useOrganizationCurrency(): {
    currency: string;
    formatCurrency: (amount?: number | string) => string;
} {
    const currency = useOrganizationStore((s) => s.organization?.currency) || 'CDF';

    return {
        currency,
        formatCurrency: (amount) => formatMoney(amount, currency),
    };
}
