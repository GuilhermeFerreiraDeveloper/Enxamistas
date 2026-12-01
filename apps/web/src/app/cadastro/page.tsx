'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { ShieldCheck, ArrowLeft, Loader2, Send } from 'lucide-react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { getZodiacSignFromDate, registerSchema, RegisterInput } from '@enxamistas/shared'
import api from '@/lib/api'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'

export default function RegisterPage() {
  const { registerUser } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [coursesError, setCoursesError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [googleSignupReady, setGoogleSignupReady] = useState(false)
  const [courses, setCourses] = useState<{ id: string; name: string }[]>([])

  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
  })
  const dateOfBirth = useWatch({ control, name: 'dateOfBirth' })
  const zodiacSign = dateOfBirth ? getZodiacSignFromDate(dateOfBirth) : null

  useEffect(() => {
    const googleResult = new URLSearchParams(window.location.search).get('google')
    setGoogleSignupReady(googleResult === 'ready')
    if (googleResult === 'error') setError('Não foi possível validar sua conta Google. Tente novamente.')
    const fetchCourses = async () => {
      try {
        const response = await api.get('/courses')
        setCourses(response.data)
        setCoursesError(null)
      } catch (err) {
        console.error('Falha ao carregar cursos', err)
        setCoursesError('Não foi possível carregar os cursos disponíveis no momento.')
      }
    }
    fetchCourses()
  }, [])

  const onSubmit = async (data: RegisterInput) => {
    setIsLoading(true)
    setError(null)

    try {
      if (googleSignupReady) {
        await api.post('/auth/google/register', data)
        window.location.assign('/cadastro/aguardando?via=google')
        return
      }
      await registerUser(data)
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Ocorreu um erro ao processar sua candidatura.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <main className="min-h-screen flex bg-obsidian relative overflow-hidden">
      {/* Decorative Background */}
      <div className="absolute inset-0 honeycomb-overlay opacity-10 pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[800px] h-[800px] bg-royal-gold/5 rounded-full blur-[150px] translate-y-1/2 -translate-x-1/2 pointer-events-none" />
      
      {/* Left Side - Content/Branding */}
      <div className="hidden lg:flex flex-1 flex-col justify-between p-16 relative z-10 border-r border-white/5 bg-black/20">
        <Link href="/" className="flex items-center gap-4 group">
          <img src="/icon.png" alt="Enxamistas" className="w-12 h-12 object-contain group-hover:scale-110 transition-transform duration-500" />
          <span className="text-2xl font-bold tracking-[0.3em] text-white">ENXAMISTAS</span>
        </Link>

        <div className="max-w-md">
          <h2 className="text-5xl font-bold text-white mb-8 tracking-tighter leading-tight">
            SUA HISTÓRIA <br />
            <span className="text-royal-gold text-glow-gold italic font-serif">COMEÇA EM ROXWOOD.</span>
          </h2>
          <p className="text-white/40 text-lg font-medium leading-relaxed tracking-wide">
            Crie seu acesso à fraternidade no universo de GTA RP. Com passaporte, você começa como Convidado; a liderança define cargos e progressão conforme o código da colmeia.
          </p>
        </div>

        <div className="flex gap-12 text-[10px] font-bold uppercase tracking-[0.3em] text-white/35">
          <span>Respeito</span>
          <span>União</span>
          <span>Cooperação</span>
        </div>
      </div>

      {/* Right Side - Register Form */}
      <div className="flex-1 flex items-center justify-center p-8 relative z-10 overflow-y-auto">
        <div className="w-full max-w-md space-y-12 py-12">
          <div className="space-y-4">
            <Link href="/" className="lg:hidden flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-white/30 hover:text-royal-gold transition-colors mb-8">
              <ArrowLeft size={14} />
              Início
            </Link>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-royal-gold/10 border border-royal-gold/20">
              <ShieldCheck size={12} className="text-royal-gold" />
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-royal-gold">Entrada na Colmeia</span>
            </div>
            <h1 className="text-4xl font-bold text-white tracking-tight">Apresente sua candidatura</h1>
            <p className="text-white/50 font-medium leading-relaxed">Entre para uma fraternidade de roleplay em Roxwood, no universo de GTA RP. Nome e passaporte identificam seu personagem; senha e Google protegem sua conta no site. Todo cadastro aguarda aprovação da administração antes do primeiro acesso.</p>
          </div>

          {!googleSignupReady && (
            <a
              href="/api/auth/google?intent=signup"
              className="flex w-full items-center justify-center gap-3 rounded-sm border border-white/15 bg-white px-5 py-3 text-xs font-bold tracking-wide text-obsidian transition hover:bg-white/90"
            >
              <span className="text-base font-black text-blue-600">G</span>
              Candidatar-se com Google
            </a>
          )}
          {googleSignupReady && (
            <div className="rounded-sm border border-royal-gold/20 bg-royal-gold/5 p-4 text-xs text-royal-gold">
              Google verificado. Preencha os dados do personagem e envie a candidatura. O acesso ao portal será liberado após aprovação da administração.
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
            {error && (
              <div className="bg-red-500/5 border border-red-500/20 text-red-400 p-4 rounded-sm text-xs font-bold uppercase tracking-wider">
                {error}
              </div>
            )}

            <div className="space-y-6">
              <Input
                label="NOME COMPLETO"
                placeholder="EX: MAVERICK"
                {...register('name')}
                error={errors.name?.message}
                className="bg-white/5 border-white/10 text-white placeholder:text-white/10 uppercase tracking-widest text-xs"
              />

              <Input
                label="PASSAPORTE DO PERSONAGEM"
                placeholder="SEU ID DE CIDADÃO EM ROXWOOD"
                {...register('passport')}
                error={errors.passport?.message}
                className="bg-white/5 border-white/10 text-white placeholder:text-white/10 uppercase tracking-widest text-xs"
              />

              <div>
                <Input
                  label="DATA DE NASCIMENTO (PRIVADA)"
                  type="date"
                  max={new Date().toISOString().slice(0, 10)}
                  {...register('dateOfBirth')}
                  error={errors.dateOfBirth?.message}
                  className="bg-white/5 border-white/10 text-white text-xs"
                />
                <p className="mt-2 text-[10px] text-white/50" aria-live="polite">
                  {zodiacSign ? `Seu signo: ${zodiacSign}. A data não será exibida no perfil público.` : 'A data não será exibida no perfil público; o signo será definido automaticamente.'}
                </p>
              </div>

              <Input
                label="CHAVE DE SEGURANÇA"
                type="password"
                placeholder="CRIE UMA SENHA FORTE"
                {...register('password')}
                error={errors.password?.message}
                className="bg-white/5 border-white/10 text-white placeholder:text-white/10 text-xs"
              />

              <Select
                label="CURSO PRINCIPAL"
                defaultValue=""
                {...register('mainCourseId')}
                error={errors.mainCourseId?.message || coursesError || undefined}
                options={courses.map(c => ({ label: c.name.toUpperCase(), value: c.id }))}
                className="bg-white/5 border-white/10 text-white text-xs tracking-widest"
              />
            </div>

            <Button 
              type="submit" 
              className="w-full py-4 text-xs tracking-[0.3em] flex items-center gap-3" 
              disabled={isLoading}
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  ENVIAR CANDIDATURA
                  <Send size={14} />
                </>
              )}
            </Button>
          </form>

          <div className="pt-12 border-t border-white/5 text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/20">
              Já possui acesso ao portal? {' '}
              <Link href="/login" className="text-royal-gold hover:text-white transition-colors underline underline-offset-4">
                Fazer Autenticação
              </Link>
            </p>
          </div>
        </div>
      </div>
    </main>
  )
}
