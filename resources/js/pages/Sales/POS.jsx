import { mixedPreview } from '@/lib/mixedCash';
import { stock, unit, quantity } from '@/lib/retail';
import { usd } from '@/components/Dollars';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { ShoppingCart, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { useOrganizationCurrency } from '@/lib/currency';
import cashRoutes from '@/routes/cash';
import salesRoutes from '@/routes/sales';

function resolveUnitPrice(article, quantityType) {
  if (quantityType === 'PACK') {
    return Number(article.price || 0);
  }

  if (article.unit_type === 'PACK') {
    return Number(
      article.unit_price ||
        Number(article.price || 0) / Number(article.units_per_pack || 1),
    );
  }

  return Number(article.price || 0);
}

export default function POS({
  articles,
  categories,
  cashRegister,
  usdRate,
  hasCashRegister,
}) {
  const { duo, auth } = usePage().props;
  const seller =
    duo && auth?.user?.roles?.some((role) => role.name === 'vendeur');
  const { formatCurrency } = useOrganizationCurrency();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [cart, setCart] = useState([]);
  const [currency, setCurrency] = useState('CDF');
  const dollars = currency === 'USD';
  const mixed = currency === 'MIXED';
  const [amountUsd, setAmountUsd] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [amountPaid, setAmountPaid] = useState('');
  const [discount, setDiscount] = useState(0);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [processing, setProcessing] = useState(false);

  const storageKey =
    'kitunga.05a.pending.' + auth?.user?.organization_id + '.' + auth?.user?.id;
  const busy = useRef(false);
  const [pending, setPending] = useState('');
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState('');
  function pendingId() {
    try {
      return localStorage.getItem(storageKey) || '';
    } catch {
      return 'blocked';
    }
  }
  useEffect(() => {
    function refresh() {
      setOnline(navigator.onLine);
      setPending(duo ? pendingId() : '');
    }
    refresh();
    const events = ['online', 'offline', 'storage', 'pageshow', 'focus'];
    events.forEach((e) => window.addEventListener(e, refresh));
    return () => events.forEach((e) => window.removeEventListener(e, refresh));
  }, [storageKey, duo]);
  function clearPending(id) {
    try {
      if (pendingId() === id) localStorage.removeItem(storageKey);
      setPending(pendingId());
    } catch {
      setPending('blocked');
    }
  }
  function finish() {
    busy.current = false;
    setProcessing(false);
  }
  function verify() {
    if (busy.current || !online || !pending || pending === 'blocked') return;
    busy.current = true;
    setProcessing(true);
    router.post(
      '/sales/resolve',
      { operation_id: pending },
      {
        onSuccess: (page) => {
          if (page.props.sale?.id || page.props.flash?.success) {
            clearPending(pending);
            if (!page.props.sale?.id) setNotice(page.props.flash.success);
          }
        },
        onFinish: finish,
      },
    );
  }

  const filteredArticles = useMemo(() => {
    return articles.filter((article) => {
      const matchesSearch =
        article.name.toLowerCase().includes(search.toLowerCase()) ||
        article.sku?.toLowerCase().includes(search.toLowerCase()) ||
        article.barcode?.toLowerCase().includes(search.toLowerCase());
      const matchesCategory =
        !selectedCategory ||
        String(article.category_id) === String(selectedCategory);

      return matchesSearch && matchesCategory;
    });
  }, [articles, search, selectedCategory]);

  const subtotal = useMemo(() => {
    return cart.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);
  }, [cart]);

  const total = useMemo(() => {
    return subtotal - Number(discount || 0);
  }, [discount, subtotal]);

  const due =
    dollars && usdRate
      ? dollarDue(total, usdRate)
      : Math.round(total * 100) / 100;
  const mix = mixed ? mixedPreview(total.toFixed(2),usdRate,amountPaid,amountUsd) : null;
  const change = mixed ? (mix?.change ?? 0) : Math.max(0, Number(amountPaid || 0) - due);

  const addToCart = (
    article,
    quantityType = article.unit_type === 'PACK' ? 'PACK' : 'UNIT',
    amount = 1,
  ) => {
    setCart((currentCart) => {
      const existingIndex = currentCart.findIndex(
        (item) =>
          item.article_id === article.id && item.quantity_type === quantityType,
      );

      if (existingIndex >= 0) {
        if (
          duo &&
          Number(currentCart[existingIndex].quantity) + amount >
            Number(article.current_stock)
        )
          return currentCart;
        return currentCart.map((item, index) =>
          index === existingIndex
            ? { ...item, quantity: Number(item.quantity) + amount }
            : item,
        );
      }

      return [
        ...currentCart,
        {
          article_id: article.id,
          article,
          quantity: amount,
          quantity_type: quantityType,
          unit_price: resolveUnitPrice(article, quantityType),
        },
      ];
    });
  };

  const updateQuantity = (index, delta) => {
    setCart((currentCart) => {
      const updated = [...currentCart];
      if (
        duo &&
        delta > 0 &&
        updated[index].quantity >= Number(updated[index].article.current_stock)
      )
        return currentCart;
      updated[index] = {
        ...updated[index],
        quantity: Number(updated[index].quantity) + delta,
      };

      return updated[index].quantity <= 0
        ? updated.filter((_, itemIndex) => itemIndex !== index)
        : updated;
    });
  };

  const removeFromCart = (index) => {
    setCart((currentCart) =>
      currentCart.filter((_, itemIndex) => itemIndex !== index),
    );
  };

  const submitSale = () => {
    if (processing || busy.current || !online) return;
    if (duo && pendingId()) {
      setPending(pendingId());
      return;
    }
    if (!Number.isFinite(total) || total <= 0)
      return window.alert('Le total doit être positif.');
    if (!hasCashRegister)
      return window.alert('Ouvrez votre caisse avant de vendre.');
    if (
      cart.some(
        (i) =>
          !Number.isInteger(i.quantity) ||
          i.quantity < 1 ||
          i.quantity > Number(i.article.current_stock),
      )
    ) {
      window.alert('Vérifiez les quantités du panier et le stock disponible.');
      return;
    }
    if (cart.length === 0) {
      window.alert('Le panier est vide.');
      return;
    }

    if (
      (mixed ? !mix?.valid : ((dollars && (!usdRate || due <= 0)) ||
      Number(amountPaid || 0) + 0.00001 < due))
    ) {
      window.alert('Le montant payé est insuffisant.');
      return;
    }

    let id;
    if (duo) {
      try {
        id = crypto.randomUUID();
        localStorage.setItem(storageKey, id);
        if (pendingId() !== id) throw new Error();
        setPending(id);
      } catch {
        setPending('blocked');
        return;
      }
    }
    busy.current = true;
    setNotice('');
    setProcessing(true);

    router.post(
      salesRoutes.store.url(),
      {
        ...(duo ? { operation_id: id, register_id: cashRegister.id } : {}),
        items: cart.map((item) => ({
          article_id: item.article_id,
          quantity: item.quantity,
          quantity_type: item.quantity_type,
          unit_price: item.unit_price,
        })),
        payment_method: paymentMethod,
        currency,
        rate: dollars || mixed ? usdRate : null,
        amount_paid: mixed ? amountPaid : Number(amountPaid || 0),
        ...(mixed ? {amount_usd: amountUsd} : {}),
        discount: Number(discount || 0),
        customer_name: customerName,
        customer_phone: customerPhone,
      },
      {
        onSuccess: (page) => {
          if (duo && !page.props.sale?.id) return;
          if (duo) clearPending(id);
          if (page.props.flash?.error) return;
          setCart([]);
          setAmountPaid('');
          setAmountUsd('');
          setDiscount(0);
          setCustomerName('');
          setCustomerPhone('');
        },
        onError: (errors) => {
          if (duo && !errors.operation_id) clearPending(id);
        },
        onFinish: finish,
      },
    );
  };

  const [basket, setBasket] = useState(false);
  const options = useRef(null);
  const money = dollars ? usd : formatCurrency;
  const missing = mixed ? (mix?.missing ?? due) : Math.max(
    0,
    Math.round((due - Number(amountPaid)) * 100) / 100,
  );
  const invalid = cart.some(
    (i) =>
      !Number.isInteger(i.quantity) ||
      i.quantity < 1 ||
      i.quantity > Number(i.article.current_stock),
  );
  return (
    <AuthenticatedLayout
      header={
        <div className="k-row k-title">
          <h1>Nouvelle vente</h1>
          {hasCashRegister && (
            <span>
              Ouverture · {formatCurrency(cashRegister?.opening_balance)} ·{' '}
              {usd(cashRegister?.opening_usd)}
            </span>
          )}
        </div>
      }
    >
      <Head title="Point de vente" />

      {!online && (
        <p
          role="alert"
          className="mb-3 rounded-xl bg-rose-50 p-4 text-rose-900"
        >
          Connexion interrompue. Encaissement suspendu.
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mb-3 rounded-xl bg-blue-50 p-4 text-blue-900"
        >
          {notice}
        </p>
      )}
      {pending && !processing && (
        <section role="alert" className="app-card mb-4 border-amber-400">
          {pending === 'blocked' ? (
            <p>
              Stockage sécurisé indisponible. Vérifiez le dernier ticket et
              autorisez le stockage du navigateur avant de vendre.
            </p>
          ) : (
            <>
              <h2 className="font-bold">Vente à vérifier</h2>
              <p className="my-2">
                Ne faites pas payer le client une deuxième fois. Retrouvez le
                ticket ou confirmez que la vente n’a pas été enregistrée.
              </p>
              <button
                type="button"
                disabled={!online}
                className="app-button-primary"
                onClick={verify}
              >
                Vérifier la vente
              </button>
            </>
          )}
        </section>
      )}
      {!hasCashRegister ? (
        <section className="app-shell-bg overflow-hidden p-6 sm:p-8">
          <div className="mx-auto max-w-2xl text-center">
            <div className="mx-auto inline-flex rounded-3xl bg-amber-100 p-4 text-amber-700">
              <ShoppingCart className="h-8 w-8" />
            </div>
            <h2 className="mt-6 text-3xl font-extrabold tracking-tight text-slate-950">
              Ouvre une caisse avant de vendre
            </h2>
            <p className="mt-3 text-sm leading-7 text-slate-600 sm:text-base">
              Ouvrez votre caisse du jour pour encaisser une vente.
            </p>
            <Link
              href={cashRoutes.dashboard()}
              className="app-button-accent mt-6"
            >
              Aller à la caisse
            </Link>
          </div>
        </section>
      ) : (
        <div className="k-pos" data-pane={basket ? 'basket' : 'catalog'}>
          <nav aria-label="Vente">
            <button aria-pressed={!basket} onClick={() => setBasket(false)}>
              Articles
            </button>
            <button aria-pressed={basket} onClick={() => setBasket(true)}>
              Panier ({cart.length}) · {money(due)}
            </button>
          </nav>
          <section className="k-products">
            <div className="k-row">
              <input
                type="search"
                placeholder="Nom, référence, code-barres"
                aria-label="Recherche"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                aria-label="Catégorie"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                <option value="">Toutes catégories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="k-list">
              {!filteredArticles.length && <p>Aucun article trouvé.</p>}
              {filteredArticles.map((a) => {
                const left =
                  Number(a.current_stock) -
                  Number(
                    cart.find((i) => i.article_id === a.id)?.quantity || 0,
                  );
                return (
                  <article key={a.id}>
                    <strong>{a.name}</strong>
                    <small>
                      {a.category?.name || 'Sans catégorie'} · {stock(a)}
                    </small>
                    <b>
                      {formatCurrency(a.price)} / {unit(a)}
                    </b>
                    <div className="k-row">
                      {Number(a.bundle_qty) > 1 && (
                        <button
                          disabled={left < a.bundle_qty}
                          onClick={() =>
                            addToCart(a, 'UNIT', Number(a.bundle_qty))
                          }
                        >
                          + Carton de {a.bundle_qty}
                        </button>
                      )}
                      {a.unit_type === 'PACK' && !duo && a.allow_unit_sale && (
                        <button onClick={() => addToCart(a, 'UNIT')}>
                          + Unité ·{' '}
                          {formatCurrency(resolveUnitPrice(a, 'UNIT'))}
                        </button>
                      )}
                      <button
                        className="k-blue"
                        disabled={left < 1}
                        onClick={() => addToCart(a)}
                      >
                        +{' '}
                        {a.unit_type === 'PACK'
                          ? '1 pack'
                          : a.portion_unit
                            ? unit(a)
                            : '1 pièce'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
          <aside className="k-basket">
            <div className="k-row">
              <strong>Panier · {cart.length} réf.</strong>
              <button onClick={() => options.current.showModal()}>
                {customerName || customerPhone ? 'Client ✓' : 'Client'}
                {!seller &&
                  (Number(discount)
                    ? ' · −' + formatCurrency(discount)
                    : ' / remise')}
              </button>
            </div>
            <dialog ref={options} aria-label="Options de la vente">
              <form method="dialog">
                <strong>Informations facultatives</strong>
                <label>
                  Nom du client
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </label>
                <label>
                  Téléphone
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                  />
                </label>
                {!seller && (
                  <label>
                    Remise en FC
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                    />
                  </label>
                )}
                <button className="k-blue">Retour au panier</button>
              </form>
            </dialog>
            <div
              className="k-lines"
              tabIndex={0}
              aria-label="Articles du panier"
            >
              {!cart.length && <p>Ajoutez un article pour commencer.</p>}
              {cart.map((i, j) => (
                <article key={i.article_id + '-' + i.quantity_type}>
                  <div className="k-row">
                    <strong>{i.article.name}</strong>
                    <b>{formatCurrency(i.quantity * i.unit_price)}</b>
                  </div>
                  <div className="k-row">
                    <small>
                      {quantity(i.article, i.quantity)} ·{' '}
                      {formatCurrency(i.unit_price)} / {unit(i.article)}
                    </small>
                    <button
                      aria-label={'Diminuer ' + i.article.name}
                      onClick={() => updateQuantity(j, -1)}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      aria-label={'Quantité ' + i.article.name}
                      min="1"
                      max={i.article.current_stock}
                      step="1"
                      value={i.quantity}
                      onChange={(e) => {
                        const value =
                          e.target.value === '' ? '' : Number(e.target.value);
                        if (
                          value === '' ||
                          (Number.isInteger(value) &&
                            value >= 0 &&
                            value <= i.article.current_stock)
                        )
                          setCart((old) =>
                            old.map((line, k) =>
                              k === j ? { ...line, quantity: value } : line,
                            ),
                          );
                      }}
                    />
                    <button
                      aria-label={'Augmenter ' + i.article.name}
                      disabled={i.quantity >= Number(i.article.current_stock)}
                      onClick={() => updateQuantity(j, 1)}
                    >
                      +
                    </button>
                    <button
                      aria-label={'Retirer ' + i.article.name}
                      onClick={() => removeFromCart(j)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <div className="k-pay">
              <div className="k-row">
                <select
                  aria-label="Mode de paiement"
                  value={paymentMethod}
                  onChange={(e) => {
                    setPaymentMethod(e.target.value);
                    setCurrency('CDF');
                    setAmountPaid('');
          setAmountUsd('');
                  }}
                >
                  <option value="CASH">Espèces</option>
                  <option value="CARD">Carte</option>
                  <option value="MOBILE">Mobile Money</option>
                  {!duo && <option value="CREDIT">Crédit</option>}
                  <option value="OTHER">Autre</option>
                </select>
                {(duo ? ['CDF', 'USD', 'MIXED'] : ['CDF','USD']).map((c) => (
                  <button
                    key={c}
                    aria-pressed={c === currency}
                    disabled={
                      c !== 'CDF' && (!usdRate || paymentMethod !== 'CASH')
                    }
                    onClick={() => {
                      if (currency !== c) {
                        setCurrency(c);
                        setAmountPaid('');
          setAmountUsd('');
                      }
                    }}
                  >
                    {c === 'CDF' ? 'FC' : c === 'USD' ? '$ USD' : 'Mixte'}
                  </button>
                ))}
              </div>
              <small>
                {paymentMethod !== 'CASH'
                  ? 'Montant exact requis · hors caisse espèces'
                  : !usdRate
                    ? 'Dollars indisponibles · taux à définir par le propriétaire'
                    : '1 $ = ' +
                      Number(usdRate).toLocaleString('fr-FR', {
                        maximumFractionDigits: 6,
                      }) +
                      ' FC' +
                      (dollars ? ' · ' + formatCurrency(total) : '')}
              </small>
              {mixed && <div className="k-row">
                <label htmlFor="received-usd">Reçu en $</label>
                <input id="received-usd" type="number" min="0" step="0.01" inputMode="decimal"
                  value={amountUsd} onChange={e=>setAmountUsd(e.target.value)} placeholder="0,00"/>
              </div>}
              <div className="k-row">
                <label htmlFor="received">Reçu en {dollars ? '$' : 'FC'}</label>
                <input
                  id="received"
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="0"
                  value={amountPaid}
                  onChange={(e) => setAmountPaid(e.target.value)}
                />
                <button
                  disabled={due <= 0 || (mixed && !mix)}
                  onClick={() => setAmountPaid(String(mixed ? mix.netFc : due))}
                >
                  Exact
                </button>
              </div>
              {mixed && <small>{mix ? 'Part restante en FC : '+formatCurrency(mix.netFc)+' · Rendu uniquement en FC' : 'Saisissez une part en dollars inférieure au total.'}</small>}
              <div className="k-totals" aria-live="polite">
                <div>
                  Total<b>{money(due)}</b>
                </div>
                <div>
                  {missing ? 'Reste à payer' : 'Rendu'}
                  <b>{money(missing || change)}</b>
                </div>
              </div>
              <button
                className="k-blue"
                disabled={
                  !online ||
                  processing ||
                  !!pending ||
                  due <= 0 ||
                  !!missing ||
                  (mixed && !mix?.valid) ||
                  !cart.length ||
                  invalid ||
                  Number(discount) < 0 ||
                  (paymentMethod !== 'CASH' && change > 0.00001)
                }
                onClick={submitSale}
              >
                {processing
                  ? 'Vérification…'
                  : invalid
                    ? 'Quantité à corriger'
                    : Number(discount) < 0 || total < 0
                      ? 'Remise à corriger'
                      : 'Encaisser'}
              </button>
            </div>
          </aside>
        </div>
      )}
    </AuthenticatedLayout>
  );
}

// Prix en centimes FC, taux en millionièmes. Arrondi commercial au centime USD.
function dollarDue(total, rate) {
  const r = BigInt(Math.round(Number(rate) * 1e6));
  const cents = BigInt(Math.round(total * 100));
  return Number((cents * 1000000n + r / 2n) / r) / 100;
}
