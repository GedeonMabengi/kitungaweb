import { usd } from '@/components/Dollars';
export const cashStatus=s=>({OPEN:'Ouverte',CLOSED:'Clôturée'})[s]??s;
export const sourceLabel=s=>({SALE:'Vente',DEPOSIT:'Dépôt',REFUND:'Remboursement',OTHER:'Autre'})[s]??s;
export function localDate(value){
    if(!value) return '—';
    if(/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split('-').reverse().join('/');
    return new Date(value).toLocaleDateString('fr-FR',{timeZone:'Africa/Lubumbashi'});
}
export function localTime(value){
    return value?new Date(value).toLocaleString('fr-FR',{timeZone:'Africa/Lubumbashi',dateStyle:'short',timeStyle:'short'}):'—';
}
export function cashMovement(m,fc){
    const amounts=[];
    if(Number(m.amount)!==0) amounts.push(fc(m.amount));
    if(Number(m.amount_usd||0)!==0) amounts.push(usd(m.amount_usd));
    return amounts.length?amounts.join(' + '):fc(0);
}
