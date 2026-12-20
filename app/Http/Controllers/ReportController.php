<?php
// app/Http/Controllers/ReportController.php

namespace App\Http\Controllers;

use App\Http\Requests\ReportFilterRequest;
use App\Models\Article;
use App\Models\CashRegister;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\StockMovement;
use App\Models\User;
use Inertia\Inertia;
use Inertia\Response;

class ReportController extends Controller
{
    public function index(): Response
    {
        $user = auth()->user();
        $reports = array_values(array_filter([
            $this->canAccessSalesReports($user)
                ? [
                    'key' => 'sales',
                    'title' => 'Ventes',
                    'description' => 'Volumes, chiffres journaliers et performances commerciales adaptes au profil connecte.',
                    'href' => route('reports.sales'),
                ]
                : null,
            $this->canAccessStockReports($user)
                ? [
                    'key' => 'stock',
                    'title' => 'Stock',
                    'description' => 'Stocks faibles, peremptions, mouvements et valeur du stock de l organisation.',
                    'href' => route('reports.stock'),
                ]
                : null,
            $this->canAccessCashReports($user)
                ? [
                    'key' => 'cash',
                    'title' => 'Caisse',
                    'description' => 'Ouvertures, flux, ecarts et historique de caisse de la periode choisie.',
                    'href' => route('reports.cash'),
                ]
                : null,
        ]));

        abort_if($reports === [], 403, 'User does not have the right permissions.');

        return Inertia::render('Reports/Index', [
            'availableReports' => $reports,
        ]);
    }

    public function sales(ReportFilterRequest $request): Response
    {
        $user = $request->user();
        abort_unless($this->canAccessSalesReports($user), 403, 'User does not have the right permissions.');

        [$startDate, $endDate] = $this->resolveDateRange($request);

        $salesQuery = Sale::query()
            ->paid()
            ->betweenDates($startDate . ' 00:00:00', $endDate . ' 23:59:59');

        if (! $user->hasRole('admin')) {
            $salesQuery->where('user_id', $user->id);
        }

        $metrics = config('duo.enabled') ? Sale::SETTLEMENTS : 'COUNT(*) as count, SUM(total_amount) as total';
        $salesByDay = (clone $salesQuery)
            ->selectRaw('DATE(created_at) as date, ' . $metrics)
            ->groupBy('date')
            ->orderBy('date')
            ->get();

        $salesByUser = (clone $salesQuery)
            ->with('user:id,name')
            ->selectRaw('user_id, ' . $metrics)
            ->groupBy('user_id')
            ->get();

        $topArticles = SaleItem::query()
            ->join('sales', 'sale_items.sale_id', '=', 'sales.id')
            ->join('articles', 'sale_items.article_id', '=', 'articles.id')
            ->where('sales.organization_id',$user->organization_id)
            ->where('articles.organization_id',$user->organization_id)
            ->whereNull('sales.deleted_at')
            ->where('sales.payment_status', Sale::STATUS_PAID)
            ->whereBetween('sales.created_at', [$startDate . ' 00:00:00', $endDate . ' 23:59:59'])
            ->when(! $user->hasRole('admin'), fn ($query) => $query->where('sales.user_id', $user->id))
            ->selectRaw('articles.id, articles.name, articles.portion_unit, articles.portion_size, articles.unit_type, articles.units_per_pack, SUM(sale_items.quantity) as total_quantity, SUM(sale_items.subtotal) as total_revenue')
            ->groupBy('articles.id','articles.name','articles.portion_unit','articles.portion_size','articles.unit_type','articles.units_per_pack')
            ->orderByDesc('total_revenue')
            ->limit(10)
            ->get();

        $recentSales = (clone $salesQuery)
            ->with('user:id,name', 'items.article:id,name')
            ->latest()
            ->take(10)
            ->get();

        $margin=null;
        if (config('duo.enabled') && $user->isAdmin()) {
            $saleIds=(clone $salesQuery)->select('sales.id','sales.total_amount','sales.tax');
            $costs=\Illuminate\Support\Facades\DB::query()->fromSub($saleIds,'paid_sales')
                ->leftJoin('sale_items as li', function ($join) use ($user) {
                    $join->on('li.sale_id','=','paid_sales.id')->where('li.organization_id',$user->organization_id);
                })
                ->selectRaw('paid_sales.id, paid_sales.total_amount, paid_sales.tax, SUM(li.cost_cdf) AS cost, COUNT(li.id) AS lines, COUNT(li.cost_cdf) AS known')
                ->groupBy('paid_sales.id','paid_sales.total_amount','paid_sales.tax');
            $margin=\Illuminate\Support\Facades\DB::query()->fromSub($costs,'costed')
                ->selectRaw('COUNT(*) AS sales_count, SUM(CASE WHEN lines>0 AND lines=known THEN 1 ELSE 0 END) AS complete_count,
                    SUM(CASE WHEN lines>0 AND lines=known THEN total_amount-tax ELSE 0 END) AS revenue_known,
                    SUM(CASE WHEN lines>0 AND lines=known THEN cost ELSE 0 END) AS cost_known,
                    SUM(CASE WHEN lines>0 AND lines=known THEN total_amount-tax-cost ELSE 0 END) AS gross_margin,
                    SUM(total_amount) AS total_catalogue_cdf')->first();
        }
        return Inertia::render('Reports/Sales', [
            'margin'=>$margin,
            'salesByDay' => $salesByDay,
            'salesByUser' => $salesByUser,
            'topArticles' => $topArticles,
            'recentSales' => $recentSales,
            'totals' => config('duo.enabled') ? (clone $salesQuery)->selectRaw($metrics)->toBase()->first() : [
                'count' => (clone $salesQuery)->count(),
                'amount' => (clone $salesQuery)->sum('total_amount'),
            ],
            'scopeLabel' => $user->hasRole('admin') ? 'Organisation' : 'Mes ventes',
            'filters' => [
                'start_date' => $startDate,
                'end_date' => $endDate,
            ],
        ]);
    }

    public function stock(ReportFilterRequest $request): Response
    {
        $user = $request->user();
        abort_unless($this->canAccessStockReports($user), 403, 'User does not have the right permissions.');

        [$startDate, $endDate] = $this->resolveDateRange($request);

        $lowStockArticles = Article::lowStock()
            ->with('category')
            ->orderBy('current_stock')
            ->get();

        $expiringSoon = Article::expiringSoon()
            ->with('category')
            ->orderBy('expiration_date')
            ->get();

        $expired = Article::expired()
            ->with('category')
            ->orderByDesc('expiration_date')
            ->get();

        $stockValue = Article::query()
            ->selectRaw('SUM(current_stock * price) as total_value')
            ->first()
            ?->total_value ?? 0;

        $movementsSummary = StockMovement::query()
            ->betweenDates($startDate . ' 00:00:00', $endDate . ' 23:59:59')
            ->selectRaw('movement_type, COUNT(*) as count')
            ->groupBy('movement_type')
            ->get();

        $recentMovements = StockMovement::with('article:id,name,portion_unit,portion_size,unit_type,units_per_pack', 'user:id,name')
            ->betweenDates($startDate . ' 00:00:00', $endDate . ' 23:59:59')
            ->latest()
            ->take(10)
            ->get();

        $purchaseValue=config('duo.enabled') && $user->isAdmin() ? Article::query()->where('current_stock','>',0)
            ->selectRaw('COUNT(*) AS stocked, COUNT(stock_cost_cdf) AS known, SUM(stock_cost_cdf) AS cost')->toBase()->first() : null;
        return Inertia::render('Reports/Stock', [
            'purchaseValue'=>$purchaseValue,
            'lowStockArticles' => $lowStockArticles,
            'expiringSoon' => $expiringSoon,
            'expired' => $expired,
            'stockValue' => $stockValue,
            'movementsSummary' => $movementsSummary,
            'recentMovements' => $recentMovements,
            'filters' => [
                'start_date' => $startDate,
                'end_date' => $endDate,
            ],
        ]);
    }

    public function cash(ReportFilterRequest $request): Response
    {
        $user = $request->user();
        abort_unless($this->canAccessCashReports($user), 403, 'User does not have the right permissions.');

        [$startDate, $endDate] = $this->resolveDateRange($request);

        $cashRegistersQuery = CashRegister::query()
            ->whereDate('date', '>=', $startDate)
            ->whereDate('date', '<=', $endDate)
            ->with('user:id,name')
            ->orderByDesc('date');

        if (! $user->hasRole('admin')) {
            $cashRegistersQuery->forUser($user->id);
        }

        $dailySummary = (clone $cashRegistersQuery)->get();

        $totals = [
            'opening' => $dailySummary->sum('opening_balance'),
            'inputs' => $dailySummary->sum('total_input'),
            'outputs' => $dailySummary->sum('total_output'),
            'closing' => $dailySummary->sum('actual_balance'),
            'difference' => $dailySummary->sum('difference'),
        ];

        if (config('duo.enabled')) {
            $totals = [];
            foreach (['opening'=>'opening_balance','inputs'=>'total_input','outputs'=>'total_output',
                'closing'=>'actual_balance','difference'=>'difference','opening_usd'=>'opening_usd',
                'input_usd'=>'input_usd','output_usd'=>'output_usd','actual_usd'=>'actual_usd',
                'difference_usd'=>'difference_usd'] as $label=>$column) {
                $totals[$label] = $dailySummary->reduce(fn($sum,$row) =>
                    bcadd($sum, (string)($row->{$column} ?? 0), 2), '0.00');
            }
        }
        return Inertia::render('Reports/Cash', [
            'dailySummary' => $dailySummary,
            'totals' => $totals,
            'scopeLabel' => $user->hasRole('admin') ? 'Organisation' : 'Ma caisse',
            'filters' => [
                'start_date' => $startDate,
                'end_date' => $endDate,
            ],
        ]);
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function resolveDateRange(ReportFilterRequest $request): array
    {
        $validated = $request->validated();

        return [
            $validated['start_date'] ?? now()->startOfMonth()->toDateString(),
            $validated['end_date'] ?? now()->toDateString(),
        ];
    }

    private function canAccessSalesReports(User $user): bool
    {
        return $user->hasRole('admin') || $user->can('sales.reports');
    }

    private function canAccessStockReports(User $user): bool
    {
        return $user->hasRole('admin') || $user->can('stock.reports');
    }

    private function canAccessCashReports(User $user): bool
    {
        return $user->hasRole('admin') || $user->can('cash.reports');
    }
}
