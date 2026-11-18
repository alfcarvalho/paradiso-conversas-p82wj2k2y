import React, { useEffect, useMemo, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  GraduationCap,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  User,
  Baby,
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

const PERIODOS = ['Semi-integral', 'Integral', 'Regular', 'Ainda não sei']

const COMO_CONHECEU = [
  'Indicação de outra família',
  'Instagram',
  'Google',
  'Já tenho filho(a) na escola',
  'Passando em frente',
  'Outro',
]

type Dia = { data: string; dia_semana: number; rotulo: string; horarios: string[] }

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
  return meses === 0 ? `${anos} ${anos === 1 ? 'ano' : 'anos'}` : `${anos}a ${meses}m`
}

export const AgendarVisita: React.FC = () => {
  // LINK CURTO: /agendamento
  //
  // O Alfredo reclamou do link comprido (18/11/2026). Com a rota curta a
  // escola divulga "agendamento" em vez de "/visita/paradiso". Quando o slug
  // não vem na URL, usa o da escola — é a única escola deste CRM.
  const { slug: slugDaUrl } = useParams<{ slug: string }>()
  const slug = slugDaUrl || 'paradiso'

  const [escola, setEscola] = useState<{ nome: string; logo: string } | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [erroEscola, setErroEscola] = useState('')

  const [dias, setDias] = useState<Dia[]>([])
  const [carregandoDias, setCarregandoDias] = useState(true)

  const [passo, setPasso] = useState(1)
  const [erros, setErros] = useState<string[]>([])
  const [enviando, setEnviando] = useState(false)
  const [resultado, setResultado] = useState<{
    data: string
    hora: string
    crianca: string
    modoTeste?: boolean
  } | null>(null)

  // passo 1 — família
  const [mae, setMae] = useState('')
  const [pai, setPai] = useState('')
  const [telefone, setTelefone] = useState('')
  const [consentimento, setConsentimento] = useState(false)
  const [gotcha, setGotcha] = useState('')

  // passo 2 — criança
  const [criancaNome, setCriancaNome] = useState('')
  const [nascimento, setNascimento] = useState('')
  const [periodo, setPeriodo] = useState('')
  const [comoConheceu, setComoConheceu] = useState('')
  const [observacoes, setObservacoes] = useState('')

  // passo 3 — horário
  const [diaEscolhido, setDiaEscolhido] = useState('')
  const [horaEscolhida, setHoraEscolhida] = useState('')

  useEffect(() => {
    let vivo = true
    const load = async () => {
      if (!slug) {
        setErroEscola('Link inválido.')
        setCarregando(false)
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
          })
        } else {
          setErroEscola('Não encontramos esta escola. Confira o link.')
        }
      } catch {
        if (vivo) setErroEscola('Não foi possível carregar a página agora.')
      } finally {
        if (vivo) setCarregando(false)
      }
    }
    load()
    return () => {
      vivo = false
    }
  }, [slug])

  useEffect(() => {
    let vivo = true
    const load = async () => {
      if (!slug) return
      try {
        const r = await fetch(
          `${PB_URL}/backend/v1/public/horarios-visita/${encodeURIComponent(slug)}`,
        )
        const d = await r.json()
        if (vivo && d.ok) setDias(d.dias || [])
      } catch {
        /* silencioso: mostra a mensagem de "sem horários" */
      } finally {
        if (vivo) setCarregandoDias(false)
      }
    }
    load()
    return () => {
      vivo = false
    }
  }, [slug])

  // ------------------------------------------------------------- meta tags
  // Título e preview de compartilhamento desta página: "Agendamento <Escola>"
  // em vez do título genérico do app ("Vínculo — Relacionamento Escolar").
  // O app é uma SPA estática, então WhatsApp/Instagram nem sempre executam o
  // JS antes de montar o preview — o document.title garante a aba do navegador
  // e as og:* corrigem o preview onde o crawler roda JS.
  useEffect(() => {
    const nome = escola?.nome || (slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : '')
    if (!nome) return
    const titulo = 'Agendamento ' + nome
    const descricao = 'Escolha o melhor horário para visitar a ' + nome + '.'
    const tituloAnterior = document.title
    const ogAnterior = {
      title: document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '',
      description:
        document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '',
    }
    const setOg = (prop: string, content: string) => {
      let el = document.querySelector('meta[property="' + prop + '"]')
      if (!el) {
        el = document.createElement('meta')
        el.setAttribute('property', prop)
        document.head.appendChild(el)
      }
      el.setAttribute('content', content)
    }
    document.title = titulo
    setOg('og:title', titulo)
    setOg('og:description', descricao)
    return () => {
      document.title = tituloAnterior
      const t = document.querySelector('meta[property="og:title"]')
      if (t) t.setAttribute('content', ogAnterior.title)
      const d = document.querySelector('meta[property="og:description"]')
      if (d) d.setAttribute('content', ogAnterior.description)
    }
  }, [escola?.nome, slug])

  const diaAtual = useMemo(() => dias.find((d) => d.data === diaEscolhido), [dias, diaEscolhido])

  const validar1 = (): string[] => {
    const e: string[] = []
    if (!mae.trim() && !pai.trim()) e.push('Informe o nome da mãe ou do pai.')
    if (telefone.replace(/\D/g, '').length < 10) e.push('Informe o WhatsApp com DDD.')
    if (!consentimento) e.push('É necessário autorizar o uso dos dados para continuar.')
    return e
  }

  const validar2 = (): string[] => {
    const e: string[] = []
    if (criancaNome.trim().length < 3) e.push('Informe o nome completo da criança.')
    if (!nascimento) e.push('Informe a data de nascimento.')
    return e
  }

  const avancar = () => {
    const e = passo === 1 ? validar1() : validar2()
    setErros(e)
    if (e.length === 0) setPasso(passo + 1)
  }

  const confirmar = async () => {
    if (!diaEscolhido || !horaEscolhida) {
      setErros(['Escolha o dia e o horário da visita.'])
      return
    }
    const e = [...validar1(), ...validar2()]
    if (e.length > 0) {
      setErros(e)
      return
    }
    setErros([])
    setEnviando(true)
    try {
      const r = await fetch(`${PB_URL}/backend/v1/public/agendar-visita`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          school_slug: slug,
          mae,
          pai,
          telefone,
          crianca_nome: criancaNome,
          crianca_nascimento: nascimento,
          periodo,
          como_conheceu: comoConheceu,
          observacoes,
          consentimento,
          _gotcha: gotcha,
          data: diaEscolhido,
          hora: horaEscolhida,
        }),
      })
      const d = await r.json()
      if (d.ok) {
        setResultado({
          data: d.data,
          hora: d.hora,
          crianca: d.crianca,
          modoTeste: d.modo_teste === true,
        })
      } else {
        setErros(d.erros || ['Não foi possível agendar agora. Tente novamente.'])
      }
    } catch {
      setErros(['Sem conexão com o servidor. Verifique sua internet e tente novamente.'])
    } finally {
      setEnviando(false)
    }
  }

  // -------------------------------------------------------------- estados
  if (carregando) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="w-7 h-7 text-teal-600 animate-spin" />
      </div>
    )
  }

  if (erroEscola) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md text-center space-y-3">
          <GraduationCap className="w-10 h-10 text-slate-400 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">Não abrimos esta página</h1>
          <p className="text-sm text-slate-600">{erroEscola}</p>
        </div>
      </div>
    )
  }

  if (resultado) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-teal-50 border border-teal-100 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-teal-600" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">
              {resultado.modoTeste ? 'Horário validado' : 'Visita marcada!'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {resultado.crianca.split(' ')[0]} está esperado na {escola?.nome} no dia{' '}
              <strong className="text-slate-900">{resultado.data}</strong>, às{' '}
              <strong className="text-slate-900">{resultado.hora}</strong>.
            </p>
          </div>

          {resultado.modoTeste && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1">
              <p className="text-xs font-bold text-amber-800">Página em teste</p>
              <p className="text-xs text-amber-700 leading-relaxed">
                O horário foi conferido, mas <strong>nada foi gravado no CRM</strong> e nenhuma
                mensagem de WhatsApp foi enviada. Quando a escola liberar, o agendamento passa a
                valer de verdade.
              </p>
            </div>
          )}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-teal-600" /> QE 26, Conjunto A, casa 1 — Guará II
            </p>
            <p className="text-xs text-slate-600">
              A visita dura cerca de 40 minutos e é acompanhada pela nossa equipe.
            </p>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700">Avisamos você pelo WhatsApp:</p>
            <p className="text-xs text-slate-600">• na véspera, confirmando a visita</p>
            <p className="text-xs text-slate-600">• uma hora antes, com o endereço</p>
            <p className="text-xs text-slate-600">
              • depois da visita, para saber o que você achou
            </p>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Se precisar remarcar, responda a mensagem no WhatsApp que a secretaria ajusta.
          </p>
        </div>
      </div>
    )
  }

  // ------------------------------------------------------------ formulário
  return (
    <div className="min-h-screen bg-slate-50">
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
                Agende sua visita
              </p>
            </div>
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight">
              Venha conhecer a nossa escola
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
              Escolha o melhor dia e horário. A visita dura cerca de 40 minutos, é acompanhada pela
              nossa equipe e você conhece as salas, o pátio e a proposta pedagógica.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-slate-300 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-teal-400" /> 40 minutos
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-teal-400" /> Educação Personalizada
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-400" /> Turmas pequenas
            </span>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-5 py-6 sm:py-8 space-y-5">
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className={`h-1.5 flex-1 rounded-full ${passo >= n ? 'bg-teal-600' : 'bg-slate-200'}`}
            />
          ))}
        </div>
        <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
          {passo === 1 && 'Passo 1 de 4 · Quem está agendando'}
          {passo === 2 && 'Passo 2 de 4 · Sobre a criança'}
          {passo === 3 && 'Passo 3 de 4 · Escolha o dia e o horário'}
          {passo === 4 && 'Passo 4 de 4 · Confirmar'}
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

        {/* ------------------------------------------------------- passo 1 */}
        {passo === 1 && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-teal-600" />
              <p className="text-sm font-bold text-slate-800">Dados dos pais</p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome da mãe</Label>
              <Input
                value={mae}
                onChange={(e) => setMae(e.target.value)}
                placeholder="Nome completo"
                className="h-11 text-sm rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Nome do pai</Label>
              <Input
                value={pai}
                onChange={(e) => setPai(e.target.value)}
                placeholder="Nome completo"
                className="h-11 text-sm rounded-xl"
              />
            </div>
            <p className="text-[11px] text-slate-400 -mt-1">Preencha ao menos um dos dois.</p>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">WhatsApp com DDD *</Label>
              <Input
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
                placeholder="(61) 99999-9999"
                inputMode="tel"
                className="h-11 text-sm rounded-xl"
              />
              <p className="text-[11px] text-slate-400">É por aqui que confirmamos a visita.</p>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <Checkbox
                id="lgpd"
                checked={consentimento}
                onCheckedChange={(v) => setConsentimento(v === true)}
                className="mt-0.5"
              />
              <label htmlFor="lgpd" className="text-[11px] text-slate-600 leading-relaxed">
                Autorizo o uso dos meus dados e dos dados da criança para o agendamento da visita e
                o processo de matrícula na {escola?.nome}, conforme a LGPD. *
              </label>
            </div>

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

        {/* ------------------------------------------------------- passo 2 */}
        {passo === 2 && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Baby className="w-4 h-4 text-teal-600" />
              <p className="text-sm font-bold text-slate-800">Sobre a criança</p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Nome completo da criança *
              </Label>
              <Input
                value={criancaNome}
                onChange={(e) => setCriancaNome(e.target.value)}
                placeholder="Como está na certidão"
                className="h-11 text-sm rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Data de nascimento *</Label>
              <Input
                type="date"
                value={nascimento}
                onChange={(e) => setNascimento(e.target.value)}
                className="h-11 text-sm rounded-xl"
              />
              {nascimento && (
                <p className="text-[11px] text-teal-700 font-medium">
                  Hoje a criança tem {idadeTexto(nascimento)} — a secretaria confirma a turma certa.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">Período pretendido</Label>
              <Select value={periodo} onValueChange={setPeriodo}>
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

            <div className="flex gap-2 pt-1">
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
                Escolher horário <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </section>
        )}

        {/* ------------------------------------------------------- passo 3 */}
        {passo === 3 && (
          <section className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-teal-600" />
                <p className="text-sm font-bold text-slate-800">Escolha o dia e o horário</p>
              </div>

              {carregandoDias ? (
                <div className="py-8 flex justify-center">
                  <Loader2 className="w-5 h-5 text-teal-600 animate-spin" />
                </div>
              ) : dias.length === 0 ? (
                <div className="py-6 text-center space-y-2">
                  <p className="text-sm text-slate-600">
                    Não há horários livres nos próximos dias.
                  </p>
                  <p className="text-xs text-slate-400">
                    Fale com a secretaria pelo WhatsApp que encontramos um horário para você.
                  </p>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-slate-700">Dia da visita</Label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {dias.map((d) => (
                        <button
                          key={d.data}
                          onClick={() => {
                            setDiaEscolhido(d.data)
                            setHoraEscolhida('')
                          }}
                          className={`h-11 rounded-xl border text-xs font-semibold transition-colors ${
                            diaEscolhido === d.data
                              ? 'border-teal-600 bg-teal-50 text-teal-800'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'
                          }`}
                        >
                          {d.rotulo}
                        </button>
                      ))}
                    </div>
                  </div>

                  {diaAtual && (
                    <div className="space-y-2">
                      <Label className="text-xs font-semibold text-slate-700">Horário</Label>
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                        {diaAtual.horarios.map((h) => (
                          <button
                            key={h}
                            onClick={() => setHoraEscolhida(h)}
                            className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                              horaEscolhida === h
                                ? 'border-teal-600 bg-teal-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'
                            }`}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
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
                onClick={() => {
                  if (!diaEscolhido || !horaEscolhida) {
                    setErros(['Escolha o dia e o horário da visita.'])
                    return
                  }
                  setErros([])
                  setPasso(4)
                }}
                className="flex-1 h-11 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
              >
                Continuar <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            </div>
          </section>
        )}

        {/* ------------------------------------------------------- passo 4 */}
        {passo === 4 && (
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-slate-900">Confirme sua visita</h2>
              <p className="text-xs text-slate-500">
                Depois de confirmar, avisamos você pelo WhatsApp.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
              <div className="p-4 space-y-1">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                  Quando
                </p>
                <p className="text-sm text-slate-800 font-medium">
                  {diaAtual?.rotulo} às {horaEscolhida}
                </p>
              </div>
              <div className="p-4 space-y-1">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">Quem</p>
                <p className="text-sm text-slate-800 font-medium">{criancaNome}</p>
                <p className="text-xs text-slate-500">
                  {idadeTexto(nascimento)}
                  {periodo ? ` · ${periodo}` : ''}
                </p>
              </div>
              <div className="p-4 space-y-1">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide">
                  Contato
                </p>
                <p className="text-sm text-slate-800 font-medium">{mae || pai}</p>
                <p className="text-xs text-slate-500">{telefone}</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Algo que a escola precisa saber? (opcional)
              </Label>
              <Textarea
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
                placeholder="Alergia, necessidade especial, irmão já matriculado, preferência de turno…"
                rows={3}
                className="text-sm rounded-xl resize-none"
              />
            </div>

            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setErros([])
                  setPasso(3)
                }}
                className="h-11 rounded-xl text-sm"
              >
                <ArrowLeft className="w-4 h-4 mr-1" /> Voltar
              </Button>
              <Button
                onClick={confirmar}
                disabled={enviando}
                className="flex-1 h-11 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold"
              >
                {enviando ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> Confirmando…
                  </>
                ) : (
                  <>
                    Confirmar visita <ArrowRight className="w-4 h-4 ml-1" />
                  </>
                )}
              </Button>
            </div>
          </section>
        )}

        <footer className="pb-8 text-center space-y-2">
          <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5">
            <MapPin className="w-3 h-3" /> QE 26, Conjunto A, casa 1 — Guará II, Brasília/DF
          </p>
          <Link to="/entrar" className="text-[11px] text-slate-400 hover:text-teal-700">
            Acesso da secretaria
          </Link>
        </footer>
      </main>
    </div>
  )
}

export default AgendarVisita
