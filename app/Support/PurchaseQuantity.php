<?php
namespace App\Support;

use App\Models\Article;
use Illuminate\Validation\ValidationException;

final class PurchaseQuantity
{
    public static function rules(): array
    {
        return [
            'purchase_count'=>'nullable|integer|min:1|max:1000000',
            'purchase_content'=>['nullable','regex:/^\d{1,9}(\.\d{1,3})?$/D'],
            'purchase_unit'=>'nullable|in:pc,pack,g,kg,ml,L,cm,m',
            'purchase_total_cdf'=>['nullable','regex:/^\d{1,13}(\.\d{1,2})?$/D'],
        ];
    }

    /** Return [normalised stock quantity, package audit metadata]. */
    public static function resolve(Article $article, array $data, int $default): array
    {
        $keys=['purchase_count','purchase_content','purchase_unit'];
        $provided=count(array_filter($keys,fn($k)=>isset($data[$k])));
        if ($provided === 0) return [$default,null];
        $reject=static fn($message)=>throw ValidationException::withMessages(['purchase_content'=>$message]);
        if ($provided !== 3) $reject('Indiquez le nombre, le contenu et l’unité du conditionnement.');
        $unit=$data['purchase_unit'];
        $basis=$article->unit_type==='PACK'?'pack':($article->portion_unit??'pc');
        $factor=match($basis) {
            'g'=>['g'=>1,'kg'=>1000], 'ml'=>['ml'=>1,'L'=>1000],
            'cm'=>['cm'=>1,'m'=>100], 'pack'=>['pack'=>1], default=>['pc'=>1],
        };
        if (!isset($factor[$unit])) $reject('Unité incompatible avec cet article.');
        $content=(string)$data['purchase_content'];
        $size=bcmul($content,(string)$factor[$unit],3);
        // An individual package must have a positive whole base-measure quantity.
        if (bccomp($size,'0',3)<=0 || bccomp($size,bcadd($size,'0',0),3)!==0)
            $reject('Le contenu doit être positif et exprimable dans l’unité minimale.');
        $total=bcmul($size,(string)$data['purchase_count'],0);
        $portion=(string)($article->portion_size??1);
        if (bccomp($portion,'0',0)<=0 || bccomp(bcmod($total,$portion,0),'0',0)!==0)
            $reject('Le contenu total doit être divisible exactement par la portion de vente.');
        $qty=bcdiv($total,$portion,0);
        if (bccomp($qty,'1',0)<0 || bccomp($qty,'2147483647',0)>0) $reject('Quantité de stock hors limite.');
        return [(int)$qty, ['count'=>(int)$data['purchase_count'],'content'=>$content,'unit'=>$unit]];
    }
}
