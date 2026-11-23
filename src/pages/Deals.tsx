import React, { useState, useEffect } from 'react'
import {
  Search,
  Plus,
  RotateCcw,
  LayoutGrid,
  List,
  Baby,
  Calendar,
  Sun,
  Moon,
  MessageCircle,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService, stageService, teamService } from '@/services/crm'
import { formatDateBR, getInitials, formatRelativeTimeBR } from '@/lib/formatters'
import { normalizarTexto } from '@/lib/texto'
import { SCHOOL_GRADES } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { DealDetailDrawer } from '@/components/DealDetailDrawer'
import { CreateDealModal } from '@/components/CreateDealModal'
import { DealInboxCard } from '@/components/DealInboxCard'
import { TagChip } from '@/components/TagChip'
import { useToast } from '@/hooks/use-toast'
import type { Deal, PipelineStage, TeamMember } from '@/types/crm'

export const Deals: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const [deals, setDeals] = useState<Deal[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)

  // View mode: 'inbox' (cards) vs 'table' (clean list)
  const [viewMode, setViewMode] = useState<'inbox' | 'table'>('inbox')

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [stageFilter, setStageFilter] = useState<string>('all')
  const [gradeFilter, setGradeFilter] = useState<string>('all')
  // Famílias já matriculadas ficam arquivadas; este interruptor as mostra.
  const [mostrarArquivados, setMostrarArquivados] = useState(false)
  const [shiftFilter, setShiftFilter] = useState<string>('all')
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [ownerFilter, setOwnerFilter] = useState<string>('all')

  // Selected for Drawer/Modal
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [dls, stgs, mmbrs] = await Promise.all([
        dealService.getDealsByTeam(team.id),
        stageService.getStagesByTeam(team.id),
        teamService.getMembers(team.id),
      ])
      setDeals(dls)
      setStages(stgs)
      setMembers(mmbrs)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar famílias',
        description: 'Não foi possível carregar a listagem de famílias.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  // Multi-field search and filters
  const filteredDeals = deals.filter((deal) => {
    // ARQUIVADOS NÃO APARECEM NA LISTA PADRÃO.
    //
    // Família que já é da escola foi arquivada (não apagada) em 18/11/2026.
    // Sem este corte ela continuaria listada aqui e a limpeza só teria efeito
    // no quadro do funil, não nesta tela. O checkbox "Mostrar arquivados"
    // devolve a lista quando alguém precisar consultar.
    if (deal.archived === true && !mostrarArquivados) return false

    if (stageFilter !== 'all' && deal.stage !== stageFilter) return false
    if (gradeFilter !== 'all' && deal.grade !== gradeFilter) return false
    if (shiftFilter !== 'all' && deal.shift !== shiftFilter) return false
    if (ownerFilter !== 'all' && deal.owner !== ownerFilter) return false

    if (typeFilter !== 'all') {
      const isRemat =
        deal.title?.toLowerCase().includes('rematr') ||
        deal.notes?.toLowerCase().includes('rematrícula')
      if (typeFilter === 'rematricula' && !isRemat) return false
      if (typeFilter === 'nova_matricula' && isRemat) return false
    }

    if (searchQuery.trim()) {
      // SEM ACENTO (regra geral): nome comparado ignorando acentos/caixa
      // (normalizarTexto, src/lib/texto.ts).
      const q = normalizarTexto(searchQuery)
      const matchTitle = normalizarTexto(deal.title || '').includes(q)
      const matchChild = normalizarTexto(deal.child_name || '').includes(q)
      const matchFather = normalizarTexto(deal.father_name || '').includes(q)
      const matchMother = normalizarTexto(deal.mother_name || '').includes(q)
      const matchContact = normalizarTexto(deal.contact_name || '').includes(q)
      const matchEmail = normalizarTexto(deal.contact_email || '').includes(q)
      const matchPhone = normalizarTexto(deal.contact_phone || '').includes(q)

      if (
        !matchTitle &&
        !matchChild &&
        !matchFather &&
        !matchMother &&
        !matchContact &&
        !matchEmail &&
        !matchPhone
      ) {
        return false
      }
    }

    return true
  })

  return (
    <div className="space-y-4 pb-12">
      {/* Header & Controls - RD Conversas Clean Style */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E5E9F0] shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 tracking-tight">Famílias & Alunos</h1>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-[#c7ede6]">
                {filteredDeals.length} registros
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Gestão centralizada de todas as famílias e atendimentos em andamento
            </p>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            {/* View Mode Toggle */}
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-[#E5E9F0]">
              <button
                type="button"
                onClick={() => setViewMode('inbox')}
                className={`p-1.5 rounded-md text-xs font-medium flex items-center gap-1 transition-all ${
                  viewMode === 'inbox'
                    ? 'bg-white text-teal-800 shadow-2xs font-semibold'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
                title="Visualização Inbox (Cards)"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cards Inbox</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-md text-xs font-medium flex items-center gap-1 transition-all ${
                  viewMode === 'table'
                    ? 'bg-white text-teal-800 shadow-2xs font-semibold'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
                title="Visualização Tabela"
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Tabela</span>
              </button>
            </div>

            {/* New Deal Button */}
            <Button
              onClick={() => setCreateModalOpen(true)}
              className="h-8.5 text-xs bg-teal-600 hover:bg-teal-700 text-white font-medium rounded-lg flex items-center gap-1.5 shadow-2xs px-3.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova Família</span>
            </Button>
          </div>
        </div>

        {/* Discrete Top Dropdown Filters Bar (RD Conversas inspiration) */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5E9F0]">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar criança, pais, telefone..."
              className="pl-8.5 h-8 text-xs bg-white border-[#E5E9F0] rounded-lg focus-visible:ring-1 focus-visible:ring-teal-500 placeholder:text-slate-400"
            />
          </div>

          {/* Arquivados: famílias já matriculadas, fora da contagem de leads */}
          <label className="flex items-center gap-1.5 text-xs text-slate-600 px-1 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={mostrarArquivados}
              onChange={(e) => setMostrarArquivados(e.target.checked)}
              className="w-3.5 h-3.5 accent-teal-600"
            />
            <span>Mostrar arquivados</span>
          </label>

          {/* Grade filter */}
          <Select value={gradeFilter} onValueChange={setGradeFilter}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-36 text-slate-700 font-normal">
              <SelectValue placeholder="Série" />
            </SelectTrigger>
            <SelectContent className="max-h-56">
              <SelectItem value="all">Todas as Séries</SelectItem>
              {SCHOOL_GRADES.map((g) => (
                <SelectItem key={g} value={g}>
                  {g}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Shift filter */}
          <Select value={shiftFilter} onValueChange={setShiftFilter}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-32 text-slate-700 font-normal">
              <SelectValue placeholder="Turno" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Turnos</SelectItem>
              <SelectItem value="matutino">Matutino</SelectItem>
              <SelectItem value="vespertino">Vespertino</SelectItem>
            </SelectContent>
          </Select>

          {/* Stage filter */}
          <Select value={stageFilter} onValueChange={setStageFilter}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-36 text-slate-700 font-normal">
              <SelectValue placeholder="Etapa" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as Etapas</SelectItem>
              {stages.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Type filter */}
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-36 text-slate-700 font-normal">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Tipos</SelectItem>
              <SelectItem value="nova_matricula">Nova Matrícula</SelectItem>
              <SelectItem value="rematricula">Rematrícula</SelectItem>
            </SelectContent>
          </Select>

          {/* Owner filter */}
          <Select value={ownerFilter} onValueChange={setOwnerFilter}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-40 text-slate-700 font-normal">
              <SelectValue placeholder="Responsável" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Responsáveis</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.user} value={m.user}>
                  {m.expand?.user?.name || m.expand?.user?.email || 'Membro'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Clear filters button */}
          {(searchQuery ||
            gradeFilter !== 'all' ||
            shiftFilter !== 'all' ||
            stageFilter !== 'all' ||
            typeFilter !== 'all' ||
            ownerFilter !== 'all') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchQuery('')
                setGradeFilter('all')
                setShiftFilter('all')
                setStageFilter('all')
                setTypeFilter('all')
                setOwnerFilter('all')
              }}
              className="h-8 text-xs text-slate-500 hover:text-slate-800 px-2"
              title="Limpar filtros"
            >
              <RotateCcw className="w-3 h-3 mr-1" />
              Limpar
            </Button>
          )}
        </div>
      </div>

      {/* Content: Inbox Cards View vs Clean Table View */}
      {viewMode === 'inbox' ? (
        <div className="space-y-3">
          {loading ? (
            <div className="bg-white p-12 text-center text-xs text-slate-400 rounded-2xl border border-[#E5E9F0]">
              Carregando famílias…
            </div>
          ) : filteredDeals.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-[#E5E9F0] text-slate-400">
              <Baby className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-xs font-medium text-slate-700">Nenhuma família encontrada</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Tente ajustar os filtros ou cadastre uma nova família.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredDeals.map((deal) => {
                const stage = stages.find((s) => s.id === deal.stage)
                return (
                  <DealInboxCard
                    key={deal.id}
                    deal={deal}
                    onClick={() => setSelectedDealId(deal.id)}
                    stageClosed={stage?.is_closed}
                  />
                )
              })}
            </div>
          )}
        </div>
      ) : (
        /* Clean Table View with RD-inspired soft chips & borders */
        <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-2xs overflow-hidden">
          <Table>
            <TableHeader className="bg-[#f8fafc] border-b border-[#E5E9F0]">
              <TableRow className="border-[#E5E9F0] hover:bg-transparent">
                <TableHead className="text-xs font-semibold text-slate-600 py-3.5">
                  Família / Aluno
                </TableHead>
                <TableHead className="text-xs font-semibold text-slate-600 py-3.5">
                  Tags & Série
                </TableHead>
                <TableHead className="text-xs font-semibold text-slate-600 py-3.5">
                  Responsáveis
                </TableHead>
                <TableHead className="text-xs font-semibold text-slate-600 py-3.5">
                  Contato Principal
                </TableHead>
                <TableHead className="text-xs font-semibold text-slate-600 py-3.5">
                  Etapa do Funil
                </TableHead>
                <TableHead className="text-xs font-semibold text-slate-600 py-3.5">
                  Visita
                </TableHead>
                <TableHead className="text-xs font-semibold text-slate-600 py-3.5 text-right">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>

            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-10 text-xs text-slate-400">
                    Carregando famílias…
                  </TableCell>
                </TableRow>
              ) : filteredDeals.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-12 text-slate-400">
                    <Baby className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="text-xs font-medium text-slate-700">Nenhuma família encontrada</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Tente ajustar os filtros ou cadastre uma nova família.
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                filteredDeals.map((deal) => {
                  const stage = stages.find((s) => s.id === deal.stage)
                  const initials = getInitials(deal.child_name || deal.title || 'F')
                  const isRemat =
                    deal.title?.toLowerCase().includes('rematr') ||
                    deal.notes?.toLowerCase().includes('rematrícula')

                  return (
                    <TableRow
                      key={deal.id}
                      onClick={() => setSelectedDealId(deal.id)}
                      className="cursor-pointer hover:bg-slate-50/70 border-b border-[#E5E9F0] transition-colors"
                    >
                      {/* Avatar + Família / Aluno */}
                      <TableCell className="py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white flex items-center justify-center font-bold text-[11px] shrink-0 shadow-2xs">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <span className="text-xs font-semibold text-slate-900 block truncate">
                              {deal.title}
                            </span>
                            {deal.child_name && deal.title !== deal.child_name && (
                              <span className="text-[11px] text-teal-800 font-medium block truncate">
                                Aluno(a): {deal.child_name}
                              </span>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* Chips Suaves (Série, Turno, Tipo) */}
                      <TableCell className="py-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {deal.grade && <TagChip label={deal.grade} variant="teal" size="xs" />}
                          {deal.shift && (
                            <TagChip
                              label={deal.shift === 'matutino' ? 'Matutino' : 'Vespertino'}
                              variant={deal.shift === 'matutino' ? 'amber' : 'indigo'}
                              icon={
                                deal.shift === 'matutino' ? (
                                  <Sun className="w-2.5 h-2.5 text-amber-600" />
                                ) : (
                                  <Moon className="w-2.5 h-2.5 text-indigo-600" />
                                )
                              }
                              size="xs"
                            />
                          )}
                          <TagChip
                            label={isRemat ? 'Rematrícula' : 'Nova Matrícula'}
                            variant={isRemat ? 'purple' : 'cyan'}
                            size="xs"
                          />
                        </div>
                      </TableCell>

                      {/* Pais */}
                      <TableCell className="py-3">
                        <div className="text-xs text-slate-600 space-y-0.5">
                          {deal.mother_name && (
                            <div className="truncate text-[11px]">
                              <span className="text-slate-400">Mãe:</span> {deal.mother_name}
                            </div>
                          )}
                          {deal.father_name && (
                            <div className="truncate text-[11px]">
                              <span className="text-slate-400">Pai:</span> {deal.father_name}
                            </div>
                          )}
                          {!deal.mother_name && !deal.father_name && (
                            <span className="text-slate-300 text-xs">—</span>
                          )}
                        </div>
                      </TableCell>

                      {/* Contato Principal */}
                      <TableCell className="py-3">
                        <div className="text-xs">
                          <span className="font-medium text-slate-800 block truncate">
                            {deal.contact_name || '—'}
                          </span>
                          {deal.contact_phone && (
                            <span className="text-[11px] font-mono text-slate-400 block mt-0.5">
                              {deal.contact_phone}
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* Etapa com chip discreto */}
                      <TableCell className="py-3">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-[#E5E9F0]">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: stage?.color || '#0d9488' }}
                          />
                          <span className="truncate">{stage?.name || 'Contato Inicial'}</span>
                        </span>
                      </TableCell>

                      {/* Visita */}
                      <TableCell className="py-3 text-xs text-slate-600">
                        {deal.visit_date ? (
                          <div className="flex items-center gap-1 text-[11px] text-slate-700">
                            <Calendar className="w-3 h-3 text-teal-600 shrink-0" />
                            <span>{formatDateBR(deal.visit_date)}</span>
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </TableCell>

                      {/* Ações */}
                      <TableCell className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedDealId(deal.id)}
                          className="h-7 text-xs text-teal-700 hover:text-teal-800 hover:bg-teal-50 px-2.5 font-medium rounded-lg"
                        >
                          Ver Detalhes
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Drawer and Modal */}
      {selectedDealId && (
        <DealDetailDrawer
          dealId={selectedDealId}
          stages={stages}
          members={members}
          onClose={() => setSelectedDealId(null)}
          onDealUpdated={loadData}
        />
      )}

      <CreateDealModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        stages={stages}
        members={members}
        onDealCreated={loadData}
      />
    </div>
  )
}

export default Deals
