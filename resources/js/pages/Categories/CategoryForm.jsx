import { Link, useForm } from '@inertiajs/react';
import Layout from '@/Layouts/AuthenticatedLayout';

export default function CategoryForm({category=null}) {
    const f=useForm({name:category?.name??'',description:category?.description??'',is_active:category?.is_active??true});
    const title=category?'Modifier la catégorie':'Nouvelle catégorie';
    function save(e) {
        e.preventDefault();
        if (f.processing) return;
        if(category) f.put('/categories/'+category.id);
        else f.post('/categories');
    }
    return <Layout header={<h1 className="font-bold">{title}</h1>}>
        <form className="app-card kit-editor mx-auto max-w-xl" onSubmit={save}>
            <label>Nom de la catégorie *
                <input className="app-input" required maxLength={255} value={f.data.name} placeholder="Ex. Électroménager" onChange={e=>f.setData('name',e.target.value)}/>
                {f.errors.name && <small role="alert">{f.errors.name}</small>}
            </label>
            <label>Description facultative
                <textarea className="app-textarea" rows={2} value={f.data.description} onChange={e=>f.setData('description',e.target.value)}/>
            </label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={f.data.is_active} onChange={e=>f.setData('is_active',e.target.checked)}/>Catégorie active</label>
            <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                <Link className="app-button-secondary" href="/categories">Annuler</Link>
                <button disabled={f.processing} className="app-button-primary">{category?'Enregistrer':'Créer la catégorie'}</button>
            </div>
        </form>
    </Layout>;
}
