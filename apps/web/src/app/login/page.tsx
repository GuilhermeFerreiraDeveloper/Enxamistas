'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ShieldCheck, ArrowLeft, Loader2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { loginSchema, LoginInput } from '@enxamistas/shared'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'

export default function LoginPage() {
  const { login } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [googleMessage, setGoogleMessage] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get('google')
    const messages: Record<string, string> = {
      pending: 'Sua candidatura está aguardando aprovação da administração.',
      rejected: 'Sua candidatura não foi aprovada. Fale com a administração para mais informações.',
      unlinked: 'Esta conta Google ainda não está vinculada a um passaporte. Entre com passaporte e senha e vincule-a no perfil.',
      error: 'Não foi possível concluir o acesso com Google. Tente novamente.',
    }
    setGoogleMessage(result ? messages[result] || null : null)
  }, [])

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
  })

  const onSubmit = async (data: LoginInput) => {
    setIsLoading(true)
    setError(null)

    try {
      await login(data)
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Credenciais inválidas para o acesso de elite.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex bg-obsidian relative overflow-hidden">
      {/* Decorative Background */}
      <div className="absolute inset-0 honeycomb-overlay opacity-10 pointer-events-none" />
      <div className="absolute top-0 right-0 w-[800px] h-[800px] bg-royal-gold/5 rounded-full blur-[150px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />
      
      {/* Left Side - Content/Branding */}
      <div className="hidden lg:flex flex-1 flex-col justify-between p-16 relative z-10 border-r border-white/5 bg-black/20">
        <Link href="/" className="flex items-center gap-4 group">
          <img src="/icon.png" alt="Enxamistas" className="w-12 h-12 object-contain group-hover:scale-110 transition-transform duration-500" />
          <span className="text-2xl font-bold tracking-[0.3em] text-white">ENXAMISTAS</span>
        </Link>

        <div className="max-w-md">
          <h2 className="text-5xl font-bold text-white mb-8 tracking-tighter leading-tight">
            A COLMEIA <br />
            <span className="text-royal-gold text-glow-gold italic font-serif">ESPERA POR VOCÊ.</span>
          </h2>
          <p className="text-white/50 text-lg font-medium leading-relaxed tracking-wide">
            Acesse seu espaço na fraternidade de Roxwood: acompanhe sua jornada, participe da comunidade e mantenha sua história em movimento.
          </p>
        </div>

        <div className="flex gap-12 text-[10px] font-bold uppercase tracking-[0.3em] text-white/35">
          <span>Comunidade</span>
          <span>Respeito</span>
          <span>Cooperação</span>
        </div>
      </div>

      {/* Right Side - Login Form */}
      <div className="flex-1 flex items-center justify-center p-8 relative z-10">
        <div className="w-full max-w-md space-y-12">
          <div className="space-y-4">
            <Link href="/" className="lg:hidden flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-white/30 hover:text-royal-gold transition-colors mb-8">
              <ArrowLeft size={14} />
              Início
            </Link>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-royal-gold/10 border border-royal-gold/20">
              <ShieldCheck size={12} className="text-royal-gold" />
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-royal-gold">Área Segura</span>
            </div>
            <h1 className="text-4xl font-bold text-white tracking-tight">Bem-vindo de volta</h1>
            <p className="text-white/50 font-medium tracking-wide">Entre com sua conta para continuar sua jornada na colmeia.</p>
          </div>

          {googleMessage && (
            <div className="rounded-sm border border-royal-gold/20 bg-royal-gold/5 p-4 text-xs text-royal-gold">{googleMessage}</div>
          )}

          <a
            href="/api/auth/google?intent=login"
            className="flex w-full items-center justify-center gap-3 rounded-sm border border-white/15 bg-white px-5 py-3 text-xs font-bold tracking-wide text-obsidian transition hover:bg-white/90"
          >
            <span className="text-base font-black text-blue-600">G</span>
            Entrar com Google
          </a>
          <div className="flex items-center gap-4 text-[10px] uppercase tracking-widest text-white/25"><span className="h-px flex-1 bg-white/10" />ou passaporte<span className="h-px flex-1 bg-white/10" /></div>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
            {error && (
              <div className="bg-red-500/5 border border-red-500/20 text-red-400 p-4 rounded-sm text-xs font-bold uppercase tracking-wider animate-shake">
                {error}
              </div>
            )}

            <div className="space-y-6">
              <Input
                label="PASSAPORTE"
                placeholder="SEU ID ÚNICO"
                {...register('passport')}
                error={errors.passport?.message}
                className="bg-white/5 border-white/10 text-white placeholder:text-white/10 uppercase tracking-widest text-xs"
              />

              <Input
                label="CHAVE DE SEGURANÇA"
                type="password"
                placeholder="••••••••"
                {...register('password')}
                error={errors.password?.message}
                className="bg-white/5 border-white/10 text-white placeholder:text-white/10 text-xs"
              />
            </div>

            <Button 
              type="submit" 
              className="w-full py-4 text-xs tracking-[0.3em]" 
              disabled={isLoading}
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                "AUTENTICAR ACESSO"
              )}
            </Button>
          </form>

          <div className="pt-12 border-t border-white/5 text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/20">
              Não possui credenciais? {' '}
              <Link href="/cadastro" className="text-royal-gold hover:text-white transition-colors underline underline-offset-4">
                Solicite sua Candidatura
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  )
}
