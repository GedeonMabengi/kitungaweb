<?php
// app/Http/Controllers/StockMovementController.php

namespace App\Http\Controllers;

use App\Models\Article;
use App\Models\StockMovement;
use Illuminate\Http\Request;
use Inertia\Inertia;

class StockMovementController extends Controller
{
    public function __construct()
    {
        $this->middleware('permission:stock.movements.view')->only(['index', 'show']);
        $this->middleware('permission:stock.movements.create')->only(['create', 'store']);
    }

    public function index(Request $request)
    {
        $movements = StockMovement::query()
            ->with(['article', 'user'])
            ->when($request->article_id, function ($query, $articleId) {
                $query->forArticle($articleId);
            })
            ->when($request->movement_type, function ($query, $type) {
                $query->ofType($type);
            })
            ->when($request->user_id, function ($query, $userId) {
                $query->where('user_id', $userId);
            })
            ->when($request->start_date && $request->end_date, function ($query) use ($request) {
                $query->betweenDates($request->start_date . ' 00:00:00', $request->end_date . ' 23:59:59');
            })
            ->when($request->search, function ($query, $search) {
                $query->whereHas('article', function ($q) use ($search) {
                    $q->search($search);
                });
            })
            ->latest()
            ->paginate(20)
            ->withQueryString();

        return Inertia::render('Stock/Movements/Index', [
            'movements' => $movements,
            'articles' => Article::active()->get(['id', 'name']),
            'filters' => $request->only(['article_id', 'movement_type', 'user_id', 'start_date', 'end_date', 'search']),
            'movementTypes' => [
                'IN' => 'Entrée',
                'OUT' => 'Sortie',
                'ADJUSTMENT' => 'Ajustement',
                'SALE' => 'Vente',
                'RETURN' => 'Retour',
            ],
        ]);
    }

    public function create()
    {
        return Inertia::render('Stock/Movements/Create', [
            'articles' => Article::active()->get(['id', 'name', 'current_stock', 'unit_type', 'units_per_pack', 'portion_unit','portion_size','bundle_qty']),
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            ...\App\Support\PurchaseQuantity::rules(),
            'article_id' => 'required|integer|exists:articles,id',
            'movement_type' => 'required|in:IN,OUT,ADJUSTMENT',
            'quantity' => 'required|integer|min:0|max:2147483647',
            'quantity_type' => 'required|in:PACK,UNIT',
            'reason' => 'required|string|max:255',
            'reference' => 'nullable|string|max:255',
            'notes' => 'nullable|string',
        ]);

        \App\Support\StockEntry::apply($validated['article_id'], $validated);

        return redirect()->route('stock.movements.index')
            ->with('success', 'Mouvement de stock enregistré avec succès.');
    }

    public function show(StockMovement $movement)
    {
        return Inertia::render('Stock/Movements/Show', [
            'movement' => $movement->load(['article', 'user'])->makeVisible('cost_cdf'),
        ]);
    }
}