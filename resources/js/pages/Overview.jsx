import { quantity } from '@/lib/retail';
import { Head, Link } from '@inertiajs/react';
import Layout from '@/Layouts/AuthenticatedLayout';
import { usd } from '@/components/Dollars';
import { useOrganizationCurrency } from '@/lib/currency';

function Summary({ label, data, cash = false, dark = false }) {
    const count = Number(data.count);
    return <section className={'kit-summary ' + (dark ? 'kit-night' : '')}>
        <h2>{label}</h2>
        <strong>{Number(data.fc).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} FC</strong>
        <strong>{usd(data.usd)}</strong>
        <small>{cash ? (count ? count + (count === 1 ? ' caisse ouverte' : ' caisses ouvertes') : 'Aucune caisse ouverte')
            : count + (count > 1 ? ' ventes payées' : ' vente payée')}</small>
    </section>;
}

export default function Overview({ day, month, cash, recent, low, active, alerts, expiry, expired, date }) {
    const { formatCurrency } = useOrganizationCurrency();
    return <Layout header={<div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold">Tableau de bord</h1>
            <p className="text-sm text-slate-600">Toute l’équipe · {date}</p></div>
        <div className="flex flex-wrap gap-2">
            <Link className="app-button-secondary" href="/cash/dashboard">Ma caisse</Link>
            <Link className="app-button-primary" href="/sales/pos">+ Nouvelle vente</Link>
        </div>
    </div>}>
        <Head title="Tableau de bord"/>
        <div className="grid min-w-0 gap-4">
            <div className="kit-summaries">
                <Summary dark label="Ventes du jour" data={day}/>
                <Summary label="Ventes du mois" data={month}/>
                <Summary label="Soldes attendus" data={cash} cash/>
            </div>
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
                <section className="app-card min-w-0">
                    <div className="mb-3 flex flex-wrap justify-between gap-2">
                        <h2 className="font-bold">Dernières ventes payées</h2>
                        <Link className="text-sm font-semibold text-blue-800" href="/sales">Historique →</Link>
                    </div>
                    {recent.length === 0 && <p className="border-t py-5 text-sm text-slate-600">Aucune vente payée pour le moment.</p>}
                    {recent.map(s => <Link key={s.id} href={'/sales/' + s.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3 text-sm hover:bg-slate-50">
                        <span className="min-w-0 break-words"><b>{s.reference}</b>
                            <span className="block text-xs text-slate-600">{s.user?.name} · {new Date(s.created_at).toLocaleDateString('fr-FR')}</span></span>
                        <b>{s.net_usd != null ? usd(s.net_usd) : formatCurrency(s.total_amount)}</b>
                    </Link>)}
                </section>
                <section className="app-card min-w-0">
                    <div className="mb-3 flex justify-between"><h2 className="font-bold">Stock</h2>
                        <Link className="text-sm font-semibold text-blue-800" href="/articles">Catalogue →</Link></div>
                    {[['Articles actifs',active,'/articles'],['Stock faible',low,'/articles?stock_status=low'],['Articles périmés',expired,'/reports/stock'],['Échéance sous 30 jours',expiry,'/reports/stock']].map(([name,n,url]) =>
                        <Link className="flex justify-between border-t py-3 text-sm hover:bg-slate-50" key={name} href={url}>{name}<b>{n}</b></Link>)}
                    {alerts.length > 0 && <h3 className="mt-3 mb-1 text-sm font-bold text-amber-900">À réapprovisionner</h3>}
                    {alerts.map(a => <Link key={a.id} className="flex justify-between gap-2 py-1 text-sm" href={'/articles/'+a.id}><span className="break-all">{a.name}</span><b>{quantity(a,a.current_stock)}</b></Link>)}
                    {active === 0 && <Link className="app-button-secondary mt-3" href="/articles/create">Créer un article</Link>}
                </section>
            </div>
        </div>
    </Layout>;
}
