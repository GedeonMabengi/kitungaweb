// src/screens/sales/pos/cart.ts
// Logique pure du panier : chaque ligne = un article vendu dans une forme donnée.
import type { ArticleRow, StockUnitCode } from '../../../data/types/article';

export type CartLine = {
    article: ArticleRow;
    unit_code: StockUnitCode;
    quantity: number;
};

function unitOf(line: Pick<CartLine, 'article' | 'unit_code'>) {
    return line.article.units.find((u) => u.unit_code === line.unit_code);
}

export function linePrice(line: CartLine): number {
    return (unitOf(line)?.price ?? 0) * line.quantity;
}

/** Unités de base déjà réservées dans le panier pour un article. */
export function baseUsed(cart: CartLine[], articleId: number): number {
    return cart
        .filter((l) => l.article.id === articleId)
        .reduce((sum, l) => sum + l.quantity * (unitOf(l)?.base_quantity ?? 1), 0);
}

/** Vrai si le panier ne demande pas plus que le stock vendable de chaque article. */
function fitsStock(cart: CartLine[], articleId: number): boolean {
    const line = cart.find((l) => l.article.id === articleId);
    return !line || baseUsed(cart, articleId) <= line.article.sellable_stock;
}

/**
 * Ajoute `delta` à la ligne article + forme (la crée si besoin, la retire si elle tombe à 0).
 * Retourne null si le stock vendable ne suffit pas.
 */
export function changeQuantity(
    cart: CartLine[],
    article: ArticleRow,
    unitCode: StockUnitCode,
    delta: number,
): CartLine[] | null {
    const index = cart.findIndex((l) => l.article.id === article.id && l.unit_code === unitCode);
    let next: CartLine[];
    if (index < 0) {
        if (delta <= 0) return cart;
        next = [...cart, { article, unit_code: unitCode, quantity: delta }];
    } else {
        const quantity = cart[index].quantity + delta;
        next = quantity <= 0
            ? cart.filter((_, i) => i !== index)
            : cart.map((l, i) => (i === index ? { ...l, quantity } : l));
    }
    return delta > 0 && !fitsStock(next, article.id) ? null : next;
}

/** Change la forme d'une ligne en fusionnant avec une ligne existante de même forme. */
export function changeUnit(cart: CartLine[], index: number, unitCode: StockUnitCode): CartLine[] | null {
    const line = cart[index];
    if (!line || line.unit_code === unitCode) return cart;
    const others = cart.filter((_, i) => i !== index);
    const existing = others.findIndex((l) => l.article.id === line.article.id && l.unit_code === unitCode);
    const next = existing >= 0
        ? others.map((l, i) => (i === existing ? { ...l, quantity: l.quantity + line.quantity } : l))
        : [...others.slice(0, index), { ...line, unit_code: unitCode }, ...others.slice(index)];
    return fitsStock(next, line.article.id) ? next : null;
}
