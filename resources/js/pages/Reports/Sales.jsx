import { unit } from '@/lib/retail';
import { Head, Link, router } from '@inertiajs/react';
import { CalendarRange, ShoppingBag, TrendingUp, Users } from 'lucide-react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { usd, settlement } from '@/components/Dollars';
import { useOrganizationCurrency } from '@/lib/currency';
import reports from '@/routes/reports';

function formatDate(value) {
    if (!value) {
        return '-';
    }

    return new Date(value).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });
}

export default function ReportsSales({
    salesByDay,
    salesByUser,
    topArticles,
    recentSales,
    totals,
    margin,
    scopeLabel,
    filters,
}) {
    const { formatCurrency } = useOrganizationCurrency();

    const submitFilters = (event) => {
        event.preventDefault();

        const form = new FormData(event.currentTarget);

        router.get(
            reports.sales.url(),
            {
                start_date: form.get('start_date') || undefined,
                end_date: form.get('end_date') || undefined,
            },
            { preserveState: true, preserveScroll: true },
        );
    };

    return (
        <AuthenticatedLayout
            header={
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="max-w-3xl">
                        <span className="app-badge">Rapports ventes</span>
                        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                            Analyse commerciale
                        </h1>
                        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                            Lecture des ventes sur la période choisie, avec une
                            portee adaptee a ton role.
                        </p>
                    </div>
                    <Link
                        href={reports.index()}
                        className="app-button-secondary"
                    >
                        Retour aux rapports
                    </Link>
                </div>
            }
        >
            <Head title="Rapports ventes" />

            <div className="space-y-6">
                <form
                    onSubmit={submitFilters}
                    className="app-card grid gap-4 md:grid-cols-3 xl:grid-cols-[220px_220px_auto]"
                >
                    <label className="space-y-2 text-sm font-medium text-slate-700">
                        <span>Du</span>
                        <input
                            type="date"
                            name="start_date"
                            defaultValue={filters.start_date}
                            className="app-input"
                        />
                    </label>
                    <label className="space-y-2 text-sm font-medium text-slate-700">
                        <span>Au</span>
                        <input
                            type="date"
                            name="end_date"
                            defaultValue={filters.end_date}
                            className="app-input"
                        />
                    </label>
                    <div className="flex items-end">
                        <button
                            type="submit"
                            className="app-button-primary w-full"
                        >
                            Actualiser
                        </button>
                    </div>
                </form>

                <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <div className="app-stat-card">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <p className="text-sm text-slate-500">Périmètre</p>
                                <p className="mt-3 text-2xl font-extrabold text-slate-950">
                                    {scopeLabel}
                                </p>
                            </div>

                        </div>
                    </div>
                    <div className="app-stat-card">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <p className="text-sm text-slate-500">
                                    Nombre de ventes
                                </p>
                                <p className="mt-3 text-2xl font-extrabold text-slate-950">
                                    {totals.count}
                                </p>
                            </div>

                        </div>
                    </div>
                    <div className="app-stat-card">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <p className="text-sm text-slate-500">
                                    Ventes payées
                                </p>
                                <p className="mt-3 text-2xl font-extrabold text-slate-950">
                                    {formatCurrency(totals.fc ?? totals.amount)} {totals.usd != null && <span className="block font-semibold">{usd(totals.usd)}</span>}
                                </p>
                            </div>

                        </div>
                    </div>
                    <div className="app-stat-card">
                        <div className="flex items-start justify-between gap-4">
                            <div>
                                <p className="text-sm text-slate-500">
                                    Période
                                </p>
                                <p className="mt-3 text-lg font-extrabold text-slate-950">
                                    {filters.start_date} au {filters.end_date}
                                </p>
                            </div>

                        </div>
                    </div>
                </section>

                {margin&&<section className="app-card">
                    <h2 className="font-bold">Marge commerciale brute · valeur FC</h2>
                    <p className="mt-1 text-sm text-slate-600">{Number(margin.complete_count??0)} vente(s) avec coût complet sur {margin.sales_count} · hors charges, avant résultat net.</p>
                    {Number(margin.sales_count)>Number(margin.complete_count??0)&&<p className="mt-2 text-sm font-semibold text-amber-800">Période partiellement valorisée : marge totale non calculable.</p>}
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        {[['Ventes dont le coût est connu',margin.revenue_known],['Coût des ventes connues',margin.cost_known],['Marge de ces ventes',margin.gross_margin]].map(([label,val])=><div key={label}><p className="text-sm">{label}</p><b>{Number(margin.complete_count)>0?formatCurrency(val):'—'}</b></div>)}
                    </div>
                </section>}
                <section className="grid gap-6 xl:grid-cols-2">
                    <div className="app-card">
                        <h2 className="text-xl font-bold text-slate-950">
                            Ventes par jour
                        </h2>
                        <div className="mt-5 space-y-3">
                            {salesByDay.length ? (
                                salesByDay.map((day) => (
                                    <div
                                        key={day.date}
                                        className="flex items-center justify-between rounded-2xl bg-slate-50 p-4"
                                    >
                                        <div>
                                            <p className="font-semibold text-slate-950">
                                                {formatDate(day.date)}
                                            </p>
                                            <p className="text-sm text-slate-500">
                                                {day.count} vente(s)
                                            </p>
                                        </div>
                                        <p className="font-bold text-emerald-700">
                                            {formatCurrency(day.fc ?? day.total)} {day.usd != null && <span className="block font-semibold">{usd(day.usd)}</span>}
                                        </p>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                                    Aucune vente sur la période.
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="app-card">
                        <h2 className="text-xl font-bold text-slate-950">
                            Performance par vendeur
                        </h2>
                        <div className="mt-5 space-y-3">
                            {salesByUser.length ? (
                                salesByUser.map((item) => (
                                    <div
                                        key={item.user_id ?? 'unknown'}
                                        className="flex items-center justify-between rounded-2xl bg-slate-50 p-4"
                                    >
                                        <div>
                                            <p className="font-semibold text-slate-950">
                                                {item.user?.name ||
                                                    'Utilisateur'}
                                            </p>
                                            <p className="text-sm text-slate-500">
                                                {item.count} vente(s)
                                            </p>
                                        </div>
                                        <p className="font-bold text-slate-950">
                                            {formatCurrency(item.fc ?? item.total)} {item.usd != null && <span className="block font-semibold">{usd(item.usd)}</span>}
                                        </p>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                                    Aucune donnee vendeur disponible.
                                </div>
                            )}
                        </div>
                    </div>
                </section>

                <section className="grid gap-6 xl:grid-cols-2">
                    <div className="app-card">
                        <h2 className="text-xl font-bold text-slate-950">
                            Articles · valeur brute en FC avant remise
                        </h2>
                        <div className="mt-5 space-y-3">
                            {topArticles.length ? (
                                topArticles.map((article) => (
                                    <div
                                        key={article.id}
                                        className="flex items-center justify-between rounded-2xl bg-slate-50 p-4"
                                    >
                                        <div>
                                            <p className="font-semibold text-slate-950">
                                                {article.name}
                                            </p>
                                            <p className="text-sm text-slate-500">
                                                {article.total_quantity}{' '}
                                                × {unit(article)}
                                            </p>
                                        </div>
                                        <p className="font-bold text-slate-950">
                                            {formatCurrency(
                                                article.total_revenue,
                                            )}
                                        </p>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                                    Aucun article top sur la période.
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="app-card">
                        <h2 className="text-xl font-bold text-slate-950">
                            Ventes récentes
                        </h2>
                        <div className="mt-5 space-y-3">
                            {recentSales.length ? (
                                recentSales.map((sale) => (
                                    <div
                                        key={sale.id}
                                        className="rounded-2xl bg-slate-50 p-4"
                                    >
                                        <div className="flex items-center justify-between gap-4">
                                            <div>
                                                <p className="font-semibold text-slate-950">
                                                    {sale.reference}
                                                </p>
                                                <p className="text-sm text-slate-500">
                                                    {sale.user?.name ||
                                                        sale.customer_name ||
                                                        'Client'}
                                                </p>
                                            </div>
                                            <p className="font-bold text-emerald-700">
                                                {settlement(sale,formatCurrency)}
                                            </p>
                                        </div>
                                        <p className="mt-2 text-sm text-slate-500">
                                            {formatDate(sale.created_at)}
                                        </p>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                                    Aucune vente recente.
                                </div>
                            )}
                        </div>
                    </div>
                </section>
            </div>
        </AuthenticatedLayout>
    );
}
