<?php
namespace App\Support;

final class MixedCash
{
    public static function calculate(string $total, string $rate, string $cdf, string $usd): array
    {
        foreach ([$total,$cdf,$usd] as $amount) {
            if (!preg_match('/^\d{1,13}(\.\d{1,2})?$/D',$amount)) throw new \DomainException('Montant invalide.');
        }
        if (!preg_match('/^\d{1,9}(\.\d{1,6})?$/D',$rate) || bccomp($rate,'1',6)<0)
            throw new \DomainException('Taux invalide.');
        if (bccomp($cdf,'0',2)<=0 || bccomp($usd,'0',2)<=0)
            throw new \DomainException('Saisissez les deux montants reçus.');
        // The USD portion is valued once, at the saved rate, rounded half-up to a FC cent.
        $value=bcadd(bcmul($usd,$rate,8),'0.005',2);
        $net=bcsub($total,$value,2);
        if (bccomp($net,'0',2)<=0) throw new \DomainException('La part en dollars doit être inférieure au total. Sinon choisissez le mode dollars.');
        if (bccomp($cdf,$net,2)<0) throw new \DomainException('Montant reçu insuffisant.');
        return ['net_cdf'=>$net,'net_usd'=>bcadd($usd,'0',2),'paid_usd'=>bcadd($usd,'0',2),
                'change_usd'=>'0.00','usd_rate'=>$rate,'change_cdf'=>bcsub($cdf,$net,2)];
    }
}
