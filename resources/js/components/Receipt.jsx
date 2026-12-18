import { usd } from '@/components/Dollars';
import { unit, quantity } from '@/lib/retail';

const fc=n=>Number(n).toLocaleString('fr-FR',{maximumFractionDigits:2})+' FC';
const methods={CASH:'Espèces',MOBILE:'Mobile Money',CARD:'Carte',OTHER:'Autre',CREDIT:'Crédit'};
export default function Receipt({sale:s,company,width=80}) {
    const dollars=s.net_usd!=null;
    const row=(label,value)=><div className="ticket-row"><span>{label}</span><b>{value}</b></div>;
    return <article className={'kit-ticket roll-'+width}>
        <style>{'@media print { @page { margin: 0; } }'}</style>
        <header><b>{company||'Kitunga'}</b><div>Ticket de vente</div>{s.reference}</header>
        {s.payment_status==='CANCELLED' && <h2>VENTE ANNULÉE</h2>}
        {s.payment_status!=='PAID' && s.payment_status!=='CANCELLED' && <h2>Paiement à vérifier</h2>}
        <div>{new Date(s.created_at).toLocaleString('fr-FR')}</div>
        <div>Vendeur · {s.user?.name||'—'}</div>
        {s.customer_name && <div>Client · {s.customer_name}</div>}
        <section>
            {s.items.map(i=><div key={i.id} className="ticket-line">
                <b>{i.sold_name||i.article?.name||'Article'}</b>
                <div>{quantity(i.article??{unit_type:i.quantity_type},i.quantity)}{i.article?.portion_unit ? ' · par '+unit(i.article) : ''}</div>
                {row(i.quantity+' × '+fc(i.unit_price),fc(i.subtotal))}
            </div>)}
        </section>
        {Number(s.discount)>0 && <>{row('Sous-total',fc(s.subtotal))}{row('Remise','− '+fc(s.discount))}</>}
        {Number(s.tax)>0 && row('Taxe',fc(s.tax))}
        {dollars && <>{row('Valeur en FC',fc(s.total_amount))}<div>1 $ = {Number(s.usd_rate).toLocaleString('fr-FR',{maximumFractionDigits:6})} FC</div></>}
        <div className="ticket-total">{row('Total',dollars?usd(s.net_usd):fc(s.total_amount))}</div>
        <div>{methods[s.payment_method]||s.payment_method}</div>
        {row('Reçu',dollars?usd(s.paid_usd):fc(s.amount_paid))}
        {s.payment_method==='CASH' && row('Rendu',dollars?usd(s.change_usd):fc(s.change_amount))}
        <footer>{s.payment_status==='PAID'?'Merci pour votre achat':'Ticket conservé pour suivi'}</footer>
    </article>;
}
