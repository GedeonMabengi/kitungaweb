<?php
namespace App\Support;

use App\Models\Article;
use App\Models\StockMovement;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class StockEntry
{
    public static function apply(int $id, array $data): void
    {
        DB::transaction(function () use ($id, $data) {
            $article = Article::active()->lockForUpdate()->findOrFail($id);
            $before = (int) $article->current_stock;
            $qty = (int) $data['quantity'];
            $type = $data['movement_type'];
            $cost=$data['purchase_total_cdf']??null;
            [$qty,$packages]=PurchaseQuantity::resolve($article,$data,$qty);
            if ($type !== 'IN' && ($cost !== null || $packages !== null))
                throw ValidationException::withMessages(['purchase_total_cdf'=>'Réservé aux entrées de stock.']);
            if ($data['quantity_type'] !== $article->unit_type) {
                throw ValidationException::withMessages(['quantity_type'=>'Utilisez le conditionnement de cet article.']);
            }
            if ($qty < ($type === 'ADJUSTMENT' ? 0 : 1) || $qty > 2147483647) {
                throw ValidationException::withMessages(['quantity'=>'Quantité invalide.']);
            }
            $after = match ($type) {
                'IN' => $before + $qty, 'OUT' => $before - $qty, 'ADJUSTMENT' => $qty,
            };
            if ($after < 0 || $after > 2147483647) {
                throw ValidationException::withMessages(['quantity'=>"Stock disponible de $before. Vérifiez la quantité."]);
            }
            $old=$article->stock_cost_cdf;
            $delta=$after-$before;
            $movementCost=null;
            if ($delta>0) {
                // An adjustment is not a documented purchase.
                $movementCost=$type==='IN'?$cost:null;
                $article->stock_cost_cdf=StockCost::receipt($before,$old,$movementCost);
            } elseif ($delta<0) {
                $movementCost=StockCost::take($before,$old,-$delta);
                $article->stock_cost_cdf=StockCost::remaining($after,$old,$movementCost);
            }
            $article->current_stock = $after;
            $article->save();
            StockMovement::create([
                'article_id'=>$article->id, 'user_id'=>auth()->id(), 'movement_type'=>$type,
                'quantity'=>$qty, 'quantity_type'=>$article->unit_type, 'stock_before'=>$before,
                'stock_after'=>$after, 'reason'=>$data['reason'], 'reference'=>$data['reference'] ?? null,
                'notes'=>$data['notes'] ?? null, 'cost_cdf'=>$movementCost,'purchase_packages'=>$packages,
            ]);
        }, 3);
    }
}
