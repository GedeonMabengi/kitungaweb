<?php
namespace App\Support;

/** Total stock value, not rounded unit price. All arithmetic uses decimal strings. */
final class StockCost
{
    public const SCALE = 8;

    public static function receipt(int $before, ?string $old, ?string $added): ?string
    {
        if ($added === null || ($before > 0 && $old === null)) return null;
        return bcadd($before === 0 ? '0' : $old, $added, self::SCALE);
    }

    public static function take(int $before, ?string $old, int $qty): ?string
    {
        if ($before <= 0 || $qty < 0 || $qty > $before) throw new \LogicException('Quantité hors stock');
        if ($old === null) return null;
        if ($qty === $before) return $old;
        return bcdiv(bcmul($old, (string)$qty, self::SCALE), (string)$before, self::SCALE);
    }

    public static function remaining(int $after, ?string $old, ?string $removed): ?string
    {
        if ($after === 0) return null;
        return $old === null || $removed === null ? null : bcsub($old,$removed,self::SCALE);
    }
}
