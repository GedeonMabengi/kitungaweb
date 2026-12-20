import { unit } from '@/lib/retail';

export default function PurchaseFields({ form, article, allowUnitCost=false }) {
    const d=form.data;
    const basis=article?.unit_type==='PACK'?'pack':article?.portion_unit||'pc';
    const units={g:['g','kg'],ml:['ml','L'],cm:['cm','m'],pc:['pc'],pack:['pack']}[basis]||['pc'];
    const packaged=d.purchase_count!=='' || d.purchase_content!=='' || d.purchase_unit!=='';
    const num=(value)=>Number(value);
    const factor={kg:1000,L:1000,m:100}[d.purchase_unit]||1;
    const preview=num(d.purchase_count)*num(d.purchase_content)*factor/(num(article?.portion_size)||1);
    return <div className="grid gap-3">
        <details open={packaged||!!form.errors.purchase_content}>
            <summary className="cursor-pointer font-semibold text-blue-800">Saisir des sacs / cartons / lots</summary>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <label>Nombre<input className="app-input" type="number" min="1" max="1000000" step="1" value={d.purchase_count} onChange={e=>form.setData('purchase_count',e.target.value)}/></label>
                <label>Contenu par lot<input className="app-input" type="number" min="0.001" step="0.001" value={d.purchase_content} onChange={e=>form.setData('purchase_content',e.target.value)}/></label>
                <label>Unité<select className="app-select" value={d.purchase_unit} onChange={e=>form.setData('purchase_unit',e.target.value)}>
                    <option value="">Choisir</option>{units.map(u=><option key={u} value={u}>{u}</option>)}</select></label>
            </div>
            {packaged && <p className="mt-2 text-sm text-slate-600">{Number.isSafeInteger(preview)&&preview>0&&units.includes(d.purchase_unit)?preview+' × '+unit(article)+' (conversion à confirmer par le serveur)':'Complétez le conditionnement ; le total doit être divisible par la portion.'}</p>}
            {packaged&&<button type="button" className="mt-2 text-sm font-semibold text-blue-800" onClick={()=>form.setData({...d,purchase_count:'',purchase_content:'',purchase_unit:''})}>Revenir à la quantité directe</button>}
        </details>
        <label>Coût total de cette entrée (FC) · facultatif
            <input className="app-input" type="number" min="0" max="9999999999999.99" step="0.01" value={d.purchase_total_cdf} onChange={e=>form.setData('purchase_total_cdf',e.target.value)} placeholder="Ex. 100000"/>
        </label>
        <p className="text-xs text-slate-600">{allowUnitCost?'Saisissez le coût total ou le coût par unité, jamais les deux. ':'Sans coût, la valorisation du stock mélangé devient inconnue. '}0 signifie gratuit, vide signifie inconnu.</p>
        {['purchase_count','purchase_content','purchase_unit','purchase_total_cdf'].map(k=>form.errors[k]&&<p key={k} role="alert" className="text-sm text-red-800">{form.errors[k]}</p>)}
    </div>
}
