import React, { useEffect, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  Baby,
  Clock,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'

const PB_URL = (import.meta.env.VITE_POCKETBASE_URL as string) || ''

/**
 * Séries da escola, na ordem em que a família pensa nelas.
 * A lista é fixa de propósito: o formulário é público e não deve depender de
 * consultar `school_grades` (que exige login). Se a escola criar uma série
 * nova, ela é adicionada aqui.
 */
const SERIES = [
  'Infantil I (1 ano)',
  'Infantil II (2 anos)',
  'Infantil III (3 anos)',
  'Infantil IV (4 anos)',
  'Infantil V (5 anos)',
  '1º ano do Fundamental',
  '2º ano do Fundamental',
  '3º ano do Fundamental',
  'Não sei — quero orientação',
]

const TURNOS = ['Matutino', 'Vespertino', 'Tanto faz']

const PERIODOS = [
  'Regular (4h)',
  'Semi-integral (8h)',
  'Integral (10h)',
  'Estendido (6h)',
  'Ainda não sei',
]

const COMO_CONHECEU = [
  'Indicação de outra família',
  'Instagram',
  'Google',
  'Já tenho filho(a) na escola',
  'Passando em frente',
  'Outro',
]

type Crianca = {
  nome: string
  nascimento: string
  serie: string
  turno: string
  plano: string
}

const criancaVazia = (): Crianca => ({
  nome: '',
  nascimento: '',
  serie: '',
  turno: '',
  plano: '',
})

/** Idade em anos e meses, para o retorno amigável na tela de sucesso. */
function idadeTexto(iso: string): string {
  if (!iso) return ''
  const nasc = new Date(iso + 'T12:00:00')
  if (isNaN(nasc.getTime())) return ''
  const hoje = new Date()
  let anos = hoje.getFullYear() - nasc.getFullYear()
  let meses = hoje.getMonth() - nasc.getMonth()
  if (hoje.getDate() < nasc.getDate()) meses -= 1
  if (meses < 0) {
    anos -= 1
    meses += 12
  }
  if (anos <= 0) return `${meses} ${meses === 1 ? 'mês' : 'meses'}`
  if (meses === 0) return `${anos} ${anos === 1 ? 'ano' : 'anos'}`
  return `${anos}a ${meses}m`
}

export const PreMatricula: React.FC = () => {
  // LINK CURTO: /matricula
  // Mesma regra do agendamento: sem slug na URL, usa o da escola.
  const { slug: slugDaUrl } = useParams<{ slug: string }>()
  const slug = slugDaUrl || 'paradiso'

  const [escola, setEscola] = useState<{ nome: string; logo: string; descricao: string } | null>(
    null,
  )
  const [carregandoEscola, setCarregandoEscola] = useState(true)
  const [escolaErro, setEscolaErro] = useState('')

  const [passo, setPasso] = useState(1)
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const [erros, setErros] = useState<string[]>([])

  const [responsavel, setResponsavel] = useState('')
  const [telefone, setTelefone] = useState('')
  const [email, setEmail] = useState('')
  const [comoConheceu, setComoConheceu] = useState('')
  const [observacoes, setObservacoes] = useState('')
  const [consentimento, setConsentimento] = useState(false)
  const [gotcha, setGotcha] = useState('')
  const [criancas, setCriancas] = useState<Crianca[]>([criancaVazia()])

  useEffect(() => {
    let vivo = true
    const load = async () => {
      if (!slug) {
        setEscolaErro('Link inválido.')
        setCarregandoEscola(false)
        return
      }
      try {
        const r = await fetch(`${PB_URL}/backend/v1/public/escola/${encodeURIComponent(slug)}`)
        const d = await r.json()
        if (!vivo) return
        if (d.ok) {
          setEscola({
            nome: d.nome,
            logo: d.logo ? `${PB_URL}${d.logo}` : '',
            descricao: d.descricao || '',
          })
        } else {
          setEscolaErro('Não encontramos esta escola. Confira o link.')
        }
      } catch {
        if (vivo) setEscolaErro('Não foi possível carregar a página agora. Tente novamente.')
      } finally {
        if (vivo) setCarregandoEscola(false)
      }
    }
    load()
    return () => {
      vivo = false
    }
  }, [slug])

  const totalCriancas = criancas.length
  const resumo = useMemo(
    () => criancas.filter((c) => c.nome.trim().length > 0).map((c) => c.nome.trim()),
    [criancas],
  )

  const atualizarCrianca = (i: number, campo: keyof Crianca, valor: string) => {
    setCriancas((prev) => prev.map((c, idx) => (idx === i ? { ...c, [campo]: valor } : c)))
  }

  const adicionarCrianca = () => {
    if (criancas.length >= 8) return
    setCriancas((prev) => [...prev, criancaVazia()])
  }

  const removerCrianca = (i: number) => {
    setCriancas((prev) => (prev.length === 1 ? prev : prev.filter((_, idx) => idx !== i)))
  }

  const validarPasso1 = (): string[] => {
    const e: string[] = []
    if (responsavel.trim().length < 3) e.push('Informe o nome completo do responsável.')
    const d = telefone.replace(/\D/g, '')
    if (d.length < 10) e.push('Informe o WhatsApp com DDD.')
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) e.push('E-mail inválido.')
    if (!consentimento) e.push('É necessário autorizar o uso dos dados para continuar.')
    return e
  }

  const validarPasso2 = (): string[] => {
    const e: string[] = []
    criancas.forEach((c, i) => {
      if (c.nome.trim().length < 3) e.push(`Informe o nome completo da criança ${i + 1}.`)
      if (!c.nascimento) e.push(`Informe a data de nascimento da criança ${i + 1}.`)
    })
    return e
  }

  const avancar = () => {
    const e = passo === 1 ? validarPasso1() : validarPasso2()
    setErros(e)
    if (e.length === 0) setPasso(passo + 1)
  }

  const enviar = async () => {
    const e = [...validarPasso1(), ...validarPasso2()]
    if (e.length > 0) {
      setErros(e)
      return
    }
    setErros([])
    setEnviando(true)
    try {
      const r = await fetch(`${PB_URL}/backend/v1/public/pre-matricula`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          school_slug: slug,
          responsavel,
          telefone,
          email,
          como_conheceu: comoConheceu,
          observacoes,
          consentimento,
          _gotcha: gotcha,
          origem: 'site',
          criancas: criancas.map((c) => ({
            nome: c.nome,
            nascimento: c.nascimento,
            serie: c.serie,
            turno: c.turno,
            plano: c.plano,
          })),
        }),
      })
      const d = await r.json()
      if (d.ok) {
        setEnviado(true)
      } else {
        setErros(d.erros || ['Não foi possível enviar agora. Tente novamente.'])
      }
    } catch {
      setErros(['Sem conexão com o servidor. Verifique sua internet e tente novamente.'])
    } finally {
      setEnviando(false)
    }
  }

  // ------------------------------------------------------------------ estados
  if (carregandoEscola) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 text-teal-600 animate-spin" />
          <span className="text-xs text-slate-500">Carregando…</span>
        </div>
      </div>
    )
  }

  if (escolaErro) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md text-center space-y-3">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-200 flex items-center justify-center">
            <GraduationCap className="w-6 h-6 text-slate-500" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Não abrimos esta página</h1>
          <p className="text-sm text-slate-600">{escolaErro}</p>
          <p className="text-xs text-slate-400">
            Se você recebeu este link de alguém da escola, peça o endereço correto.
          </p>
        </div>
      </div>
    )
  }

  if (enviado) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-100 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-teal-600" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">
              Recebemos os dados de {resumo[0] ? resumo[0].split(' ')[0] : 'sua criança'}
              {resumo.length > 1 ? ` e mais ${resumo.length - 1}` : ''}.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Nossa secretaria vai olhar tudo com carinho e falar com você pelo WhatsApp para
              combinar uma visita. É na visita que a gente mostra a escola de verdade e apresenta as
              condições com calma.
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">O que acontece agora</p>
            <p className="text-xs text-slate-600">
              1. A secretaria confere os dados e a disponibilidade de vaga.
            </p>
            <p className="text-xs text-slate-600">2. Entramos em contato pelo seu WhatsApp.</p>
            <p className="text-xs text-slate-600">
              3. Você conhece a escola e decide com tranquilidade.
            </p>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Seus dados são usados apenas para o processo de matrícula da {escola?.nome} e não são
            compartilhados com terceiros.
          </p>
        </div>
      </div>
    )
  }

  // ------------------------------------------------------------------ formulário
  return (
    <div className="min-h-screen bg-slate-50">
      {/* cabeçalho da escola */}
      <header className="bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 text-white">
        <div className="max-w-2xl mx-auto px-5 py-8 sm:py-10 space-y-4">
          <div className="flex items-center gap-3">
            {escola?.logo ? (
              <div className="w-12 h-12 rounded-2xl bg-white p-1.5 flex items-center justify-center shadow-lg">
                <img src={escola.logo} alt={escola.nome} className="w-full h-full object-contain" />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-white/10 flex items-center justify-center">
                <GraduationCap className="w-6 h-6 text-teal-300" />
              </div>
            )}
            <div>
              <p className="font-extrabold text-lg tracking-tight">{escola?.nome}</p>
              <p className="text-[11px] text-teal-300 font-semibold tracking-wider uppercase">
                Pré-matrícula 2027
              </p>
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
              Vamos conhecer sua criança antes da matrícula
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
              São dois passos e leva menos de 3 minutos. Quem cuida do preenchimento é você; a
              conversa sobre valores e a visita ficam com a nossa secretaria.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-slate-300 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-teal-400" />
              Menos de 3 minutos
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
              Dados protegidos (LGPD)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-400" />
              Turmas pequenas
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-5 py-6 sm:py-8 space-y-5">
        {/* progresso */}
        <div className="flex items-center gap-2">
          {[1, 2, 3].map((n) => (
            <React.Fragment key={n}>
              <div
                className={`h-1.5 flex-1 rounded-full ${passo >= n ? 'bg-teal-600' : 'bg-slate-200'}`}
              />
            </React.Fragment>
          ))}
        </div>
        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
          {passo === 1 && 'Passo 1 de 3 · Quem está preenchendo'}
          {passo === 2 && 'Passo 2 de 3 · Dados da criança'}
          {passo === 3 && 'Passo 3 de 3 · Confirmar'}
        </p>

        {erros.length > 0 && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-1">
            {erros.map((e, i) => (
              <p key={i} className="text-xs text-red-700">
                • {e}
              </p>
            ))}
          </div>
        )}

        {/* ---------------------------------------------------------- passo 1 */}
        {passo === 1 && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Seu nome completo *</Label>
              <Input
                value={responsavel}
                onChange={(e) => setResponsavel(e.target.value)}
                placeholder="Nome de quem responde pela criança"
                className="h-11 text-sm rounded-xl"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">WhatsApp com DDD *</Label>
                <Input
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  placeholder="(61) 99999-9999"
                  inputMode="tel"
                  className="h-11 text-sm rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">E-mail (opcional)</Label>
                <Input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="voce@email.com"
                  inputMode="email"
                  className="h-11 text-sm rounded-xl"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Como conheceu a escola?
              </Label>
              <Select value={comoConheceu} onValueChange={setComoConheceu}>
                <SelectTrigger className="h-11 text-sm rounded-xl">
                  <SelectValue placeholder="Escolha uma opção" />
                </SelectTrigger>
                <SelectContent>
                  {COMO_CONHECEU.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <Checkbox
                id="lgpd"
                checked={consentimento}
                onCheckedChange={(v) => setConsentimento(v === true)}
                className="mt-0.5"
              />
              <label htmlFor="lgpd" className="text-[11px] text-slate-600 leading-relaxed">
                Autorizo o uso dos dados desta criança e dos meus dados de contato para o processo
                de matrícula da {escola?.nome}, conforme a Lei Geral de Proteção de Dados. *
              </label>
            </div>

            {/* honeypot: humano não vê */}
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={gotcha}
              onChange={(e) => setGotcha(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />

            <Button
              onClick={avancar}
              className="w-full h-11 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
            >
              Continuar <ArrowRight className="w-4 h-4 ml-1" />
            </Button>
          </section>
        )}

        {/* ---------------------------------------------------------- passo 2 */}
        {passo === 2 && (
          <section className="space-y-4">
            {criancas.map((c, i) => (
              <div
                key={i}
                className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center">
                      <Baby className="w-4 h-4 text-teal-600" />
                    </div>
                    <p className="text-sm font-bold text-slate-800">
                      {totalCriancas > 1 ? `Criança ${i + 1}` : 'Dados da criança'}
                    </p>
                  </div>
                  {totalCriancas > 1 && (
                    <button
                      onClick={() => removerCrianca(i)}
                      className="text-slate-400 hover:text-red-500 transition-colors"
                      aria-label={`Remover criança ${i + 1}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Nome completo da criança *
                  </Label>
                  <Input
                    value={c.nome}
                    onChange={(e) => atualizarCrianca(i, 'nome', e.target.value)}
                    placeholder="Como está na certidão"
                    className="h-11 text-sm rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Data de nascimento *
                  </Label>
                  <Input
                    type="date"
                    value={c.nascimento}
                    onChange={(e) => atualizarCrianca(i, 'nascimento', e.target.value)}
                    className="h-11 text-sm rounded-xl"
                  />
                  {c.nascimento && (
                    <p className="text-[11px] text-teal-700 font-medium">
                      Hoje a criança tem {idadeTexto(c.nascimento)} — a secretaria confirma a turma
                      certa.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">
                      Série pretendida para 2027
                    </Label>
                    <Select value={c.serie} onValueChange={(v) => atualizarCrianca(i, 'serie', v)}>
                      <SelectTrigger className="h-11 text-sm rounded-xl">
                        <SelectValue placeholder="Escolha a série" />
                      </SelectTrigger>
                      <SelectContent>
                        {SERIES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-slate-700">Turno preferido</Label>
                    <Select value={c.turno} onValueChange={(v) => atualizarCrianca(i, 'turno', v)}>
                      <SelectTrigger className="h-11 text-sm rounded-xl">
                        <SelectValue placeholder="Escolha o turno" />
                      </SelectTrigger>
                      <SelectContent>
                        {TURNOS.map((t) => (
                          <SelectItem key={t} value={t}>
                            {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Período de permanência
                  </Label>
                  <Select value={c.plano} onValueChange={(v) => atualizarCrianca(i, 'plano', v)}>
                    <SelectTrigger className="h-11 text-sm rounded-xl">
                      <SelectValue placeholder="Quanto tempo na escola?" />
                    </SelectTrigger>
                    <SelectContent>
                      {PERIODOS.map((p) => (
                        <SelectItem key={p} value={p}>
                          {p}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ))}

            {criancas.length < 8 && (
              <button
                onClick={adicionarCrianca}
                className="w-full h-11 rounded-xl border border-dashed border-slate-300 text-slate-600 text-xs font-semibold hover:border-teal-400 hover:text-teal-700 transition-colors flex items-center justify-center gap-2 bg-white"
              >
                <Plus className="w-4 h-4" />
                {criancas.length === 1
                  ? 'Tenho outro filho para matricular'
                  : 'Adicionar mais uma criança'}
              </button>
            )}

            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setErros([])
                  setPasso(1)
                }}
                className="h-11 rounded-xl text-sm"
              >
                <ArrowLeft className="w-4 h-4 mr-1" /> Voltar
              </Button>
              <Button
                onClick={avancar}
                className="flex-1 h-11 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
              >
                Continuar <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </section>
        )}

        {/* ---------------------------------------------------------- passo 3 */}
        {passo === 3 && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">Confira se está tudo certo</h2>
              <p className="text-xs text-slate-500">
                A secretaria confere a disponibilidade e fala com você pelo WhatsApp.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
              <div className="p-4 space-y-1">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                  Responsável
                </p>
                <p className="text-sm text-slate-800 font-medium">{responsavel}</p>
                <p className="text-xs text-slate-500">
                  {telefone}
                  {email ? ` · ${email}` : ''}
                </p>
              </div>
              {criancas.map((c, i) => (
                <div key={i} className="p-4 space-y-1">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                    {criancas.length > 1 ? `Criança ${i + 1}` : 'Criança'}
                  </p>
                  <p className="text-sm text-slate-800 font-medium">{c.nome}</p>
                  <p className="text-xs text-slate-500">
                    {idadeTexto(c.nascimento)}
                    {c.serie ? ` · ${c.serie}` : ''}
                    {c.turno ? ` · ${c.turno}` : ''}
                    {c.plano ? ` · ${c.plano}` : ''}
                  </p>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Algo que a escola precisa saber? (opcional)
              </Label>
              <Textarea
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Alergia, necessidade especial, preferência de horário, irmão já matriculado…"
                rows={3}
                className="text-sm rounded-xl resize-none"
              />
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setErros([])
                  setPasso(2)
                }}
                className="h-11 rounded-xl text-sm"
              >
                <ArrowLeft className="w-4 h-4 mr-1" /> Voltar
              </Button>
              <Button
                onClick={enviar}
                disabled={enviando}
                className="flex-1 h-11 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
              >
                {enviando ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> Enviando…
                  </>
                ) : (
                  <>
                    Enviar para a secretaria <ArrowRight className="w-4 h-4 ml-1" />
                  </>
                )}
              </Button>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed text-center">
              O envio não garante a vaga. A matrícula é confirmada pela secretaria após a visita e a
              assinatura do contrato.
            </p>
          </section>
        )}

        <footer className="pb-8 text-center space-y-2">
          <p className="text-[11px] text-slate-400">
            {escola?.nome} · seus dados são usados apenas para o processo de matrícula.
          </p>
          <Link to="/entrar" className="text-[11px] text-slate-400 hover:text-teal-700">
            Acesso da secretaria
          </Link>
        </footer>
      </main>
    </div>
  )
}

export default PreMatricula
