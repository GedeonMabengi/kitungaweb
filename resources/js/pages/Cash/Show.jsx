import {cashMovement,localDate,localTime,cashStatus,sourceLabel} from '@/lib/cashDisplay';
import Dollars, { usd } from '@/components/Dollars';
import { Head, Link, useForm } from '@inertiajs/react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { useOrganizationCurrency } from '@/lib/currency';

export default function CashShow({ register, canIntervene=false }) {
    const { formatCurrency } = useOrganizationCurrency();
    const form=useForm({actual_balance:'',actual_usd:'',notes:''});
    const submit=e=>{e.preventDefault();if(!form.processing&&window.confirm('Confirmer la clôture exceptionnelle de cette caisse ?'))form.post('/cash/'+register.id+'/close');};
    return (
        <AuthenticatedLayout
            header={
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <span className="app-badge">Caisse</span>
                        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950">
                            Caisse du {localDate(register.date)}
                        </h1>
                    </div>
                    <Link href="/cash" className="app-button-secondary">
                        Retour à l&apos;historique
                    </Link>
                </div>
            }
        >
            <Head title={`Caisse ${localDate(register.date)}`} />

            <div className="space-y-4">
                <section className="app-card grid gap-2 sm:grid-cols-2 text-sm">
                    <div><p>Responsable : <b>{register.user?.name??'Inconnu'}</b></p><p>Ouverte : {localTime(register.opened_at)}</p><p>{register.opening_notes}</p></div>
                    <div><p>{cashStatus(register.status)}</p>{register.status==='CLOSED'&&<><p>Clôturée par : <b>{register.closer?.name??'Non enregistré (historique)'}</b></p><p>{localTime(register.closed_at)}</p><p>{register.closing_notes}</p></>}</div>
                </section>
                {canIntervene&&register.status==='OPEN'&&<details className="app-card"><summary className="font-semibold cursor-pointer">Clôture exceptionnelle par le propriétaire</summary>
                    <form onSubmit={submit} className="mt-3 grid gap-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                            {['actual_balance','actual_usd'].map((k,i)=><label key={k}>Comptage {i===0?'FC':'$'}<input type="number" required min="0" step="0.01" className="app-input" value={form.data[k]} onChange={e=>form.setData(k,e.target.value)}/><span className="text-sm text-red-800">{form.errors[k]}</span></label>)}
                        </div>
                        <label>Motif obligatoire<input className="app-input" required minLength={3} maxLength={1000} value={form.data.notes} onChange={e=>form.setData('notes',e.target.value)}/><span className="text-sm text-red-800">{form.errors.notes}</span></label>
                        <button className="app-button-secondary" disabled={form.processing}>Clôturer exceptionnellement</button>
                    </form>
                </details>}
                <section className="app-card"><h2 className="mb-2 font-semibold">Caisse en francs</h2>
                <div className="flex flex-wrap gap-4 text-sm">
                    <span>Attendu <b>{formatCurrency(register.expected_balance)}</b></span>
                    <span>Compté <b>{register.actual_balance==null?'—':formatCurrency(register.actual_balance)}</b></span>
                    <span>Écart <b>{register.difference==null?'—':formatCurrency(register.difference)}</b></span>
                </div></section><Dollars register={register}/>
                <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <div className="app-stat-card">
                        <p className="text-sm text-slate-500">Ouverture</p>
                        <p className="mt-3 text-2xl font-extrabold text-slate-950">
                            {formatCurrency(register.opening_balance)}
                        </p>
                    </div>
                    <div className="app-stat-card">
                        <p className="text-sm text-slate-500">Entrées</p>
                        <p className="mt-3 text-2xl font-extrabold text-slate-950">
                            {formatCurrency(register.total_input)}
                        </p>
                    </div>
                    <div className="app-stat-card">
                        <p className="text-sm text-slate-500">Sorties</p>
                        <p className="mt-3 text-2xl font-extrabold text-slate-950">
                            {formatCurrency(register.total_output)}
                        </p>
                    </div>
                    <div className="app-stat-card">
                        <p className="text-sm text-slate-500">Statut</p>
                        <p className="mt-3 text-2xl font-extrabold text-slate-950">
                            {cashStatus(register.status)}
                        </p>
                    </div>
                </section>

                <section className="grid gap-6 xl:grid-cols-2">
                    <div className="app-card">
                        <h2 className="text-xl font-bold text-slate-950">
                            Entrées de caisse
                        </h2>
                        <div className="mt-6 space-y-3">
                            {(register.inputs || []).length ? (
                                register.inputs.map((input) => (
                                    <div
                                        key={input.id}
                                        className="rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-4"
                                    >
                                        <div className="flex items-center justify-between gap-4">
                                            <div>
                                                <p className="font-semibold text-slate-950">
                                                    {sourceLabel(input.source)}
                                                </p>
                                                <p className="text-sm text-slate-500">
                                                    {input.reference || 'Sans référence'} · {input.user?.name??'Auteur inconnu'} · {localTime(input.created_at)}
                                                    {input.notes&&<span className="block">{input.notes}</span>}
                                                </p>
                                            </div>
                                            <p className="font-semibold text-emerald-700">
                                                {cashMovement(input,formatCurrency)}
                                            </p>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                                    Aucune entree enregistree.
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="app-card">
                        <h2 className="text-xl font-bold text-slate-950">
                            Sorties de caisse
                        </h2>
                        <div className="mt-6 space-y-3">
                            {(register.outputs || []).length ? (
                                register.outputs.map((output) => (
                                    <div
                                        key={output.id}
                                        className="rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-4"
                                    >
                                        <div className="flex items-center justify-between gap-4">
                                            <div>
                                                <p className="font-semibold text-slate-950">
                                                    {output.reason}
                                                </p>
                                                <p className="text-sm text-slate-500">
                                                    {output.reference || 'Sans référence'} · {output.user?.name??'Auteur inconnu'} · {localTime(output.created_at)}
                                                    {output.notes&&<span className="block">{output.notes}</span>}
                                                </p>
                                            </div>
                                            <p className="font-semibold text-rose-700">
                                                {cashMovement(output,formatCurrency)}
                                            </p>
                                        </div>
                                    </div>
                                ))
                            ) : (
                                <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                                    Aucune sortie enregistree.
                                </div>
                            )}
                        </div>
                    </div>
                </section>
            </div>
        </AuthenticatedLayout>
    );
}
