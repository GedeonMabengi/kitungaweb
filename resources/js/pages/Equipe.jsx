import {Head,router,useForm,usePage} from '@inertiajs/react';
import Layout from '@/Layouts/AuthenticatedLayout';

export default function Equipe({members, rate}) {
    const form=useForm({name:'',email:'',role:'vendeur',password:'',password_confirmation:''});
    const fx=useForm({rate:rate??''});
    const {flash}=usePage().props;
    const fields=[['name','Nom complet','text'],['email','Adresse e-mail','email'],
        ['password','Mot de passe (16 caractères minimum, 64 octets maximum)','password'],['password_confirmation','Confirmer le mot de passe','password']];
    return <Layout header={<h1 className="text-2xl font-bold">Équipe et taux de change</h1>}>
        <Head title="Équipe" />
        {flash?.success && <p role="status" className="mb-4 text-emerald-800">{flash.success}</p>}
        <div className="grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]">
            <div className="grid min-w-0 gap-5">
                <section className="app-card">
                    <h2 className="mb-3 text-lg font-bold">Comptes de la boutique · {members.length}</h2>
                    {members.map(m=><div key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-3 text-sm">
                        <div className="min-w-0 break-words"><strong>{m.name}</strong><div className="text-slate-600">{m.email}</div></div>
                        <span className="app-badge">{m.profile} · {m.active?"Actif":"Suspendu"}</span>
                        {!m.owner && <button className="app-button-secondary" onClick={()=>{
                            if(confirm((m.active?'Suspendre ':'Réactiver ')+m.name+' ?'))
                                router.post('/equipe/'+m.id+'/statut',{active:!m.active});
                        }}>{m.active?'Suspendre':'Réactiver'}</button>}
                    </div>)}
                </section>
                <form className="app-card space-y-3" onSubmit={e=>{e.preventDefault();fx.post('/equipe/taux')}}>
                    <h2 className="text-lg font-bold">Taux des prochaines ventes</h2>
                    <label className="block">Valeur de 1 $ en FC
                        <input className="app-input mt-1" type="number" step="0.000001" min="1" max="999999999.999999" required value={fx.data.rate} onChange={e=>fx.setData('rate',e.target.value)}/>
                    </label>
                    <p className="text-sm text-slate-600">Les reçus existants conservent le taux de la vente.</p>
                    {fx.errors.rate && <p role="alert">{fx.errors.rate}</p>}<button disabled={fx.processing} className="app-button-primary">Enregistrer le taux</button>
                </form>
            </div>
            <form className="app-card space-y-4 text-sm" onSubmit={e=>{e.preventDefault();form.post('/equipe',{onSuccess:()=>form.reset(),onFinish:()=>form.reset('password','password_confirmation')})}}>
                <h2 className="text-lg font-bold">Ajouter un collaborateur</h2>
                <label className="block">Profil
                    <select className="app-select mt-1" value={form.data.role} onChange={e=>form.setData('role',e.target.value)}>
                        <option value="vendeur">Vendeur</option><option value="admin">Admin métier</option>
                    </select>
                </label>
                <p className="text-slate-600">{form.data.role==='admin'?'Stock, ventes, caisses et rapports. Le propriétaire garde la gestion des accès et du taux.':'Point de vente, stock en consultation, ventes et caisse personnelles.'}</p>
                {fields.map(([key,label,type])=><label className="block" key={key}>{label}
                    <input className="app-input mt-1" required type={type} autoComplete={type==='password'?'new-password':'off'}
                        value={form.data[key]} onChange={e=>form.setData(key,e.target.value)}/>
                    {form.errors[key] && <span className="block text-red-800">{form.errors[key]}</span>}
                </label>)}
                <button className="app-button-primary w-full" disabled={form.processing}>Créer le compte</button>
            </form>
        </div>
    </Layout>;
}
