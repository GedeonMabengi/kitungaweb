import { unit } from '@/lib/retail';
import Layout from '@/Layouts/AuthenticatedLayout';
import { Head, Link } from '@inertiajs/react';

export default function Show({movement:m}) {
    return <Layout header={<h1 className="text-xl font-bold">Mouvement de stock</h1>}>
        <Head title="Mouvement de stock"/>
        <section className="app-card">
            <h2 className="mb-4 font-bold">{m.article?.name ?? 'Article indisponible'}</h2>
            <dl>{Object.entries({'Opération':({IN:'Entrée',OUT:'Sortie',ADJUSTMENT:'Ajustement',SALE:'Vente',RETURN:'Retour'})[m.movement_type],
                'Quantité':m.quantity+' × '+unit(m.article),'Avant':m.stock_before,'Après':m.stock_after,
                'Conditionnement':m.purchase_packages?.count?m.purchase_packages.count+' × '+m.purchase_packages.content+' '+m.purchase_packages.unit:null,
                'Coût de l’opération':m.cost_cdf==null?'Inconnu':Number(m.cost_cdf).toLocaleString('fr-FR',{maximumFractionDigits:2})+' FC',
                'Valeur précédente':m.purchase_packages?.revaluation?(m.purchase_packages.previous_cost_cdf??'Inconnue'):null,
                'Date':new Date(m.created_at).toLocaleString('fr-FR'),'Responsable':m.user?.name,'Motif':m.reason,'Référence':m.reference,'Note':m.notes})
                .map(([k,v])=><div key={k} className="grid grid-cols-2 gap-3 border-t py-2"><dt>{k}</dt><dd className="break-words">{v??'—'}</dd></div>)}</dl>
            <Link className="app-button-secondary mt-4" href="/stock/movements">Retour aux mouvements</Link>
        </section>
    </Layout>;
}
