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
        $articles = Article::query()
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
            ->when($request->has('active'), function ($query) use ($request) {
                $query->where('is_active', $request->active);
            })
            ->latest()
            ->paginate(15)
            ->withQueryString();

        return Inertia::render('Articles/Index', [
            'articles' => $articles,
            'categories' => Category::active()->orderBy('name')->get(['id', 'name']),
            'filters' => $request->only(['search', 'category_id', 'stock_status', 'unit_type', 'active']),
        ]);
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
        $validated['current_stock'] = $validated['initial_quantity'];

        DB::transaction(function () use ($validated): void {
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
            'categories' => Category::active()->orderBy('name')->get(['id', 'name']),
        ]);
    }

    public function update(Request $request, Article $article): RedirectResponse
    {
        $organizationId = (int) $request->user()->organization_id;

        $validated = $request->validate([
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
        $article->update($validated);

        return redirect()->route('articles.index')
            ->with('success', 'Article mis à jour avec succès.');
    }

    public function destroy(Article $article): RedirectResponse
    {
        if ($article->saleItems()->exists()) {
            return back()->with('error', 'Impossible de supprimer un article avec un historique de ventes.');
        }

        $article->delete();

        return redirect()->route('articles.index')
            ->with('success', 'Article supprimé avec succès.');
    }

    public function adjustStock(Request $request, Article $article): RedirectResponse
    {
        abort_unless(auth()->user()?->can('stock.adjust'), 403);

        $validated = $request->validate([
            'quantity' => 'required|integer',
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
