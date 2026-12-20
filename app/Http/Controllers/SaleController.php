<?php
// app/Http/Controllers/SaleController.php

namespace App\Http\Controllers;

use App\Models\Article;
use App\Support\CheckoutOperation;
use App\Models\CashInput;
use App\Models\Category;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\StockMovement;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class SaleController extends Controller
{
    public function __construct()
    {
        $this->middleware('permission:sales.view')->only(['index', 'show']);
        $this->middleware('permission:sales.create')->only(['create', 'store', 'pos', 'resolve']);
        $this->middleware('permission:sales.edit')->only(['edit', 'update']);
        $this->middleware('permission:sales.delete')->only('destroy');
    }

    public function index(Request $request): Response
    {
        $user = auth()->user();

        $salesQuery = Sale::query()
            ->with(['user', 'items.article']);

        if ((config('duo.enabled') && $user->isSeller()) || ! $user->can('sales.view_all')) {
            $salesQuery->byUser($user->id);
        }

        $sales = $salesQuery
            ->when($request->search, function ($query, $search) {
                $query->where(function ($builder) use ($search) {
                    $builder->where('reference', config('database.default') === 'pgsql' ? 'ilike' : 'like', "%{$search}%")
                        ->orWhere('customer_name', config('database.default') === 'pgsql' ? 'ilike' : 'like', "%{$search}%");
                });
            })
            ->when($request->status, function ($query, $status) {
                $query->byStatus($status);
            })
            ->when($request->user_id, function ($query, $userId) {
                $query->byUser($userId);
            })
            ->when($request->start_date && $request->end_date, function ($query) use ($request) {
                $query->betweenDates(
                    $request->start_date . ' 00:00:00',
                    $request->end_date . ' 23:59:59',
                );
            })
            ->when($request->payment_method, function ($query, $method) {
                $query->where('payment_method', $method);
            })
            ->latest()
            ->paginate(20)
            ->withQueryString();

        return Inertia::render('Sales/Index', [
            'sales' => $sales,
            'filters' => $request->only(['search', 'status', 'user_id', 'start_date', 'end_date', 'payment_method']),
            'canViewAll' => $user->can('sales.view_all'),
        ]);
    }

    public function pos(): Response
    {
        $user = auth()->user();
        $cashRegister = $user->getOpenCashRegister();

        return Inertia::render('Sales/POS', [
            'articles' => Article::active()
                ->where('current_stock', '>', 0)
                ->when(config('duo.enabled'), fn($q) => $q->where(fn($d) => $d->whereNull('expiration_date')
                    ->orWhereDate('expiration_date','>=',today())))
                ->with('category')
                ->get(),
            'categories' => Category::active()->get(['id', 'name']),
            'usdRate'=>$user->organization->usd_rate,
            'cashRegister' => $cashRegister,
            'hasCashRegister' => $cashRegister !== null,
        ]);
    }

    public function resolve(Request $request): RedirectResponse
    {
        abort_unless(config('duo.enabled'),404);
        $id = strtolower($request->validate(['operation_id'=>'required|uuid'])['operation_id']);
        $user = $request->user();
        $sale = DB::transaction(function () use ($id,$user) {
            $ticket = CheckoutOperation::find($user,$id,null);
            if (!$ticket) CheckoutOperation::record($user,$id,null,null);
            return $ticket;
        },3);
        return $sale ? redirect()->route('sales.show',$sale)
            : redirect()->route('sales.pos')->with('success','Aucune vente enregistrée. Tentative bloquée. Vérifiez les espèces avant de recommencer.');
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'operation_id' => config('duo.enabled') ? 'required|uuid' : 'nullable|uuid',
            'register_id' => config('duo.enabled') ? 'required|integer|min:1' : 'nullable|integer',
            'items' => 'required|array|min:1|max:200',
            'items.*.article_id' => 'required|integer|distinct|exists:articles,id',
            'items.*.quantity' => 'required|integer|min:1|max:2147483647',
            'items.*.quantity_type' => 'required|in:PACK,UNIT',
            'items.*.unit_price' => 'required|numeric|min:0',
            'payment_method' => 'required|in:CASH,CARD,MOBILE,CREDIT,OTHER',
            'amount_paid' => 'required|numeric|min:0',
            'currency'=>'sometimes|in:CDF,USD,MIXED',
            'amount_usd'=>'required_if:currency,MIXED|nullable|numeric|min:0',
            'rate'=>['nullable','regex:/^\d{1,9}(\.\d{1,6})?$/D'],
            'discount' => 'nullable|numeric|min:0',
            'customer_name' => 'nullable|string|max:255',
            'customer_phone' => 'nullable|string|max:50',
            'notes' => 'nullable|string',
        ]);

        if (($validated['currency']??'CDF')!=='MIXED' && isset($validated['amount_usd'])) {
            throw \Illuminate\Validation\ValidationException::withMessages(['amount_usd'=>'Sélectionnez le paiement mixte.']);
        }
        $user = auth()->user();
        abort_if(!config('duo.enabled') && ($validated['currency']??'CDF')==='MIXED',422);
        $cashRegister = config('duo.enabled') ? null : $user->getOpenCashRegister();

        if (! $cashRegister && !config('duo.enabled')) {
            return back()->with('error', 'Une caisse doit etre ouverte avant de finaliser une vente.');
        }

        $sale = DB::transaction(function () use ($validated, $user, $cashRegister): Sale {
            if (config('duo.enabled')) {
                $reject = static fn(string $msg) => throw \Illuminate\Validation\ValidationException::withMessages(['vente'=>$msg]);
                $id = strtolower($validated['operation_id']);
                $digest = CheckoutOperation::digest($validated);
                $existing = CheckoutOperation::find($user,$id,$digest);
                if ($existing) return $existing;
                $active = \App\Models\User::whereKey($user->id)->where('organization_id',$user->organization_id)
                    ->where('is_active',true)->sharedLock()->first();
                abort_unless($active,403);
                $cashRegister = \App\Models\CashRegister::where('user_id',$user->id)
                    ->where('organization_id',$user->organization_id)->whereDate('date',today())
                    ->lockForUpdate()->find($validated['register_id']);
                if (!$cashRegister) $reject('Caisse différente ou journée terminée. Actualisez la page.');
                if (!$cashRegister->is_open) {
                    $reject('Caisse fermée. Vérifiez votre caisse.');
                }
                $lines = $validated['items'];
                $ids = array_column($lines,'article_id');
                $products = Article::active()->whereIn('id',$ids)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
                if (count($lines) !== $products->count()) {
                    $reject('Article indisponible ou présent plusieurs fois.');
                }
                $sum = '0.00';
                foreach ($lines as $i=>$line) {
                    $product = $products->get($line['article_id']);
                    if (!$product || $product->unit_type !== $line['quantity_type'] || $product->current_stock < $line['quantity']) {
                        $reject('Vérifiez le stock et le conditionnement des articles.');
                    }
                    if ($product->expiration_date && $product->expiration_date->lt(today())) {
                        $reject('Article périmé : '.$product->name.'. Retirez-le du panier.');
                    }
                    if (!preg_match('/^\d{1,13}(\.\d{1,2})?$/D',(string)$line['unit_price']) ||
                        bccomp((string)$line['unit_price'],(string)$product->price,2)!==0) {
                        $reject('Prix modifié. Actualisez le catalogue.');
                    }
                    $validated['items'][$i]['unit_price'] = $product->price;
                    $sum = bcadd($sum, bcmul((string)$line['quantity'], $product->price, 2), 2);
                }
                $discount = $validated['discount'] ?? 0;
                $mixed = ($validated['currency']??'CDF')==='MIXED';
                $org = \App\Models\Organization::whereKey($user->organization_id)->sharedLock()->firstOrFail();
                $identity = ['name'=>$org->name, ...($org->invoice_identity??[])];
                if ($mixed) {
                    if (!$org->usd_rate || empty($validated['rate']) || bccomp($org->usd_rate,$validated['rate'],6)!==0 ||
                        $validated['payment_method'] !== 'CASH') $reject('Taux absent ou modifié, ou paiement non espèces.');
                    if (!preg_match('/^\d{1,13}(\.\d{1,2})?$/D',(string)$discount)) $reject('Remise invalide.');
                    try {
                        $dollars=\App\Support\MixedCash::calculate(bcsub($sum,(string)$discount,2),(string)$org->usd_rate,
                            (string)$validated['amount_paid'],(string)$validated['amount_usd']);
                    } catch (\DomainException $e) { $reject($e->getMessage()); }
                    $changeCdf=$dollars['change_cdf'];
                    unset($dollars['change_cdf']);
                    $due=$dollars['net_usd'];
                }
                if (($validated['currency']??'CDF')==='USD') {
                    $rate=DB::table('organizations')->where('id',$user->organization_id)->sharedLock()->value('usd_rate');
                    if (!$rate || empty($validated['rate']) || bccomp($rate,$validated['rate'],6)!==0 ||
                        $validated['payment_method']!=='CASH') $reject('Taux absent ou modifié. Actualisez la page.');
                    if (!preg_match('/^\d{1,13}(\.\d{1,2})?$/D',(string)$discount) ||
                        !preg_match('/^\d{1,13}(\.\d{1,2})?$/D',(string)$validated['amount_paid'])) $reject('Montant invalide.');
                    $net=bcsub($sum,(string)$discount,2);
                    $due=bcadd(bcdiv($net,$rate,3),'0.005',2);
                    $paid=(string)$validated['amount_paid'];
                    if(bccomp($due,'0',2)<=0 || bccomp($paid,$due,2)<0) $reject('Montant en dollars insuffisant ou nul.');
                    $dollars=['usd_rate'=>$rate,'paid_usd'=>$paid,'net_usd'=>$due,'change_usd'=>bcsub($paid,$due,2)];
                    $validated['amount_paid']=$net;
                }
                if (!preg_match('/^\d{1,13}(\.\d{1,2})?$/D',(string)$discount) ||
                    ($user->isSeller() && bccomp((string)$discount,'0',2)!==0) || bccomp((string)$discount,$sum,2)>=0 ||
                    !preg_match('/^\d{1,13}(\.\d{1,2})?$/D',(string)$validated['amount_paid']) ||
                    (!$mixed && bccomp((string)$validated['amount_paid'],bcsub($sum,(string)$discount,2),2)<0) ||
                    $validated['payment_method']==='CREDIT') {
                    $reject('Vérifiez la remise et encaissez le montant total.');
                }
                if ($validated['payment_method'] !== 'CASH' &&
                    bccomp((string)$validated['amount_paid'],bcsub($sum,(string)$discount,2),2)!==0) {
                    $reject('Hors espèces, saisissez le montant exact.');
                }
                if (bccomp($sum,'9999999999999.99',2)>0) $reject('Total hors limite.');
            }
            $sale = Sale::create([
                'subtotal' => 0,
                'total_amount' => 0,
                'user_id' => $user->id,
                'cash_register_id' => $cashRegister->id,
                'discount' => $validated['discount'] ?? 0,
                'payment_method' => $validated['payment_method'],
                'payment_status' => Sale::STATUS_PAID,
                'amount_paid' => $validated['amount_paid'],
                'customer_name' => $validated['customer_name'] ?? null,
                'customer_phone' => $validated['customer_phone'] ?? null,
                'notes' => $validated['notes'] ?? null,
            ]);

            $subtotal = 0;

            foreach ($validated['items'] as $item) {
                $article = config('duo.enabled')?$products->get($item['article_id']):Article::findOrFail($item['article_id']);
                $itemSubtotal = config('duo.enabled')
                    ? bcmul((string)$item['quantity'], (string)$item['unit_price'], 2)
                    : $item['quantity'] * $item['unit_price'];
                $subtotal += $itemSubtotal;
                $cost=config('duo.enabled')?\App\Support\StockCost::take((int)$article->current_stock,$article->stock_cost_cdf,(int)$item['quantity']):null;

                SaleItem::create([
                    ...(config('duo.enabled') ? ['sold_name'=>$article->name,'cost_cdf'=>$cost] : []),
                    'sale_id' => $sale->id,
                    'article_id' => $item['article_id'],
                    'quantity' => $item['quantity'],
                    'quantity_type' => $item['quantity_type'],
                    'unit_price' => $item['unit_price'],
                    'subtotal' => $itemSubtotal,
                ]);

                $stockBefore = $article->current_stock;
                $stockDeduction = $item['quantity'];

                if ($article->isPack() && $item['quantity_type'] === 'UNIT') {
                    $stockDeduction = $item['quantity'] / $article->units_per_pack;
                }

                if (config('duo.enabled')) {
                    $article->current_stock=$stockBefore-$stockDeduction;
                    $article->stock_cost_cdf=\App\Support\StockCost::remaining((int)$article->current_stock,$article->stock_cost_cdf,$cost);
                    $article->save();
                } else {
                    $article->decrement('current_stock', $stockDeduction);
                }

                StockMovement::create([
                    'article_id' => $article->id,
                    'user_id' => $user->id,
                    'movement_type' => StockMovement::TYPE_SALE,
                    'quantity' => $item['quantity'],
                    'quantity_type' => $item['quantity_type'],
                    'stock_before' => $stockBefore,
                    'stock_after' => config('duo.enabled')?$article->current_stock:$article->fresh()->current_stock,
                    'reason' => 'Vente',
                    'cost_cdf'=>$cost,
                    'reference' => $sale->reference,
                ]);
            }

            if (config('duo.enabled')) {
                $subtotal = $sum;
                $netTotal = bcsub($sum, (string)$discount, 2);
            } else {
                $netTotal = $subtotal - ($validated['discount'] ?? 0);
            }

            $sale->update([
                'subtotal' => $subtotal,
                'total_amount' => $netTotal,
                'change_amount' => config('duo.enabled')
                    ? ($changeCdf ?? bcsub((string)$validated['amount_paid'], $netTotal, 2))
                    : max(0, $validated['amount_paid'] - $netTotal),
            ]);

            if (config('duo.enabled')) CheckoutOperation::record($user,$id,$sale,$digest);
            if(isset($dollars)) $sale->forceFill($dollars)->save();
            if(isset($identity)) $sale->forceFill(['invoice_identity'=>$identity])->save();
            if (config('duo.enabled') && $sale->payment_method !== 'CASH') {
                return $sale;
            }
            if (config('duo.enabled')) {
                $netFc = $dollars['net_cdf'] ?? (isset($dollars) ? '0.00' : $netTotal);
                $netUsd = $dollars['net_usd'] ?? '0.00';
                $cashRegister->assertMovement($netFc,$netUsd,true);
            }
            CashInput::create([
                'cash_register_id' => $cashRegister->id,
                'sale_id' => $sale->id,
                'user_id' => $user->id,
                'amount' => $netFc ?? $sale->total_amount,
                ...(isset($dollars)?['amount_usd'=>$due]:[]),
                'source' => CashInput::SOURCE_SALE,
                'reference' => $sale->reference,
            ]);

            return $sale;
        },3);

        return redirect()->route('sales.show', $sale)
            ->with('success', $sale->is_cancelled ? 'Ticket déjà annulé. Aucun nouvel encaissement.' : 'Vente enregistrée.');
    }

    public function show(Sale $sale): Response
    {
        $this->authorizeView($sale);

        if (auth()->user()->isAdmin()) $sale->makeVisible(['cancelled_by','cancellation_reason']);
        return Inertia::render('Sales/Show', [
            'sale' => $sale->load(['user', 'items.article', 'cashRegister']),
        ]);
    }

    public function cancel(Request $request, Sale $sale): RedirectResponse
    {
        abort_unless(auth()->user()?->can('sales.edit'), 403);

        if ($sale->is_cancelled) {
            return back()->with('error', 'Cette vente est deja annulee.');
        }

        if (config('duo.enabled')) {
            $reason = $request->validate(['reason'=>'required|string|min:3|max:255'])['reason'];
            return DB::transaction(function () use ($sale,$reason) {
                $register = \App\Models\CashRegister::lockForUpdate()->findOrFail($sale->cash_register_id);
                $locked = Sale::lockForUpdate()->findOrFail($sale->id);
                if (!$register->is_open || $locked->is_cancelled) {
                    return back()->with('error', 'Caisse clôturée ou vente déjà annulée.');
                }
                $ids = $locked->items()->pluck('article_id')->unique();
                $products = Article::whereIn('id',$ids)->orderBy('id')->lockForUpdate()->get();
                abort_unless($products->count()===$ids->count(),409);
                $locked->load('items.article');
                foreach ($locked->items as $item) {
                    if ((int)$products->firstWhere('id',$item->article_id)->current_stock + $item->getStockQuantity() > 2147483647)
                        return back()->with('error','Annulation impossible : stock maximal dépassé.');
                }
                $locked->forceFill(['cancelled_by'=>auth()->id(),'cancelled_at'=>now(),'cancellation_reason'=>$reason]);
                $input = CashInput::where('sale_id',$locked->id)->where('source', CashInput::SOURCE_SALE)->first();
                if (!$input && $locked->payment_method !== 'CASH') {
                    $locked->cancel();
                    return back()->with('success','Vente annulée. Traitez le remboursement auprès du prestataire.');
                }
                if (!$input) return back()->with('error','Écriture de caisse introuvable.');
                if (bccomp((string)$input->amount_usd,(string)$register->balance_usd,2)>0 ||
                    bccomp($input->amount,$register->expected_balance,2)>0) return back()->with('error','Solde insuffisant pour rembourser.');
                $register->assertMovement((string)$input->amount,(string)$input->amount_usd,false);
                $locked->cancel();
                \App\Models\CashOutput::create(['cash_register_id'=>$register->id,'user_id'=>auth()->id(),
                    'amount'=>$input->amount,'amount_usd'=>$input->amount_usd,'reason'=>$reason,'reference'=>$locked->reference]);
                $register->recalculate();
                return back()->with('success', 'Vente annulée et caisse ajustée.');
            },3);
        }
        $sale->cancel();

        return back()->with('success', 'Vente annulee avec succes.');
    }

    private function authorizeView(Sale $sale): void
    {
        $user = auth()->user();

        if (((config('duo.enabled') && $user->isSeller()) || ! $user->can('sales.view_all')) && $sale->user_id !== $user->id) {
            abort(403, 'Vous n etes pas autorise a voir cette vente.');
        }
    }
}
