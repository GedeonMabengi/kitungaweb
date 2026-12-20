<?php
namespace App\Support;

use ZipArchive;

/** Minimal styled OOXML workbook: no formulas, price/stock typed numeric, all text inline. */
final class CatalogWorkbook
{
    private static function escape(string $text): string
    {
        $text=preg_replace('/[^\x{9}\x{A}\x{D}\x{20}-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u','',$text)??'';
        return htmlspecialchars($text,ENT_XML1|ENT_QUOTES|ENT_SUBSTITUTE,'UTF-8');
    }

    private static function row(int $n,array $values,array $numeric=[],bool $header=false): string
    {
        $xml='<row r="'.$n.'"'.($header?' ht="25" customHeight="1"':'').'>';
        foreach ($values as $i=>$value) {
            $ref=chr(65+$i).$n;
            $style=$header?1:(in_array($i,$numeric,true)?($i===4?2:3):3);
            if (!$header && in_array($i,$numeric,true) && preg_match('/^-?\d+(\.\d+)?$/D',(string)$value)) {
                $xml.='<c r="'.$ref.'" s="'.$style.'"><v>'.$value.'</v></c>';
            } else {
                $xml.='<c r="'.$ref.'" s="'.$style.'" t="inlineStr"><is><t xml:space="preserve">'.self::escape((string)$value).'</t></is></c>';
            }
        }
        return $xml.'</row>';
    }

    public static function create(iterable $articles): string
    {
        $path=tempnam(sys_get_temp_dir(),'kit-xlsx-');
        if ($path===false) throw new \RuntimeException('Export indisponible.');
        $zip=new ZipArchive;
        $opened=false;
        try {
            if ($zip->open($path,ZipArchive::OVERWRITE)!==true) throw new \RuntimeException('Export indisponible.');
            $opened=true;
            $root='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
            $rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
            $pack='http://schemas.openxmlformats.org/package/2006/relationships';
            $types='http://schemas.openxmlformats.org/package/2006/content-types';
            $decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
            $files=[
                '[Content_Types].xml'=>'<Types xmlns="'.$types.'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
                '_rels/.rels'=>'<Relationships xmlns="'.$pack.'"><Relationship Id="rId1" Type="'.$rel.'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
                'xl/workbook.xml'=>'<workbook xmlns="'.$root.'" xmlns:r="'.$rel.'"><sheets><sheet name="Catalogue" sheetId="1" r:id="rId1"/></sheets></workbook>',
                'xl/_rels/workbook.xml.rels'=>'<Relationships xmlns="'.$pack.'"><Relationship Id="rId1" Type="'.$rel.'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'.$rel.'/styles" Target="styles.xml"/></Relationships>',
                'xl/styles.xml'=>'<styleSheet xmlns="'.$root.'"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;FC&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF142443"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFE2E8F0"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
            ];
            $rows=self::row(1,['Article','Référence','Code-barres','Catégorie','Prix vente (FC)','Unité de vente','Stock (unités)','Conditionnement','Péremption','État'],[],true);
            $n=1;
            foreach($articles as $a) {
                $basis=$a->unit_type==='PACK'?'Pack de '.$a->units_per_pack:($a->portion_unit?$a->portion_size.' '.$a->portion_unit:'Pièce');
                $status=!$a->is_active?'Inactif':($a->is_expired?'Périmé':($a->current_stock<=0?'Rupture':($a->is_low_stock?'Stock faible':'Disponible')));
                $rows.=self::row(++$n,[$a->name,$a->sku,$a->barcode,$a->category?->name,
                    $a->price,$basis,$a->current_stock,$a->bundle_qty?'Carton de '.$a->bundle_qty:'',
                    $a->expiration_date?->toDateString(),$status],[4,6]);
            }
            $widths=[36,19,20,24,20,18,17,22,16,18];
            $cols='';
            foreach($widths as $i=>$width) $cols.='<col min="'.($i+1).'" max="'.($i+1).'" width="'.$width.'" customWidth="1"/>';
            $files['xl/worksheets/sheet1.xml']='<worksheet xmlns="'.$root.'"><dimension ref="A1:J'.$n.'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="17"/><cols>'.$cols.'</cols><sheetData>'.$rows.'</sheetData><autoFilter ref="A1:J'.$n.'"/></worksheet>';
            foreach($files as $name=>$xml) if (!$zip->addFromString($name,$decl.$xml)) throw new \RuntimeException('Export incomplet.');
            $closed=$zip->close();
            $opened=false;
            if (!$closed) throw new \RuntimeException('Export incomplet.');
            return $path;
        } catch (\Throwable $e) {
            if ($opened) { try { $zip->close(); } catch (\Throwable) {} }
            @unlink($path);
            throw $e;
        }
    }
}
