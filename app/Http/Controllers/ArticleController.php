<?php
// app/Http/Controllers/ArticleController.php

namespace App\Http\Controllers;

use App\Models\Article;
use App\Models\Category;
use App\Models\StockMovement;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class ArticleController extends Controller
{
    public function __construct()
    {
        $this->middleware('permission:articles.view')->only(['index', 'show']);
        $this->middleware('permission:articles.create')->only(['create', 'store']);
        $this->middleware('permission:articles.edit')->only(['edit', 'update']);
        $this->middleware('permission:articles.delete')->only('destroy');
    }

    public function index(Request $request): Response
    {
        if (config('duo.enabled') && $request->user()->isSeller()) {
            return Inertia::render('Sales/Stock', [
                'articles' => Article::active()->orderBy('name')->get([
                    'id','name','sku','barcode','price','current_stock','unit_type','portion_unit','portion_size','bundle_qty','units_per_pack'
                ]),
            ]);
        }
        $this->validateFilters($request);
        $articles=$this->catalogQuery($request)->latest()->paginate(15)->withQueryString();

        return Inertia::render('Articles/Index', [
            'articles' => $articles,
            'categories' => Category::active()->orderBy('name')->get(['id', 'name']),
            'filters' => $request->only(['search', 'category_id', 'stock_status', 'unit_type', 'active']),
        ]);
    }

    private function validateFilters(Request $request): void
    {
        $request->validate([
            'search'=>'nullable|string|max:255','category_id'=>'nullable|integer|min:1',
            'stock_status'=>'nullable|in:low,out,ok','unit_type'=>'nullable|in:UNIT,PACK',
            'active'=>'nullable|boolean',
        ]);
    }

    private function catalogQuery(Request $request): \Illuminate\Database\Eloquent\Builder
    {
        return Article::query()
            ->with('category')
            ->when($request->search, function ($query, $search) {
                $query->search($search);
            })
            ->when($request->category_id, function ($query, $categoryId) {
                $query->where('category_id', $categoryId);
            })
            ->when($request->stock_status, function ($query, $status) {
                match ($status) {
                    'low' => $query->lowStock(),
                    'out' => $query->where('current_stock', '<=', 0),
                    'ok' => $query->whereColumn('current_stock', '>', 'alert_threshold'),
                    default => $query,
                };
            })
            ->when($request->unit_type, function ($query, $type) {
                $query->where('unit_type', $type);
            })
            ->when($request->filled('active'), function ($query) use ($request) {
                $query->where('is_active', $request->active);
            });
    }

    public function export(Request $request): \Symfony\Component\HttpFoundation\BinaryFileResponse
    {
        abort_unless($request->user()->isAdmin(),403);
        $this->validateFilters($request);
        $articles=$this->catalogQuery($request)->orderBy('name')->orderBy('id')->limit(5001)->get();
        abort_if($articles->count()>5000,422,'Limitez le catalogue à 5 000 références avec les filtres.');
        $path=\App\Support\CatalogWorkbook::create($articles);
        return response()->download($path,'kitunga-catalogue-'.today()->format('Ymd').'.xlsx',[
            'Content-Type'=>'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Cache-Control'=>'private, no-store',
        ])->deleteFileAfterSend(true);
    }

    public function create(): Response
    {
        return Inertia::render('Articles/Create', [
            'categories' => Category::active()->orderBy('name')->get(['id', 'name']),
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $organizationId = (int) $request->user()->organization_id;

        $validated = $request->validate([
            ...\App\Support\PurchaseQuantity::rules(),
            'name' => 'required|string|max:255',
            'category_id' => [
                'nullable',
                Rule::exists('categories', 'id')->where('organization_id', $organizationId),
            ],
            'description' => 'nullable|string',
            'price' => ['required', 'numeric', 'regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'cost_price' => ['nullable', 'numeric', 'regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'unit_type' => 'required|in:PACK,UNIT',
            'units_per_pack' => 'required_if:unit_type,PACK|nullable|integer|min:1|max:1000000',
            'portion_unit' => 'nullable|in:g,ml,cm',
            'portion_size' => 'required_with:portion_unit|nullable|integer|min:1|max:1000000',
            'bundle_qty' => 'nullable|integer|min:2|max:1000000',
            'unit_price' => ['nullable', 'numeric', 'regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'initial_quantity' => 'required|integer|min:0|max:2147483647',
            'alert_threshold' => 'required|integer|min:0|max:2147483647',
            'expiration_date' => 'nullable|date|after:today',
            'image' => 'prohibited',
            'is_active' => 'boolean',
            'allow_unit_sale' => 'boolean',
            'barcode' => 'nullable|string|max:255|unique:articles',
        ]);

        if ($validated['unit_type']==='PACK' && (isset($validated['portion_unit']) || isset($validated['bundle_qty']))) {
            throw \Illuminate\Validation\ValidationException::withMessages(['unit_type'=>'Un pack fermé ne se vend pas au détail.']);
        }
        if (isset($validated['portion_unit'],$validated['bundle_qty'])) {
            throw \Illuminate\Validation\ValidationException::withMessages(['bundle_qty'=>'Le carton est réservé aux pièces.']);
        }
        if (!isset($validated['portion_unit'])) $validated['portion_size']=null;
        if ($validated['unit_type']==='UNIT') $validated['units_per_pack']=null;
        $validated['allow_unit_sale']=false;
        $validated['unit_price']=null;
        [$quantity,$packages]=\App\Support\PurchaseQuantity::resolve(new Article($validated),$validated,(int)$validated['initial_quantity']);
        $total=$validated['purchase_total_cdf']??null;
        if ($total !== null && ($quantity===0 || isset($validated['cost_price']))) {
            throw \Illuminate\Validation\ValidationException::withMessages(['purchase_total_cdf'=>'Indiquez un stock positif et une seule base de coût : total ou prix par unité.']);
        }
        $cost=$quantity===0?null:($total ?? (isset($validated['cost_price']) ? bcmul((string)$validated['cost_price'],(string)$quantity,8) : null));
        $validated['initial_quantity']=$validated['current_stock']=$quantity;
        $validated['stock_cost_cdf']=$cost;
        foreach (['purchase_count','purchase_content','purchase_unit','purchase_total_cdf'] as $key) unset($validated[$key]);

        DB::transaction(function () use ($validated,$packages,$cost): void {
            $article = Article::create($validated);

            if ($validated['initial_quantity'] > 0) {
                StockMovement::create([
                    'article_id' => $article->id,
                    'user_id' => auth()->id(),
                    'movement_type' => StockMovement::TYPE_IN,
                    'quantity' => $validated['initial_quantity'],
                    'quantity_type' => $validated['unit_type'],
                    'stock_before' => 0,
                    'stock_after' => $validated['initial_quantity'],
                    'reason' => 'Stock initial',
                    'cost_cdf'=>$cost,'purchase_packages'=>$packages,
                ]);
            }
        });

        return redirect()->route('articles.index')
            ->with('success', 'Article créé avec succès.');
    }

    public function show(Article $article): Response
    {
        return Inertia::render('Articles/Show', [
            'article' => $article->load('category'),
            'movements' => $article->stockMovements()
                ->with('user')
                ->latest()
                ->take(20)
                ->get(),
            'salesStats' => [
                'total_sold' => $article->saleItems()->whereHas('sale', fn($q) => $q->paid())->sum('quantity'),
                'total_revenue' => $article->saleItems()->whereHas('sale', fn($q) => $q->paid())->sum('subtotal'),
            ],
        ]);
    }

    public function edit(Article $article): Response
    {
        return Inertia::render('Articles/Edit', [
            'article' => $article,
            'canRevalue'=>auth()->user()->isOrganizationOwner(),
            'categories' => Category::active()->orderBy('name')->get(['id', 'name']),
        ]);
    }

    public function update(Request $request, Article $article): RedirectResponse
    {
        $organizationId = (int) $request->user()->organization_id;

        $validated = $request->validate([
            'revalue_stock_cdf'=>['nullable','regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'revalue_reason'=>'required_with:revalue_stock_cdf|nullable|string|min:3|max:255',
            'revalue_stock_count'=>'required_with:revalue_stock_cdf|nullable|integer|min:0|max:2147483647',
            'name' => 'required|string|max:255',
            'category_id' => [
                'nullable',
                Rule::exists('categories', 'id')->where('organization_id', $organizationId),
            ],
            'description' => 'nullable|string',
            'price' => ['required', 'numeric', 'regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'cost_price' => ['nullable', 'numeric', 'regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'unit_type' => 'required|in:PACK,UNIT',
            'units_per_pack' => 'required_if:unit_type,PACK|nullable|integer|min:1|max:1000000',
            'portion_unit' => 'nullable|in:g,ml,cm',
            'portion_size' => 'required_with:portion_unit|nullable|integer|min:1|max:1000000',
            'bundle_qty' => 'nullable|integer|min:2|max:1000000',
            'unit_price' => ['nullable', 'numeric', 'regex:/^\d{1,13}(\.\d{1,2})?$/D'],
            'alert_threshold' => 'required|integer|min:0|max:2147483647',
            'expiration_date' => 'nullable|date',
            'image' => 'prohibited',
            'is_active' => 'boolean',
            'allow_unit_sale' => 'boolean',
            'barcode' => 'nullable|string|max:255|unique:articles,barcode,' . $article->id,
        ]);

        foreach (['unit_type','portion_unit','portion_size','units_per_pack'] as $key) {
            if (array_key_exists($key,$validated) && (string)$validated[$key] !== (string)$article->{$key}) {
                throw \Illuminate\Validation\ValidationException::withMessages(['unit_type'=>'Unité de stock protégée. Créez une nouvelle référence.']);
            }
        }
        if ($article->unit_type==='PACK' || $article->portion_unit) unset($validated['bundle_qty']);
        unset($validated['unit_price'],$validated['allow_unit_sale']);
        $revalue=$validated['revalue_stock_cdf']??null;
        $reason=$validated['revalue_reason']??null;
        $count=$validated['revalue_stock_count']??null;
        unset($validated['revalue_stock_cdf'],$validated['revalue_reason'],$validated['revalue_stock_count']);
        if ($revalue !== null) abort_unless($request->user()->isOrganizationOwner(),403);
        DB::transaction(function () use ($article,$validated,$revalue,$reason,$count) {
            $locked=Article::lockForUpdate()->findOrFail($article->id);
            if ($revalue !== null) {
                if ((int)$locked->current_stock !== (int)$count) throw \Illuminate\Validation\ValidationException::withMessages(['revalue_stock_cdf'=>'Le stock a changé. Actualisez la fiche avant de valoriser.']);
                if ($locked->current_stock<=0) throw \Illuminate\Validation\ValidationException::withMessages(['revalue_stock_cdf'=>'Aucun stock à valoriser.']);
                $old=$locked->stock_cost_cdf;
                $locked->stock_cost_cdf=$revalue;
                StockMovement::create([
                    'article_id'=>$locked->id,'user_id'=>auth()->id(),'movement_type'=>StockMovement::TYPE_ADJUSTMENT,
                    'quantity'=>$locked->current_stock,'quantity_type'=>$locked->unit_type,'stock_before'=>$locked->current_stock,
                    'stock_after'=>$locked->current_stock,'reason'=>'Valorisation du stock','notes'=>$reason,
                    'cost_cdf'=>$revalue,'purchase_packages'=>['revaluation'=>true,'previous_cost_cdf'=>$old],
                ]);
            }
            $locked->fill($validated)->save();
        },3);

        return redirect()->route('articles.index')
            ->with('success', 'Article mis à jour avec succès.');
    }

    public function destroy(Article $article): RedirectResponse
    {
        $deleted=DB::transaction(function () use ($article) {
            $locked=Article::lockForUpdate()->findOrFail($article->id);
            if ($locked->current_stock>0 || $locked->saleItems()->exists() || $locked->stockMovements()->exists()) return false;
            $locked->delete();
            return true;
        },3);
        if (!$deleted) return back()->with('error','Article avec stock ou historique : désactivez-le plutôt que le supprimer.');

        return redirect()->route('articles.index')
            ->with('success', 'Article supprimé avec succès.');
    }

    public function adjustStock(Request $request, Article $article): RedirectResponse
    {
        abort_unless(auth()->user()?->can('stock.adjust'), 403);

        $validated = $request->validate([
            ...\App\Support\PurchaseQuantity::rules(),
            'quantity' => 'required|integer|min:0|max:2147483647',
            'quantity_type' => 'required|in:PACK,UNIT',
            'movement_type' => 'required|in:IN,OUT,ADJUSTMENT',
            'reason' => 'required|string|max:255',
            'reference' => 'nullable|string|max:255',
            'notes' => 'nullable|string',
        ]);

        \App\Support\StockEntry::apply($article->id, $validated);

        return back()->with('success', 'Stock ajusté avec succès.');
    }
}
