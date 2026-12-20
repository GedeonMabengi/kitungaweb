// All amounts in hundredths; rate in millionths. Mirror server half-up rounding.
function scaled(value, digits, whole=13) {
    const s=String(value);
    if (!new RegExp('^\\d{1,'+whole+'}(\\.\\d{1,'+digits+'})?$').test(s)) throw new Error('invalid');
    const [a,b='']=s.split('.');
    return BigInt(a)*10n**BigInt(digits) + BigInt(b.padEnd(digits,'0'));
}
export function mixedPreview(total,rate,cdf,usd) {
    try {
        const t=scaled(total,2), r=scaled(rate,6,9), f=scaled(cdf||'0',2), u=scaled(usd||'0',2);
        if(r<1000000n || t<=0n) return null;
        const v=(u*r+500000n)/1000000n, net=t-v;
        if(net<=0n) return null;
        return {netFc:Number(net)/100, missing:Number(f<net?net-f:0n)/100,
            change:Number(f>net?f-net:0n)/100, valid:f>0n&&u>0n&&v>0n&&f>=net};
    } catch {return null;}
}
