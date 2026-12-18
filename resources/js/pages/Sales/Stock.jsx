import { stock, unit } from '@/lib/retail';
import { Head, Link } from '@inertiajs/react';
import { useState } from 'react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { useOrganizationCurrency } from '@/lib/currency';

export default function Stock({ articles }) {
    const [query, setQuery] = useState('');
    const { formatCurrency } = useOrganizationCurrency();
    const rows = articles.filter(item => [item.name, item.barcode, item.sku]
        .some(value => String(value ?? '').toLowerCase().includes(query.trim().toLowerCase())));
    return <AuthenticatedLayout header={
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-slate-950">Articles et stock</h1>
            <Link className="app-button-primary" href="/sales/pos">Point de vente</Link>
        </div>}>
        <Head title="Articles et stock" />
        <div className="app-card">
            <input type="search" className="app-input w-full" value={query}
                placeholder="Nom, référence ou code-barres" aria-label="Rechercher un article"
                onChange={event => setQuery(event.target.value)} />
            <div className="mt-4 divide-y divide-slate-200">
                {rows.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div><strong>{item.name}</strong><div className="text-sm text-slate-600">{item.sku} · {unit(item)}</div></div>
                    <div className="text-right"><strong>{formatCurrency(item.price)}</strong>
                        <p className={item.current_stock > 0 ? 'text-emerald-700' : 'text-rose-700'}>
                            {item.current_stock > 0 ? 'Stock · ' + stock(item) : 'Rupture'}</p></div>
                </div>)}
                {!rows.length && <p className="py-6 text-slate-600">{query ? 'Aucun article trouvé.' : 'Aucun article actif.'}</p>}
            </div>
        </div>
    </AuthenticatedLayout>;
}
