import { quantity, unit } from '@/lib/retail';
import { useState } from 'react';
import ThermalTicket from '@/components/Receipt';
import { usd, settlement } from '@/components/Dollars';
import { Head, Link, router, usePage } from '@inertiajs/react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { useOrganizationCurrency } from '@/lib/currency';
import salesRoutes from '@/routes/sales';

function formatDate(value) {
  if (!value) {
    return '-';
  }

  return new Date(value).toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusClasses(status) {
  if (status === 'PAID') {
    return 'bg-emerald-100 text-emerald-700';
  }

  if (status === 'CANCELLED') {
    return 'bg-rose-100 text-rose-700';
  }

  if (status === 'PENDING') {
    return 'bg-amber-100 text-amber-800';
  }

  return 'bg-slate-100 text-slate-700';
}

export default function SalesShow({ sale }) {
  const page = usePage();
  const [width, setWidth] = useState(80);
  const { formatCurrency } = useOrganizationCurrency();
  const permissions = page.props.auth?.user?.permissions ?? [];
  const roles = page.props.auth?.user?.roles ?? [];
  const canCancel =
    permissions.includes('sales.edit') ||
    roles.some((role) => role.name === 'admin');

  const handleCancel = () => {
    if (!window.confirm(`Annuler la vente ${sale.reference} ?`)) {
      return;
    }

    const reason = window
      .prompt('Motif de l’annulation (3 à 255 caractères)')
      ?.trim();
    if (!reason) return;
    if (reason.length < 3 || reason.length > 255)
      return window.alert('Saisissez un motif de 3 à 255 caractères.');
    router.post(salesRoutes.cancel.url(sale.id), { reason });
  };

  const handlePrint = () => {
    window.print();
  };

  const dollars = sale.net_usd != null;
  const mixed = sale.net_cdf != null;
  const status = { PAID: 'Payée', PENDING: 'En attente', CANCELLED: 'Annulée' };
  const methods = {
    CASH: 'Espèces',
    CARD: 'Carte',
    MOBILE: 'Mobile Money',
    OTHER: 'Autre',
    CREDIT: 'Crédit',
  };
  return (
    <AuthenticatedLayout
      header={
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <h1 className="mr-auto font-bold">{sale.reference}</h1>
          <Link href="/sales/pos" className="app-button-primary">
            Nouvelle vente
          </Link>
          <select
            aria-label="Largeur du ticket"
            className="app-select max-w-40"
            value={width}
            onChange={(e) => setWidth(Number(e.target.value))}
          >
            <option value="80">Ticket 80 mm</option>
            <option value="58">Ticket 58 mm</option>
            <option value="210">Facture A4</option>
          </select>
          <button className="app-button-secondary" onClick={handlePrint}>
            Imprimer
          </button>
          <Link href={salesRoutes.index()} className="app-button-secondary">
            Ventes
          </Link>
        </div>
      }
    >
      <Head title={sale.reference} />
      {canCancel && sale.cancellation_reason && (
        <p className="app-card mb-3 print:hidden">
          Annulation · {sale.cancellation_reason} · Compte n°{' '}
          {sale.cancelled_by} · {formatDate(sale.cancelled_at)}
        </p>
      )}
      <ThermalTicket
        sale={sale}
        company={page.props.duo ? 'Kitunga' : page.props.organization?.name}
        width={width}
      />

      <section className="app-card space-y-3 print:hidden">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <b
            className={
              'rounded-full px-3 py-1 ' + statusClasses(sale.payment_status)
            }
          >
            {status[sale.payment_status] || sale.payment_status}
          </b>
          <span>{methods[sale.payment_method] || sale.payment_method}</span>
          <span>{formatDate(sale.created_at)}</span>
          <span>
            {sale.user?.name} · Caisse{' '}
            {sale.cash_register_id || sale.cash_register?.id || '—'}
          </span>
        </div>
        <div className="grid gap-3 rounded-xl bg-slate-100 p-3 sm:grid-cols-3">
          {[
            [
              'Total',
              settlement(sale,formatCurrency),
            ],
            [
              'Reçu',
              mixed ? formatCurrency(sale.amount_paid)+' + '+usd(sale.paid_usd) : dollars ? usd(sale.paid_usd) : formatCurrency(sale.amount_paid),
            ],
            [
              'Rendu',
              dollars && !mixed
                ? usd(sale.change_usd)
                : formatCurrency(sale.change_amount),
            ],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between sm:block">
              {label}
              <b className="block text-xl">{value}</b>
            </div>
          ))}
        </div>
        {dollars && (
          <p>
            {formatCurrency(sale.total_amount)} · 1 $ = {Number(sale.usd_rate)}{' '}
            FC
          </p>
        )}
        {(sale.customer_name || sale.customer_phone) && (
          <p>
            Client · {sale.customer_name} {sale.customer_phone}
          </p>
        )}
        <h2 className="font-bold">
          Articles vendus · {sale.items?.length || 0} réf.
        </h2>
        {sale.items?.map((i) => (
          <div
            key={i.id}
            className="flex flex-wrap justify-between gap-2 border-t py-2"
          >
            <div>
              <strong>{i.sold_name || i.article?.name || 'Article'}</strong>
              <p>
                {quantity(i.article, i.quantity)} ·{' '}
                {formatCurrency(i.unit_price)} / {unit(i.article)}
              </p>
            </div>
            <b>{formatCurrency(i.subtotal)}</b>
          </div>
        ))}
        {(Number(sale.discount) > 0 || Number(sale.tax) > 0) && (
          <p>
            Sous-total {formatCurrency(sale.subtotal)} · Remise{' '}
            {formatCurrency(sale.discount)} · Taxe {formatCurrency(sale.tax)}
          </p>
        )}
        {sale.notes && <p>{sale.notes}</p>}
        {canCancel && sale.payment_status !== 'CANCELLED' && (
          <button
            className="app-button-secondary text-rose-800"
            onClick={handleCancel}
          >
            Annuler la vente
          </button>
        )}
      </section>
    </AuthenticatedLayout>
  );
}
