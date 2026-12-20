import { usd, settlement } from '@/components/Dollars';
import { unit, quantity } from '@/lib/retail';

const fc=n=>Number(n).toLocaleString('fr-FR',{maximumFractionDigits:2})+' FC';
const methods={CASH:'Espèces',MOBILE:'Mobile Money',CARD:'Carte',OTHER:'Autre',CREDIT:'Crédit'};
export default function Receipt({sale:s,company,width=80}) {
    const dollars=s.net_usd!=null;
    const mixed=s.net_cdf!=null;
    const business=s.invoice_identity;
    const row=(label,value)=><div className="ticket-row"><span>{label}</span><b>{value}</b></div>;
    return <article className={'kit-ticket roll-'+width}>
        <style>{width===210?'@media print { @page { size: A4; margin: 12mm; } }':'@media print { @page { margin: 0; } }'}</style>
        <header><b>{business?.name||company||'Kitunga'}</b>
            {business?.activity && <div>{business.activity}</div>}
            {business?.address && <div>{business.address}</div>}
            {business?.phone && <div>Tél. {business.phone}</div>}
            {business?.rccm && <div>RCCM : {business.rccm}</div>}
            {business?.idnat && <div>ID Nat. : {business.idnat}</div>}
            {business?.nif && <div>NIF : {business.nif}</div>}
            <h2>{width===210?'Facture de vente':'Ticket de vente'}</h2>{s.reference}
            {!business && <div>Identité historique non enregistrée</div>}
        </header>
        {s.payment_status==='CANCELLED' && <h2>VENTE ANNULÉE</h2>}
        {s.payment_status!=='PAID' && s.payment_status!=='CANCELLED' && <h2>Paiement à vérifier</h2>}
        <div>{new Date(s.created_at).toLocaleString('fr-FR',{timeZone:'Africa/Lubumbashi'})}</div>
        <div>Vendeur · {s.user?.name||'—'}</div>
        {s.customer_name && <div>Client · {s.customer_name}</div>}
        {s.customer_phone && <div>Tél. client · {s.customer_phone}</div>}
        {width===210 ? <section>
            <table className="invoice-lines">
                <thead><tr><th>Article</th><th>Quantité</th><th>Prix unitaire FC</th><th>Montant FC</th></tr></thead>
                <tbody>{s.items.map(i=><tr key={i.id}>
                    <td>{i.sold_name||i.article?.name||'Article'}</td>
                    <td>{quantity(i.article??{unit_type:i.quantity_type},i.quantity)}{i.article?.portion_unit ? ' · '+i.quantity+' × '+unit(i.article):''}</td>
                    <td>{fc(i.unit_price)}</td><td>{fc(i.subtotal)}</td>
                </tr>)}</tbody>
            </table>
        </section> : <section>
            {s.items.map(i=><div key={i.id} className="ticket-line">
                <b>{i.sold_name||i.article?.name||'Article'}</b>
                <div>{quantity(i.article??{unit_type:i.quantity_type},i.quantity)}{i.article?.portion_unit ? ' · par '+unit(i.article) : ''}</div>
                {row(i.quantity+' × '+fc(i.unit_price),fc(i.subtotal))}
            </div>)}
        </section>}
        {Number(s.discount)>0 && <>{row('Sous-total',fc(s.subtotal))}{row('Remise','− '+fc(s.discount))}</>}
        {Number(s.tax)>0 && row('Taxe',fc(s.tax))}
        {dollars && <>{row('Valeur en FC',fc(s.total_amount))}<div>1 $ = {Number(s.usd_rate).toLocaleString('fr-FR',{maximumFractionDigits:6})} FC</div></>}
        <div className="ticket-total">{row('Total',settlement(s,fc))}</div>
        <div>{methods[s.payment_method]||s.payment_method}</div>
        {row('Reçu',mixed?fc(s.amount_paid)+' + '+usd(s.paid_usd):dollars?usd(s.paid_usd):fc(s.amount_paid))}
        {s.payment_method==='CASH' && row('Rendu',dollars&&!mixed?usd(s.change_usd):fc(s.change_amount))}
        <footer>{s.payment_status==='PAID'?'Merci pour votre achat':'Ticket conservé pour suivi'}</footer>
    </article>;
}
