import { Link, useForm } from '@inertiajs/react';
import Layout from '@/Layouts/AuthenticatedLayout';
import PurchaseFields from '@/components/PurchaseFields';
import { unit, quantity } from '@/lib/retail';

export default function ArticleForm({article:a=null,categories=[],canRevalue=false}) {
    const f=useForm({
        purchase_count:'',purchase_content:'',purchase_unit:'',purchase_total_cdf:'',revalue_stock_cdf:'',revalue_reason:'',revalue_stock_count:a?.current_stock??null,
        name:a?.name??'',category_id:a?.category_id??'',barcode:a?.barcode??'',
        unit_type:a?.unit_type??'UNIT',units_per_pack:a?.units_per_pack??'',
        portion_unit:a?.portion_unit??'',portion_size:a?.portion_size??'',bundle_qty:a?.bundle_qty??'',
        price:a?.price??'',cost_price:a?.cost_price??'',initial_quantity:0,alert_threshold:a?.alert_threshold??5,
        expiration_date:a?.expiration_date?.slice(0,10)??'',description:a?.description??'',is_active:a?.is_active??true,
    });
    const d=f.data, pack=d.unit_type==='PACK', measured=!!d.portion_unit;
    const basis=(pack&&!d.units_per_pack)?'pack':(measured&&!d.portion_size)?'portion':unit(d);
    const count=a?.current_stock??d.initial_quantity;
    const packaged=!!(d.purchase_count||d.purchase_content||d.purchase_unit);
    function save(e){
        e.preventDefault();
        if(f.processing) return;
        f.transform(data=>({...data,category_id:data.category_id||null,barcode:data.barcode||null,
            cost_price:data.cost_price===''?null:data.cost_price,expiration_date:data.expiration_date||null,
            units_per_pack:a?a.units_per_pack:(pack?data.units_per_pack:null),
            portion_unit:data.portion_unit||null,portion_size:measured?data.portion_size:null,
            bundle_qty:pack?null:data.bundle_qty||null}));
        if(a) f.put('/articles/'+a.id);
        else f.post('/articles');
    }
    function field(key,label,opts={}) {
        return <label>{label}{opts.required?' *':''}
            <input className="app-input" {...opts} value={d[key]} onChange={e=>f.setData(key,e.target.value)}/>
            {f.errors[key] && <small role="alert">{f.errors[key]}</small>}
        </label>;
    }
    const number={type:'number',step:1,min:0,max:2147483647,required:true};
    const price={type:'number',step:'0.01',min:0,max:'9999999999999.99'};
    return <Layout header={<div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-bold">{a?'Modifier l’article':'Nouvel article'}</h1>
        <Link href="/articles" className="text-sm font-semibold text-blue-800">Retour au catalogue</Link></div>}>
        <form onSubmit={save} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <section className="app-card kit-editor">
                <h2>Identification</h2>
                {field('name','Nom de l’article',{required:true,maxLength:255,placeholder:'Ex. Riz parfumé'})}
                <div className="kit-fields">
                    <label>Catégorie<select className="app-select" value={d.category_id} onChange={e=>f.setData('category_id',e.target.value)}>
                        <option value="">Sans catégorie</option>
                        {categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
                        {a?.category_id && !categories.some(c=>c.id===a.category_id) && <option value={a.category_id}>Catégorie inactive</option>}
                    </select></label>
                    {field('barcode','Code-barres',{maxLength:255,placeholder:'Facultatif'})}
                </div>
                <h2 className="border-t pt-3">Unité de vente et de stock</h2>
                <div className="kit-fields">
                    <label>Mode de vente
                        <select className="app-select" disabled={!!a} value={d.portion_unit||d.unit_type} onChange={e=>{
                            const v=e.target.value;
                            f.setData({...d,unit_type:v==='PACK'?'PACK':'UNIT',portion_unit:['g','ml','cm'].includes(v)?v:'',
                                portion_size:'',bundle_qty:'',units_per_pack:'',initial_quantity:0,price:'',cost_price:'',alert_threshold:0,purchase_count:'',purchase_content:'',purchase_unit:'',purchase_total_cdf:''});
                        }}>
                            <option value="UNIT">Pièce ou carton ouvert</option>
                            <option value="PACK">Pack fermé uniquement</option>
                            <option value="g">Poids · grammes</option>
                            <option value="ml">Volume · millilitres</option>
                            <option value="cm">Longueur · centimètres</option>
                        </select>
                    </label>
                    {pack?field('units_per_pack','Pièces par pack',{...number,min:1,max:1000000,disabled:!!a}):
                        measured?field('portion_size','Quantité par portion ('+d.portion_unit+')',{...number,min:1,max:1000000,disabled:!!a,placeholder:'Ex. 50'}):
                        field('bundle_qty','Pièces par carton',{type:'number',min:2,max:1000000,placeholder:'Facultatif'})}
                </div>
                <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-950">
                    {pack?'Chaque pack est vendu entier.':measured?'Les prix et le stock se comptent en portions. Exemple : 20 portions de 50 g = 1 kg.':
                        'Comptez le stock en pièces, même pour les cartons. Le prix du carton est le prix par pièce multiplié par son contenu.'}
                    {a && ' L’unité de stock est conservée pour protéger l’historique.'}
                </p>
                <details open={!!f.errors.expiration_date}><summary className="cursor-pointer text-sm font-semibold text-blue-800">Péremption et description</summary>
                    <div className="mt-3 grid gap-3">
                        {field('expiration_date','Date de péremption',{type:'date'})}
                        <label>Description<textarea className="app-textarea" rows={2} value={d.description} onChange={e=>f.setData('description',e.target.value)}/></label>
                    </div>
                </details>
            </section>
            <section className="app-card kit-editor">
                <h2>Prix par {basis}</h2>
                <div className="kit-fields">
                    {field('price','Vente (FC)',{...price,required:true})}
                    {field('cost_price',a?'Achat indicatif (FC)':'Achat par unité (FC)',{...price,placeholder:'Facultatif'})}
                </div>
                {d.cost_price!=='' && d.price!=='' && Number(d.cost_price)>Number(d.price) && <p className="text-amber-900">Prix de vente inférieur au prix d’achat.</p>}
                <h2 className="border-t pt-3">Stock</h2>
                <div className="kit-fields">
                    {a?<div>Stock actuel<strong className="mt-2 block">{count}</strong></div>:field('initial_quantity',measured?'Portions initiales':pack?'Packs initiaux':'Pièces initiales',{...number,disabled:packaged})}
                    {field('alert_threshold',measured?'Seuil en portions':pack?'Seuil en packs':'Seuil en pièces',number)}
                </div>
                {!a && <PurchaseFields form={f} article={d} allowUnitCost/>}
                {a && <div className="text-sm">Valeur au coût d’achat : <b>{a.stock_cost_cdf==null?'Non connue':Number(a.stock_cost_cdf).toLocaleString('fr-FR',{maximumFractionDigits:2})+' FC'}</b><p>Le prix d’achat indicatif ne modifie pas cette valeur.</p></div>}
                {a && canRevalue && <details open={!!f.errors.revalue_stock_cdf||!!f.errors.revalue_reason}><summary className="cursor-pointer text-sm font-semibold text-blue-800">Corriger la valorisation du stock actuel</summary>
                    <div className="mt-2 grid gap-2">{field('revalue_stock_cdf','Valeur d’achat totale (FC)',price)}
                    {field('revalue_reason','Justification',{maxLength:255,required:d.revalue_stock_cdf!==''})}
                    <p className="text-sm">À utiliser seulement si la valeur réelle du stock restant est connue. Les anciennes ventes restent inchangées.</p></div>
                </details>}
                <div className="rounded-lg bg-slate-100 p-3 text-sm">
                    <b>{measured&&!d.portion_size?'Précisez la portion':quantity(d,count||0)}</b>
                    {Number(d.bundle_qty)>1 && !pack && !measured && <p>{Math.floor(count/d.bundle_qty)} carton(s) et {count%d.bundle_qty} pièce(s) en vrac</p>}
                </div>
                <label className="flex items-center gap-2"><input type="checkbox" checked={d.is_active} onChange={e=>f.setData('is_active',e.target.checked)}/>Article actif</label>
                <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                    <Link className="app-button-secondary" href="/articles">Annuler</Link>
                    <button className="app-button-primary" disabled={f.processing}>{a?'Enregistrer':'Créer l’article'}</button>
                </div>
            </section>
        </form>
    </Layout>;
}
