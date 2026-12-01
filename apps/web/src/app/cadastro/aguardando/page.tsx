'use client'

import Link from 'next/link'
import { CheckCircle2, Clock3, ShieldCheck } from 'lucide-react'

export default function ApplicationPendingPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-obsidian px-6 py-16">
      <div className="pointer-events-none absolute inset-0 honeycomb-overlay opacity-10" />
      <section className="relative w-full max-w-2xl space-y-8 rounded-sm border border-royal-gold/20 bg-graphite p-8 shadow-premium md:p-12">
        <div className="inline-flex items-center gap-2 rounded-full border border-royal-gold/20 bg-royal-gold/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-royal-gold">
          <ShieldCheck size={12} /> Entrada na Colmeia
        </div>
        <div className="space-y-4">
          <CheckCircle2 size={36} className="text-royal-gold" aria-hidden="true" />
          <h1 className="text-3xl font-bold tracking-tight text-white md:text-4xl">Candidatura recebida</h1>
          <p className="text-sm leading-6 text-white/60">
            A administração vai analisar seus dados antes de liberar o acesso. Até a aprovação, o portal e as áreas de membros permanecem indisponíveis.
          </p>
        </div>
        <div className="space-y-3 border-l-2 border-royal-gold/40 pl-5 text-sm text-white/55">
          <p className="flex items-start gap-3"><Clock3 size={16} className="mt-0.5 shrink-0 text-royal-gold" />A análise é feita pela liderança; esta página não representa aprovação automática.</p>
          <p>Quando sua candidatura for aprovada, entre com o passaporte e a senha cadastrados ou com a conta Google vinculada.</p>
          <p>Nome e passaporte representam seu personagem em Roxwood. Sua senha e sua conta Google são credenciais de acesso ao site.</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href="/login" className="btn-primary inline-flex w-full items-center justify-center sm:flex-1">
            Ir para autenticação
          </Link>
          <Link href="/" className="inline-flex items-center justify-center rounded-sm border border-white/10 px-6 py-3 text-xs font-bold uppercase tracking-widest text-white/70 transition hover:border-royal-gold/40 hover:text-white sm:flex-1">
            Voltar à página inicial
          </Link>
        </div>
      </section>
    </main>
  )
}
