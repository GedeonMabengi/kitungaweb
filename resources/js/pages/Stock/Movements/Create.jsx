import PurchaseFields from '@/components/PurchaseFields';
import { stock, unit } from '@/lib/retail';
import { Head, Link, useForm } from '@inertiajs/react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import stockMovementRoutes from '@/routes/stock/movements';

export default function StockMovementCreate({ articles }) {
    const form = useForm({
        article_id: '',
        purchase_count:'',purchase_content:'',purchase_unit:'',purchase_total_cdf:'',
        movement_type: 'IN',
        quantity: 1,
        quantity_type: 'UNIT',
        reason: '',
        reference: '',
        notes: '',
    });

    const selected = articles.find(a => String(a.id) === String(form.data.article_id));
    const submit = (event) => {
        event.preventDefault();

        form.transform(data=>({...data,quantity_type:selected?.unit_type ?? 'UNIT'}));
        form.post(stockMovementRoutes.store.url());
    };

    return (
        <AuthenticatedLayout
            header={
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="max-w-3xl">
                        <span className="app-badge">Stock</span>
                        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">
                            Mouvement manuel de stock
                        </h1>
                        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
                            Saisissez une entrée, une sortie ou un ajustement
                            manuel sur un article.
                        </p>
                    </div>
                    <Link
                        href={stockMovementRoutes.index()}
                        className="app-button-secondary"
                    >
                        Retour à l'historique
                    </Link>
                </div>
            }
        >
            <Head title="Nouveau mouvement de stock" />

            <form onSubmit={submit} className="app-card space-y-6">
                <div className="grid gap-6 md:grid-cols-2">
                    <div>
                        <label htmlFor="kit-field-1" className="mb-2 block text-sm font-semibold text-slate-700">
                            Article
                        </label>
                        <select id="kit-field-1"
                            value={form.data.article_id}
                            onChange={(event) =>
                                form.setData({...form.data,article_id:event.target.value,purchase_count:'',purchase_content:'',purchase_unit:'',purchase_total_cdf:''})
                            }
                            className="app-select"
                            required
                        >
                            <option value="">Choisir un article</option>
                            {articles.map((article) => (
                                <option key={article.id} value={article.id}>
                                    {article.name}
                                </option>
                            ))}
                        </select>
                        {form.errors.article_id ? (
                            <p className="mt-2 text-sm text-rose-600">
                                {form.errors.article_id}
                            </p>
                        ) : null}
                    </div>

                    <div>
                        <label htmlFor="kit-field-2" className="mb-2 block text-sm font-semibold text-slate-700">
                            Type de mouvement
                        </label>
                        <select id="kit-field-2"
                            value={form.data.movement_type}
                            onChange={(event) =>
                                form.setData({...form.data,movement_type:event.target.value,purchase_count:'',purchase_content:'',purchase_unit:'',purchase_total_cdf:''})
                            }
                            className="app-select"
                        >
                            <option value="IN">Entrée</option>
                            <option value="OUT">Sortie</option>
                            <option value="ADJUSTMENT">Ajustement</option>
                        </select>
                    </div>

                    <div>
                        <label htmlFor="kit-field-3" className="mb-2 block text-sm font-semibold text-slate-700">
                            Quantité {selected && "en nombre de "+unit(selected)}
                        </label>
                        <input id="kit-field-3"
                            type="number"
                            min={form.data.movement_type==='ADJUSTMENT'?0:1}
                            max={form.data.movement_type==='OUT'?selected?.current_stock:undefined}
                            value={form.data.quantity}
                            disabled={form.data.movement_type==='IN'&&!!(form.data.purchase_count||form.data.purchase_content||form.data.purchase_unit)}
                            onChange={(event) =>
                                form.setData('quantity', event.target.value)
                            }
                            className="app-input"
                            required
                        />
                        {form.errors.quantity ? (
                            <p className="mt-2 text-sm text-rose-600">
                                {form.errors.quantity}
                            </p>
                        ) : null}
                    </div>

                    <div>
                        <span className="block text-sm font-semibold">Stock disponible</span>
                        <p className="mt-2">{selected ? stock(selected) : 'Sélectionnez un article'}</p>
                        {form.data.movement_type==='ADJUSTMENT' && <p className="text-sm text-blue-800">Saisissez le stock final compté, y compris zéro.</p>}
                    </div>

                    {selected && form.data.movement_type==='IN' && <div className="md:col-span-2"><PurchaseFields form={form} article={selected}/></div>}
                    <div>
                        <label htmlFor="kit-field-4" className="mb-2 block text-sm font-semibold text-slate-700">
                            Motif
                        </label>
                        <input id="kit-field-4"
                            type="text"
                            value={form.data.reason}
                            onChange={(event) =>
                                form.setData('reason', event.target.value)
                            }
                            className="app-input"
                            required
                        />
                        {form.errors.reason ? (
                            <p className="mt-2 text-sm text-rose-600">
                                {form.errors.reason}
                            </p>
                        ) : null}
                    </div>

                    <div>
                        <label htmlFor="kit-field-5" className="mb-2 block text-sm font-semibold text-slate-700">
                            Référence
                        </label>
                        <input id="kit-field-5"
                            type="text"
                            value={form.data.reference}
                            onChange={(event) =>
                                form.setData('reference', event.target.value)
                            }
                            className="app-input"
                        />
                    </div>

                    <div className="md:col-span-2">
                        <label htmlFor="kit-field-6" className="mb-2 block text-sm font-semibold text-slate-700">
                            Notes
                        </label>
                        <textarea id="kit-field-6"
                            value={form.data.notes}
                            onChange={(event) =>
                                form.setData('notes', event.target.value)
                            }
                            className="app-textarea"
                            rows="2"
                        />
                    </div>
                </div>

                <div className="flex gap-3">
                    <button
                        type="submit"
                        className="app-button-accent"
                        disabled={form.processing}
                    >
                        {form.processing
                            ? 'Enregistrement...'
                            : 'Enregistrer le mouvement'}
                    </button>
                    <Link
                        href={stockMovementRoutes.index()}
                        className="app-button-secondary"
                    >
                        Annuler
                    </Link>
                </div>
            </form>
        </AuthenticatedLayout>
    );
}
