import type { AuthLayoutProps } from '@/types';
import { Store } from 'lucide-react';

export default function AuthSimpleLayout({children,title,description}:AuthLayoutProps) {
    return <main className="grid min-h-svh place-items-center p-4">
        <section className="grid w-full max-w-4xl overflow-hidden rounded-xl border bg-white shadow-sm md:grid-cols-[.85fr_1.15fr]">
            <div className="flex flex-col justify-between gap-8 bg-[#111C37] p-6 text-white md:p-10">
                <strong className="flex items-center gap-3 tracking-widest"><Store/> KITUNGA</strong>
                <div className="hidden md:block">
                    <div className="text-sm text-[#B7CDFB]">GESTION COMMERCIALE</div>
                    <p className="mt-4 text-3xl font-semibold">Votre boutique au quotidien</p>
                    <p className="mt-4 text-[#DCE6FB]">Suivez le stock, enregistrez les ventes et vérifiez les soldes en francs et en dollars.</p>
                </div>
                <div className="hidden gap-2 md:flex">{['FC','$'].map(unit=><span className="rounded-lg bg-[#283D68] px-5 py-2" key={unit}>{unit}</span>)}</div>
            </div>
            <div className="p-6 md:p-10">
                <h1 className="text-2xl font-bold">{title}</h1><p className="mb-7 mt-2 text-sm text-slate-600">{description}</p>{children}
            </div>
        </section>
    </main>;
}
