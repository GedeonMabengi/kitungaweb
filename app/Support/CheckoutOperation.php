<?php
namespace App\Support;

use App\Models\Sale;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class CheckoutOperation
{
    // Both submission and recovery take the same PostgreSQL transaction lock.
    public static function find(User $user, string $id, ?string $digest): ?Sale
    {
        if (DB::transactionLevel() < 1) throw new \LogicException('Transaction requise');
        DB::select('select pg_advisory_xact_lock(hashtextextended(?, 0))', [$id]);
        $op = DB::table('checkout_operations')->where('operation_id', $id)->first();
        if (!$op) return null;
        abort_unless((int)$op->organization_id === (int)$user->organization_id &&
            (int)$op->user_id === (int)$user->id, 403);
        if (!$op->sale_id) {
            if ($digest === null) return null;
            throw ValidationException::withMessages(['vente'=>'Tentative déjà écartée. Vérifiez votre panier.']);
        }
        if ($digest !== null && !hash_equals($op->digest, $digest)) {
            throw ValidationException::withMessages(['operation_id'=>'Cette référence correspond à un autre panier. Vérifiez le ticket.']);
        }
        return Sale::where('organization_id',$user->organization_id)->where('user_id',$user->id)->findOrFail($op->sale_id);
    }

    public static function record(User $user, string $id, ?Sale $sale, ?string $digest): void
    {
        $row = ['operation_id'=>$id,'user_id'=>$user->id,'organization_id'=>$user->organization_id,
            'sale_id'=>$sale?->id,'digest'=>$digest];
        if ($sale) DB::table('checkout_operations')->insert($row);
        else DB::table('checkout_operations')->insertOrIgnore($row);
    }

    public static function digest(array $data): string
    {
        unset($data['operation_id']);
        foreach ($data['items'] as &$item) ksort($item);
        unset($item);
        ksort($data);
        return hash('sha256',json_encode($data, JSON_THROW_ON_ERROR));
    }
}
