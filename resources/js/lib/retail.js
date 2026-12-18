// Quantities remain integer counts of the smallest sellable portion.
export function unit(a) {
    if (a?.unit_type==='PACK') return 'pack de '+a.units_per_pack;
    return a?.portion_unit ? a.portion_size+' '+a.portion_unit : 'pièce';
}
export function quantity(a,n) {
    if (!a?.portion_unit) return n+' '+(a?.unit_type==='PACK'?unit(a):'pc');
    const factor=a.portion_unit==='cm'?100:1000;
    const total=Number(n)*Number(a.portion_size);
    return total>=factor ? (total/factor).toLocaleString('fr-FR',{maximumFractionDigits:3})+' '+({g:'kg',ml:'L',cm:'m'})[a.portion_unit] : total+' '+a.portion_unit;
}
export function stock(a) {
    const n=Number(a.current_stock);
    const group=Number(a.bundle_qty);
    const label=quantity(a,n);
    if(a.portion_unit) return label+' · '+n+' × '+unit(a);
    const boxes = Math.floor(n/group);
    if (!(group>1 && boxes>0)) return label;
    return label+' · '+boxes+(boxes===1?' carton':' cartons')+(n%group?' + '+n%group+' pc':'');
}
