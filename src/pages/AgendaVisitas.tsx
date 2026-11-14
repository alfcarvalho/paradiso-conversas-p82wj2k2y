import React, { useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  CalendarOff,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import pb from '@/lib/pocketbase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'

/**
 * AGENDA DE VISITAS — a tela da secretaria.
 *
 * PEDIDO DO ALFREDO (14/11/2026): a grade semanal é fixa (seg/qua/sex de manhã,
 * ter/qui à tarde), mas a funcionária do comercial precisa poder mexer e
 * bloquear a agenda sem chamar ninguém.
 *
 * DUAS COISAS QUE ESTA TELA FAZ
 * -----------------------------
 * 1. GRADE SEMANAL — o horário de cada dia da semana. Alterar aqui muda a
 *    página pública na hora em que a família abrir. Dia com lista vazia fica
 *    fechado. "Restaurar padrão" volta para a grade original da escola.
 *
 * 2. BLOQUEIOS — datas em que não há visita: feriado, reunião, formação, obra.
 *    Pode bloquear o dia inteiro ou só um horário. Bloqueio não apaga a grade:
 *    ao passar da data, o horário volta sozinho.
 *
 * NADA AQUI É IRREVERSÍVEL. Apagar um bloqueio devolve a vaga; restaurar o
 * padrão devolve a grade. Foi de propósito: quem mexe nisso pela primeira vez
 * precisa poder errar sem medo.
 */

const PADRAO: Record<number, string[]> = {
  0: [],
  1: ['08:15', '09:15', '10:15', '15:00'],
  2: ['13:00', '14:00', '15:00', '16:00'],
  3: ['08:15', '09:15', '10:15', '15:00'],
  4: ['13:00', '14:00', '15:00', '16:00'],
  5: ['08:15', '09:15', '10:15'],
  6: [],
}

// Ordem de leitura da semana: começa na segunda, como a agenda da escola.
const DIAS: { dow: number; nome: string; curto: string }[] = [
  { dow: 1, nome: 'Segunda-feira', curto: 'Seg' },
  { dow: 2, nome: 'Terça-feira', curto: 'Ter' },
  { dow: 3, nome: 'Quarta-feira', curto: 'Qua' },
  { dow: 4, nome: 'Quinta-feira', curto: 'Qui' },
  { dow: 5, nome: 'Sexta-feira', curto: 'Sex' },
  { dow: 6, nome: 'Sábado', curto: 'Sáb' },
  { dow: 0, nome: 'Domingo', curto: 'Dom' },
]

type RegistroGrade = { id: string; weekday: number; hours: string }
type Bloqueio = { id: string; date: string; hour: string; reason: string }
type Visita = {
  id: string
  title: string
  contact_name: string
  visit_date: string
  child_name: string
}

function lerHoras(txt: string): string[] {
  try {
    const arr = JSON.parse(txt || '[]')
    if (!Array.isArray(arr)) return []
    return arr
      .filter((h: unknown) => /^\d{2}:\d{2}$/.test(String(h)))
      .map((h: string) => String(h))
      .sort()
  } catch {
    return []
  }
}

/** "2026-11-16 08:15:00.000Z" → "16/11" */
function diaMes(iso: string): string {
  const s = iso.substring(0, 10)
  return `${s.substring(8, 10)}/${s.substring(5, 7)}`
}

function dataLonga(iso: string): string {
  const s = iso.substring(0, 10)
  const d = new Date(`${s}T12:00:00`)
  if (isNaN(d.getTime())) return s
  return d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
}

export const AgendaVisitas: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [carregando, setCarregando] = useState(true)
  const [salvandoDia, setSalvandoDia] = useState<number | null>(null)
  const [grade, setGrade] = useState<Record<number, string[]>>({})
  const [editado, setEditado] = useState<Record<number, boolean>>({})
  const [novoHorario, setNovoHorario] = useState<Record<number, string>>({})

  const [bloqueios, setBloqueios] = useState<Bloqueio[]>([])
  const [visitas, setVisitas] = useState<Visita[]>([])

  const [modalBloqueio, setModalBloqueio] = useState(false)
  const [bData, setBData] = useState('')
  const [bHora, setBHora] = useState('')
  const [bMotivo, setBMotivo] = useState('')
  const [salvandoBloqueio, setSalvandoBloqueio] = useState(false)
  const [removendo, setRemovendo] = useState<string | null>(null)
  const [confirmarDia, setConfirmarDia] = useState<number | null>(null)

  // O link público vem de `teams.public_slug`. A tela é aberta para TODOS os
  // setores (pedido do Alfredo em 14/11), mas nem todo perfil tem permissão de
  // LER a coleção `teams` — para essas pessoas `team` chega vazio e o link
  // apareceria em branco. Por isso o slug também é lido direto da API, e só
  // quando o cadastro já carregado não trouxe o campo.
  const [slugRemoto, setSlugRemoto] = useState('')

  const linkPublico = useMemo(() => {
    const doTeam = (team as unknown as { public_slug?: string })?.public_slug
    const slug = doTeam || slugRemoto
    if (!slug) return ''
    return `${window.location.origin}/visita/${slug}`
  }, [team, slugRemoto])

  useEffect(() => {
    const doTeam = (team as unknown as { public_slug?: string })?.public_slug
    if (doTeam || !team?.id) return
    let vivo = true
    ;(async () => {
      try {
        const t = await pb.collection('teams').getOne<{ public_slug?: string }>(team.id)
        if (vivo && t.public_slug) setSlugRemoto(t.public_slug)
      } catch {
        /* sem permissão de leitura: o link fica oculto, sem quebrar a tela */
      }
    })()
    return () => {
      vivo = false
    }
  }, [team?.id, team])

  const carregar = async () => {
    if (!team) return
    setCarregando(true)
    try {
      // GRADE
      const regs = await pb
        .collection('visit_schedule')
        .getFullList<RegistroGrade>({ filter: `team = "${team.id}"`, sort: 'weekday' })

      const novo: Record<number, string[]> = {}
      for (let d = 0; d <= 6; d++) novo[d] = PADRAO[d] ? [...PADRAO[d]] : []
      for (const r of regs) novo[r.weekday] = lerHoras(r.hours)
      setGrade(novo)
      setEditado({})

      // BLOQUEIOS (de hoje em diante)
      const hoje = new Date().toISOString().substring(0, 10)
      const bls = await pb.collection('visit_blocks').getFullList<Bloqueio>({
        filter: `team = "${team.id}" && date >= "${hoje} 00:00:00.000Z"`,
        sort: 'date',
      })
      setBloqueios(bls)

      // VISITAS JÁ MARCADAS (para a secretaria enxergar a agenda real)
      try {
        const ds = await pb.collection('deals').getFullList<Visita>({
          filter: `team = "${team.id}" && visit_date >= "${hoje} 00:00:00.000Z"`,
          sort: 'visit_date',
        })
        setVisitas(ds.filter((d) => !/\[(DEMO|TESTE)\]/i.test(d.title || '')))
      } catch {
        setVisitas([])
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido'
      toast({
        variant: 'destructive',
        title: 'Não foi possível carregar a agenda',
        description: msg.substring(0, 160),
      })
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team?.id])

  // ------------------------------------------------------------------ grade
  const adicionarHorario = (dow: number) => {
    const h = (novoHorario[dow] || '').trim()
    if (!/^\d{2}:\d{2}$/.test(h)) {
      toast({
        variant: 'destructive',
        title: 'Informe um horário válido',
        description: 'Ex.: 08:15',
      })
      return
    }
    if ((grade[dow] || []).includes(h)) {
      toast({ variant: 'destructive', title: 'Esse horário já está na grade' })
      return
    }
    const lista = [...(grade[dow] || []), h].sort()
    setGrade({ ...grade, [dow]: lista })
    setEditado({ ...editado, [dow]: true })
    setNovoHorario({ ...novoHorario, [dow]: '' })
  }

  const removerHorario = (dow: number, hora: string) => {
    const lista = (grade[dow] || []).filter((h) => h !== hora)
    setGrade({ ...grade, [dow]: lista })
    setEditado({ ...editado, [dow]: true })
  }

  const fecharDia = (dow: number) => {
    setGrade({ ...grade, [dow]: [] })
    setEditado({ ...editado, [dow]: true })
    setConfirmarDia(null)
    toast({
      title: `${DIAS.find((d) => d.dow === dow)?.nome} sem visitas`,
      description: 'Clique em Salvar para valer na página pública.',
    })
  }

  const salvarDia = async (dow: number) => {
    if (!team) return
    setSalvandoDia(dow)
    try {
      const horas = grade[dow] || []
      const existente = await pb
        .collection('visit_schedule')
        .getFullList<RegistroGrade>({ filter: `team = "${team.id}" && weekday = ${dow}` })

      if (existente.length > 0) {
        await pb.collection('visit_schedule').update(existente[0].id, {
          hours: JSON.stringify(horas),
          updated_by: user?.id || '',
        })
      } else {
        await pb.collection('visit_schedule').create({
          team: team.id,
          weekday: dow,
          hours: JSON.stringify(horas),
          updated_by: user?.id || '',
        })
      }

      toast({
        title: 'Grade salva',
        description:
          horas.length === 0
            ? `${DIAS.find((d) => d.dow === dow)?.nome} não terá visita.`
            : `${horas.length} horário(s) em ${DIAS.find((d) => d.dow === dow)?.nome}. A página pública já mostra assim.`,
      })
      setEditado({ ...editado, [dow]: false })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido'
      toast({
        variant: 'destructive',
        title: 'Não foi possível salvar a grade',
        description: msg.substring(0, 160),
      })
    } finally {
      setSalvandoDia(null)
    }
  }

  const restaurarPadrao = async (dow: number) => {
    if (!team) return
    setSalvandoDia(dow)
    try {
      const existente = await pb
        .collection('visit_schedule')
        .getFullList<RegistroGrade>({ filter: `team = "${team.id}" && weekday = ${dow}` })
      for (const r of existente) {
        await pb.collection('visit_schedule').delete(r.id)
      }
      setGrade({ ...grade, [dow]: [...(PADRAO[dow] || [])] })
      setEditado({ ...editado, [dow]: false })
      toast({
        title: 'Padrão restaurado',
        description: `${DIAS.find((d) => d.dow === dow)?.nome} voltou para a grade original.`,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido'
      toast({
        variant: 'destructive',
        title: 'Não foi possível restaurar',
        description: msg.substring(0, 160),
      })
    } finally {
      setSalvandoDia(null)
    }
  }

  // -------------------------------------------------------------- bloqueios
  const abrirModalBloqueio = (data = '', hora = '') => {
    setBData(data)
    setBHora(hora)
    setBMotivo('')
    setModalBloqueio(true)
  }

  const salvarBloqueio = async () => {
    if (!team) return
    if (!bData) {
      toast({ variant: 'destructive', title: 'Informe a data' })
      return
    }
    if (bMotivo.trim().length < 3) {
      toast({
        variant: 'destructive',
        title: 'Escreva o motivo',
        description: 'Ex.: reunião de professores',
      })
      return
    }
    setSalvandoBloqueio(true)
    try {
      await pb.collection('visit_blocks').create({
        team: team.id,
        date: `${bData} 00:00:00.000Z`,
        hour: bHora || '',
        reason: bMotivo.trim(),
        created_by: user?.id || '',
      })
      setModalBloqueio(false)
      toast({
        title: 'Agenda bloqueada',
        description: bHora
          ? `${bData.split('-').reverse().join('/')} às ${bHora}`
          : `${bData.split('-').reverse().join('/')} — dia inteiro`,
      })
      await carregar()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido'
      toast({
        variant: 'destructive',
        title: 'Não foi possível bloquear',
        description: msg.includes('UNIQUE') ? 'Esse bloqueio já existe.' : msg.substring(0, 160),
      })
    } finally {
      setSalvandoBloqueio(false)
    }
  }

  const removerBloqueio = async (id: string) => {
    setRemovendo(id)
    try {
      await pb.collection('visit_blocks').delete(id)
      toast({ title: 'Bloqueio removido', description: 'A vaga voltou a aparecer na página.' })
      await carregar()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido'
      toast({
        variant: 'destructive',
        title: 'Não foi possível remover',
        description: msg.substring(0, 160),
      })
    } finally {
      setRemovendo(null)
    }
  }

  const copiarLink = async () => {
    if (!linkPublico) return
    try {
      await navigator.clipboard.writeText(linkPublico)
      toast({ title: 'Link copiado', description: 'Cole onde quiser enviar para a família.' })
    } catch {
      toast({ variant: 'destructive', title: 'Não deu para copiar', description: linkPublico })
    }
  }

  // ---------------------------------------------------------------- estados
  if (carregando) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-500 gap-3">
        <Loader2 className="w-5 h-5 animate-spin" />
        <span className="text-sm">Carregando a agenda…</span>
      </div>
    )
  }

  const totalSemana = DIAS.reduce((n, d) => n + (grade[d.dow] || []).length, 0)
  const alterados = DIAS.filter((d) => editado[d.dow]).length

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
      {/* ------------------------------------------------------- cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-teal-600" />
            Agenda de visitas
          </h1>
          <p className="text-sm text-slate-500 mt-1 max-w-xl">
            É esta agenda que a família vê quando recebe o link. Alterou aqui, mudou lá — na hora em
            que ela abrir a página.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {linkPublico && (
            <Button variant="outline" size="sm" onClick={copiarLink}>
              <Copy className="w-4 h-4 mr-2" />
              Copiar link
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={carregar}>
            <RefreshCw className="w-4 h-4 mr-2" />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Aviso da virada: a equipe entra aqui uma vez e entende o fluxo novo.
          Fica na tela em vez de só no sino porque o sino a pessoa lê e esquece
          — e é aqui que ela vai voltar quando precisar fechar um dia. */}
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
        <p className="text-sm font-semibold text-amber-900">A agenda está no ar</p>
        <p className="text-sm text-amber-800 mt-1">
          A família marca a visita sozinha pelo link abaixo. Quando marca, a visita entra no funil
          como <strong>Visita Agendada</strong> e ela recebe confirmação na hora, lembrete na
          véspera e aviso uma hora antes. Mudou horário ou bloqueou um dia aqui, mudou na hora na
          página.
        </p>
      </div>

      {linkPublico && (
        <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="text-sm text-teal-900 break-all">{linkPublico}</div>
          <a
            href={linkPublico}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-semibold text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 shrink-0"
          >
            Abrir página <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {/* --------------------------------------------------- grade semanal */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <header className="px-4 py-3 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="font-semibold text-slate-900 text-sm">Grade da semana</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {totalSemana} horários por semana · cada horário recebe uma família
            </p>
          </div>
          {alterados > 0 && (
            <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">
              {alterados} dia(s) com alteração não salva
            </span>
          )}
        </header>

        <div className="divide-y divide-slate-100">
          {DIAS.map(({ dow, nome, curto }) => {
            const horas = grade[dow] || []
            const fechado = horas.length === 0
            const sujo = editado[dow]
            return (
              <div key={dow} className="px-4 py-3">
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="w-36 shrink-0 flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-800">{nome}</span>
                  </div>

                  <div className="flex-1 flex flex-wrap items-center gap-1.5 min-h-[32px]">
                    {fechado ? (
                      <span className="text-xs text-slate-400 italic">
                        sem visita {dow === 0 || dow === 6 ? '' : '— clique em + para abrir'}
                      </span>
                    ) : (
                      horas.map((h) => (
                        <span
                          key={h}
                          className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200"
                        >
                          {h}
                          <button
                            type="button"
                            onClick={() => removerHorario(dow, h)}
                            className="p-0.5 rounded-full hover:bg-slate-300/60 text-slate-500"
                            title={`Remover ${h}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))
                    )}

                    <div className="inline-flex items-center gap-1 ml-1">
                      <Input
                        type="time"
                        value={novoHorario[dow] || ''}
                        onChange={(e) => setNovoHorario({ ...novoHorario, [dow]: e.target.value })}
                        className="h-7 w-[102px] text-xs px-2"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-teal-700 hover:bg-teal-50"
                        onClick={() => adicionarHorario(dow)}
                        title="Adicionar horário"
                      >
                        <Plus className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!fechado && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 text-xs text-slate-500 hover:text-red-600"
                        onClick={() => setConfirmarDia(dow)}
                      >
                        <CalendarOff className="w-3.5 h-3.5 mr-1" />
                        Fechar dia
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-slate-500"
                      onClick={() => restaurarPadrao(dow)}
                      disabled={salvandoDia === dow}
                      title="Voltar para a grade original"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1" />
                      Padrão
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => salvarDia(dow)}
                      disabled={salvandoDia === dow || !sujo}
                      variant={sujo ? 'default' : 'outline'}
                    >
                      {salvandoDia === dow ? (
                        <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5 mr-1" />
                      )}
                      Salvar
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        <div className="px-4 py-2.5 bg-slate-50 text-xs text-slate-500 border-t border-slate-100">
          Cada horário aceita <strong>uma família</strong>. Quando alguém marca, o horário
          desaparece da página automaticamente.
        </div>
      </section>

      {/* ------------------------------------------------------- bloqueios */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <header className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="font-semibold text-slate-900 text-sm">Bloqueios</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Feriado, reunião, formação. Bloqueia sem apagar a grade — o horário volta sozinho
              depois da data.
            </p>
          </div>
          <Button size="sm" onClick={() => abrirModalBloqueio()}>
            <Plus className="w-4 h-4 mr-1.5" />
            Bloquear data
          </Button>
        </header>

        {bloqueios.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <CalendarOff className="w-6 h-6 text-slate-300 mx-auto mb-2" />
            <p className="text-sm text-slate-500">Nenhum bloqueio no futuro.</p>
            <p className="text-xs text-slate-400 mt-1">
              A agenda está liberada em todos os horários da grade.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {bloqueios.map((b) => (
              <div key={b.id} className="px-4 py-2.5 flex items-center gap-3">
                <CalendarOff className="w-4 h-4 text-red-500 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm text-slate-800">
                    <strong className="font-semibold">{diaMes(b.date)}</strong>
                    {b.hour ? ` · ${b.hour}` : ' · dia inteiro'}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{b.reason}</div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs text-slate-500 hover:text-red-600 shrink-0"
                  onClick={() => removerBloqueio(b.id)}
                  disabled={removendo === b.id}
                >
                  {removendo === b.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5 mr-1" />
                      Desbloquear
                    </>
                  )}
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* -------------------------------------------------- visitas marcadas */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <header className="px-4 py-3 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900 text-sm">Visitas já marcadas</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Quem preencheu o link e escolheu horário. {visitas.length} visita(s) no futuro.
          </p>
        </header>

        {visitas.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-500">
            Nenhuma visita marcada ainda.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {visitas.map((v) => {
              const hora = (v.visit_date || '').substring(11, 16)
              return (
                <div key={v.id} className="px-4 py-2.5 flex items-center gap-3">
                  <Clock className="w-4 h-4 text-teal-600 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm text-slate-800">
                      <strong>{dataLonga(v.visit_date)}</strong> às {hora}
                    </div>
                    <div className="text-xs text-slate-500 truncate flex items-center gap-1">
                      <UserRound className="w-3 h-3" />
                      {v.contact_name || v.title}
                      {v.child_name ? ` · ${v.child_name}` : ''}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* --------------------------------------------------- modal bloqueio */}
      <Dialog open={modalBloqueio} onOpenChange={setModalBloqueio}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Bloquear a agenda</DialogTitle>
            <DialogDescription>
              A data deixa de aparecer para as famílias. Nada é apagado da grade.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <Label htmlFor="bdata" className="text-sm">
                Data
              </Label>
              <Input
                id="bdata"
                type="date"
                value={bData}
                onChange={(e) => setBData(e.target.value)}
                className="mt-1.5"
              />
            </div>

            <div>
              <Label htmlFor="bhora" className="text-sm">
                Horário <span className="text-slate-400 font-normal">(opcional)</span>
              </Label>
              <Input
                id="bhora"
                type="time"
                value={bHora}
                onChange={(e) => setBHora(e.target.value)}
                className="mt-1.5"
              />
              <p className="text-xs text-slate-500 mt-1">
                Em branco bloqueia o dia inteiro. Preenchido bloqueia só esse horário.
              </p>
            </div>

            <div>
              <Label htmlFor="bmotivo" className="text-sm">
                Motivo
              </Label>
              <Input
                id="bmotivo"
                value={bMotivo}
                onChange={(e) => setBMotivo(e.target.value)}
                placeholder="Reunião de professores, feriado, formação…"
                className="mt-1.5"
              />
              <p className="text-xs text-slate-500 mt-1">
                Fica registrado — é o que explica depois por que aquele dia não tinha visita.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setModalBloqueio(false)}>
              Cancelar
            </Button>
            <Button onClick={salvarBloqueio} disabled={salvandoBloqueio}>
              {salvandoBloqueio && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Bloquear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------ confirmar fechar dia */}
      <Dialog open={confirmarDia !== null} onOpenChange={() => setConfirmarDia(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Fechar o dia inteiro?</DialogTitle>
            <DialogDescription>
              {confirmarDia !== null
                ? `${DIAS.find((d) => d.dow === confirmarDia)?.nome} deixa de oferecer visita toda semana.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm text-slate-600">
            Para fechar <strong>uma semana só</strong> (feriado, por exemplo), o certo é usar
            Bloqueios — assim o dia volta sozinho depois.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmarDia(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              onClick={() => confirmarDia !== null && fecharDia(confirmarDia)}
            >
              Fechar toda semana
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default AgendaVisitas
