// src/data/types/sale.ts
import type { StockUnitCode } from './article';

export type PaymentMethod = 'CASH' | 'CARD' | 'MOBILE' | 'CREDIT' | 'OTHER';
export type PaymentStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'CANCELLED';

export type Sale = {
    id: number;
    organization_id: number | null;
    user_id: number;
    cash_register_id: number | null;
    reference: string;
    subtotal: number;
    discount: number;
    tax: number;
    total_amount: number;
    payment_method: PaymentMethod;
    payment_status: PaymentStatus;
    amount_paid: number;
    change_amount: number;
    customer_name: string | null;
    customer_phone: string | null;
    notes: string | null;
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
};

export type SaleRow = Sale & {
    user_name: string | null;
};

export type SaleItem = {
    id: number;
    organization_id: number | null;
    sale_id: number;
    article_id: number;
    unit_code: StockUnitCode;
    quantity: number;
    /** Contenance de la forme vendue, en unités de base, au moment de la vente */
    base_quantity: number;
    unit_price: number;
    subtotal: number;
    created_at: string;
};

export type SaleItemRow = SaleItem & {
    article_name: string | null;
};

export type SaleFilters = {
    search?: string;
    status?: PaymentStatus | '';
    payment_method?: PaymentMethod | '';
};

export type NewSaleItem = {
    article_id: number;
    unit_code: StockUnitCode;
    quantity: number;
};

export type NewSaleInput = {
    organization_id: number | null;
    user_id: number;
    cash_register_id: number | null;
    items: NewSaleItem[];
    payment_method: PaymentMethod;
    amount_paid: number;
    discount: number;
    customer_name: string | null;
    customer_phone: string | null;
    notes: string | null;
};
