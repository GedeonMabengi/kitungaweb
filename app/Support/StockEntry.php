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
            $article->current_stock = $after;
            $article->save();
            StockMovement::create([
                'article_id'=>$article->id, 'user_id'=>auth()->id(), 'movement_type'=>$type,
                'quantity'=>$qty, 'quantity_type'=>$article->unit_type, 'stock_before'=>$before,
                'stock_after'=>$after, 'reason'=>$data['reason'], 'reference'=>$data['reference'] ?? null,
                'notes'=>$data['notes'] ?? null,
            ]);
        }, 3);
    }
}
