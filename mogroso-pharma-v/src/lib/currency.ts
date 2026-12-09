// src/lib/currency.ts

const localeByCurrency: Record<string, string> = {
    CDF: 'fr-CD',
    USD: 'en-US',
    EUR: 'fr-FR',
    XAF: 'fr-CM',
};

/**
 * Convertit une saisie utilisateur en montant positif.
 * Accepte les espaces de milliers ("1 000") et la virgule décimale ("1,5").
 * Retourne 0 pour une saisie vide et null pour une saisie invalide ou négative.
 */
export function parseAmount(input: string): number | null {
    const normalized = input.replace(/[\s  ]/g, '').replace(',', '.');
    if (normalized === '') return 0;
    if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
    return Number(normalized);
}

export function formatMoney(
    amount?: number | string,
    currency = 'CDF',
): string {
    return new Intl.NumberFormat(localeByCurrency[currency] ?? 'fr-FR', {
        style: 'currency',
        currency,
        minimumFractionDigits: 0,
    }).format(Number(amount ?? 0));
}