import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { useState } from 'react';
import Layout from '@/Layouts/AuthenticatedLayout';
import {cashMovement,localTime,sourceLabel} from '@/lib/cashDisplay';
import { usd } from '@/components/Dollars';
import { useOrganizationCurrency } from '@/lib/currency';
import { useAuthorization } from '@/lib/authorization';

function Operation({ mode, register, previous, done }) {
    const open = mode === 'open', close = mode === 'close', input = mode === 'input';
    const title = {open:'Ouvrir la caisse',close:'Clôturer la caisse',input:'Enregistrer une entrée',output:'Enregistrer une sortie'}[mode];
    const form = useForm({
        notes:'',
        ...(open ? {opening_balance:previous?.actual_balance ?? '',opening_usd:previous?.actual_usd ?? '0'}
            : close ? {actual_balance:'',actual_usd:''}
            : {currency:'CDF',amount:'',reference:'',...(input ? {source:'DEPOSIT'} : {reason:'',beneficiary:''})}),
    });
    const difference=close && form.data.actual_balance!=='' && form.data.actual_usd!=='' && (Number(form.data.actual_balance)!==Number(register.expected_balance)||Number(form.data.actual_usd)!==Number(register.balance_usd));
    function field(key,label,number=false,required=false) {
        return <label className="block text-sm font-medium">{label}{required?' *':''}
            <input className="app-input mt-1" type={number?'number':'text'} required={required}
                {...(number ? {min:key==='amount'?'0.01':'0',step:'0.01'} : {maxLength:255})}
                value={form.data[key]} onChange={e=>form.setData(key,e.target.value)}/>
            {form.errors[key] && <span className="block text-red-800">{form.errors[key]}</span>}
        </label>;
    }
    function submit(e) {
        e.preventDefault();
        if (form.processing || (close && !window.confirm('Confirmer les deux comptages ? Vous ne pourrez plus rouvrir cette caisse aujourd’hui.'))) return;
        form.post(open?'/cash/open':'/cash/'+register.id+'/'+mode,{
            preserveScroll:true,onSuccess:page=>{if(!page.props.flash?.error) done();}
        });
    }
    return <form className="app-card grid gap-4" onSubmit={submit}>
        <h2 className="font-bold">{title}</h2>
        {open && <p className="text-sm">Comptez chaque devise. Saisissez 0 si elle est absente.{previous && ' Les derniers comptages sont proposés. Vérifiez-les.'}</p>}
        {close && <p className="text-sm">Comptez les espèces uniquement. Une seule ouverture est autorisée par jour.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
            {open || close ? <>
                {field(open?'opening_balance':'actual_balance',open?'Ouverture en FC':'Comptage en FC',true,true)}
                {field(open?'opening_usd':'actual_usd',open?'Ouverture en $':'Comptage en $',true,true)}
            </> : <>
                <label className="text-sm">Devise
                    <select className="app-select mt-1" value={form.data.currency} onChange={e=>form.setData({...form.data,currency:e.target.value,amount:''})}>
                        <option value="CDF">Francs (FC)</option><option value="USD">Dollars ($)</option>
                    </select>
                </label>
                {field('amount','Montant en '+(form.data.currency==='USD'?'$':'FC'),true,true)}
                {input ? <label className="text-sm">Origine
                    <select className="app-select mt-1" value={form.data.source} onChange={e=>form.setData('source',e.target.value)}>
                        <option value="DEPOSIT">Dépôt</option><option value="REFUND">Remboursement</option><option value="OTHER">Autre</option>
                    </select></label> : <>{field('reason','Motif',false,true)}{field('beneficiary','Bénéficiaire')}</>}
                {field('reference','Référence')}
            </>}
            {field('notes',difference?'Justification de l’écart':'Note',false,difference)}
        </div>
        <div className="flex flex-wrap gap-2"><button className="app-button-primary" disabled={form.processing}>{title}</button>
            {!open && <button className="app-button-secondary" type="button" disabled={form.processing} onClick={done}>Annuler</button>}</div>
    </form>;
}

export default function Counter({register:r, previous, alreadyClosed, priorDay}) {
    const {formatCurrency:fc}=useOrganizationCurrency();
    const {isAdmin}=useAuthorization();
    const {flash}=usePage().props;
    const [mode,setMode]=useState(null);
    const entries=r?[...r.inputs.map(i=>({...i,sign:'+'})),...r.outputs.map(i=>({...i,sign:'−'}))]
        .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)):[];
    return <Layout header={<div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Ma caisse</h1><Link href="/cash" className="app-button-secondary">Historique</Link>
    </div>}>
        <Head title="Ma caisse"/>
        <div className="grid min-w-0 gap-4">
            {flash?.error && <p role="alert" className="text-red-800">{flash.error}</p>}
            {flash?.success && <p role="status" className="text-emerald-800">{flash.success}</p>}
            {!r ? alreadyClosed ? <p className="app-card">Caisse déjà clôturée pour aujourd’hui.</p> :
                <Operation mode="open" previous={previous} done={()=>setMode(null)}/> : <>
                <p className="text-sm text-slate-600">Responsable : <b>{r.user?.name}</b> · Ouverture : {localTime(r.opened_at)}</p>
                {priorDay && <p className="rounded-lg bg-amber-100 p-3">Clôturez la caisse précédente avant de démarrer une nouvelle journée.</p>}
                <div className="grid gap-3 md:grid-cols-2">
                    {[[fc,'Francs','expected_balance','opening_balance','total_input','total_output'],[usd,'Dollars','balance_usd','opening_usd','input_usd','output_usd']].map(([fmt,label,b,o,i,x])=>
                        <section className="kit-summary" key={b}>
                            <h2>Solde attendu · {label}</h2><strong className="col-span-full">{fmt(r[b])}</strong>
                            <dl className="col-span-full mt-3 flex flex-wrap gap-4 border-t pt-2 text-sm">
                                {[[o,'Ouverture'],[i,'Entrées'],[x,'Sorties']].map(([key,text])=><div key={key}><dt>{text}</dt><dd className="font-semibold">{fmt(r[key])}</dd></div>)}
                            </dl>
                        </section>)}
                </div>
                {!mode && <div className="flex flex-wrap gap-2">
                    {!priorDay && <Link href="/sales/pos" className="app-button-primary">Nouvelle vente</Link>}
                    {isAdmin && !priorDay && <><button className="app-button-secondary" onClick={()=>setMode('input')}>Entrée</button>
                        <button className="app-button-secondary" onClick={()=>setMode('output')}>Sortie</button></>}
                    <button className="app-button-secondary" onClick={()=>setMode('close')}>Clôturer</button>
                </div>}
                {mode && <Operation key={mode} mode={mode} register={r} done={()=>setMode(null)}/>}
                <section className="app-card"><h2 className="mb-3 font-bold">Mouvements d’espèces</h2>
                    {!entries.length && <p className="text-sm">Aucun mouvement enregistré.</p>}
                    {entries.map(m=><div key={m.sign+m.id} className="flex flex-wrap justify-between gap-2 border-t py-3 text-sm">
                        <span className="break-all">{m.reason || sourceLabel(m.source)} {m.reference} · {localTime(m.created_at)} · {m.user?.name??'Auteur inconnu'}</span>
                        <b>{m.sign} {cashMovement(m,fc)}</b></div>)}
                </section>
            </>}
        </div>
    </Layout>;
}
