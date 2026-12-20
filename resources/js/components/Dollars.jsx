export function usd(value){
    return value==null?'—':Number(value).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' $';
}

export default function Dollars({register:r}) {
    if(r?.opening_usd==null) return null;
    return <section className="app-card mb-4">
        <h2 className="mb-3 font-semibold">Caisse en dollars</h2>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 xl:grid-cols-6">
            {[['Ouverture',r.opening_usd],['Entrées',r.input_usd],['Sorties',r.output_usd],['Solde attendu',r.balance_usd],['Solde réel',r.actual_usd],['Écart',r.difference_usd]].map(([name,val])=>
                <div key={name}><dt className="text-slate-600">{name}</dt><dd className="mt-1 font-bold">{usd(val)}</dd></div>)}
        </dl>
    </section>
}

export function settlement(s, fc) {
    return s.net_cdf != null ? fc(s.net_cdf)+' + '+usd(s.net_usd) : s.net_usd != null ? usd(s.net_usd) : fc(s.total_amount);
}
