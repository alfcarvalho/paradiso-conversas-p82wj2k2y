import React, { useState, useEffect } from 'react'
import { Plus, Search, Filter, RotateCcw } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { stageService, dealService, teamService, notificationService } from '@/services/crm'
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
import { normalizarTexto } from '@/lib/texto'
import { DealDetailDrawer } from '@/components/DealDetailDrawer'
import { CreateDealModal } from '@/components/CreateDealModal'
import { DealInboxCard } from '@/components/DealInboxCard'
import { useToast } from '@/hooks/use-toast'
import type { PipelineStage, Deal, TeamMember } from '@/types/crm'

export const Pipeline: React.FC = () => {
  const { team, user } = useAuth()
  const { toast } = useToast()

  const [stages, setStages] = useState<PipelineStage[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('')
  const [filterOwner, setFilterOwner] = useState<string>('all')
  const [filterGrade, setFilterGrade] = useState<string>('all')
  const [filterShift, setFilterShift] = useState<string>('all')
  const [filterType, setFilterType] = useState<string>('all')
  const [filterOrigin, setFilterOrigin] = useState<string>('all')
  const [filterPeriod, setFilterPeriod] = useState<string>('all')
  // Ver a lista de arquivados em vez do quadro de captação.
  const [showArchived, setShowArchived] = useState(false)

  // Modals & Drawers
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)

  // Drag state
  const [draggedDealId, setDraggedDealId] = useState<string | null>(null)
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [stgs, dls, mmbrs] = await Promise.all([
        stageService.getStagesByTeam(team.id),
        dealService.getDealsByTeam(team.id),
        teamService.getMembers(team.id),
      ])
      setStages(stgs)
      setDeals(dls)
      setMembers(mmbrs)
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar dados',
        description: 'Não foi possível buscar as famílias do funil de captação.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  // Drag and drop handlers
  const handleDragStart = (e: React.DragEvent, dealId: string) => {
    e.dataTransfer.setData('text/plain', dealId)
    setDraggedDealId(dealId)
  }

  const handleDragOver = (e: React.DragEvent, stageId: string) => {
    e.preventDefault()
    setDragOverStageId(stageId)
  }

  const handleDragLeave = () => {
    setDragOverStageId(null)
  }

  const handleDrop = async (e: React.DragEvent, targetStageId: string) => {
    e.preventDefault()
    setDragOverStageId(null)
    const dealId = e.dataTransfer.getData('text/plain') || draggedDealId
    if (!dealId) return

    const targetDeal = deals.find((d) => d.id === dealId)
    if (!targetDeal || targetDeal.stage === targetStageId) return

    // Optimistic update
    const prevDeals = [...deals]
    setDeals((prev) => prev.map((d) => (d.id === dealId ? { ...d, stage: targetStageId } : d)))

    try {
      const targetStage = stages.find((s) => s.id === targetStageId)
      const isCompleted =
        targetStage?.name.toLowerCase().includes('matrícula concluída') ||
        targetStage?.name.toLowerCase().includes('matricula concluida')

      await dealService.updateDealStage(dealId, targetStageId, targetStage?.is_closed ?? false)

      if (isCompleted && team) {
        await notificationService.broadcastWonDeal(team.id, targetDeal.title, targetDeal.child_name)
      }

      toast({
        title: 'Etapa atualizada!',
        description: `Família movida para "${targetStage?.name}".`,
      })
      loadData()
    } catch {
      setDeals(prevDeals)
      toast({
        variant: 'destructive',
        title: 'Erro ao mover',
        description: 'Não foi possível atualizar a etapa da família.',
      })
    } finally {
      setDraggedDealId(null)
    }
  }

  const isVisitTomorrow = (visitDateStr?: string) => {
    if (!visitDateStr) return false
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    return visitDateStr.split('T')[0] === tomorrow.toISOString().split('T')[0]
  }

  // Filter deals: search by child_name, father_name, mother_name, contact_name, title
  const filteredDeals = deals.filter((deal) => {
    // ARQUIVADOS FORA DO QUADRO.
    //
    // Família que já é da escola foi arquivada (não apagada) em 18/11/2026:
    // ela não é lead de captação. Sem este corte, os 147 negócios continuavam
    // no quadro e a limpeza não teria efeito visível. O botão "Arquivados"
    // mostra a lista quando alguém quiser consultar — é o inverso do filtro.
    const arquivado = deal.archived === true
    if (showArchived ? !arquivado : arquivado) return false

    // Owner filter
    if (filterOwner !== 'all' && deal.owner !== filterOwner) return false

    // Grade filter
    if (filterGrade !== 'all' && deal.grade !== filterGrade) return false

    // Shift filter
    if (filterShift !== 'all' && deal.shift !== filterShift) return false

    // Type filter (nova matricula vs rematricula)
    if (filterType !== 'all') {
      const isRemat =
        deal.title?.toLowerCase().includes('rematr') ||
        deal.notes?.toLowerCase().includes('rematrícula')
      if (filterType === 'rematricula' && !isRemat) return false
      if (filterType === 'nova_matricula' && isRemat) return false
    }

    // Origem: anúncio (campos de atribuição da Meta preenchidos) vs. orgânico.
    // Mesmo critério do OrigemConversasCard: ad_id/ad_headline/ad_ref/ctwa_clid.
    if (filterOrigin !== 'all') {
      const veioDeAnuncio = Boolean(deal.ad_id || deal.ad_headline || deal.ad_ref || deal.ctwa_clid)
      if (filterOrigin === 'anuncio' && !veioDeAnuncio) return false
      if (filterOrigin === 'organico' && veioDeAnuncio) return false
    }

    // Período: data de criação do negócio (campo created do PocketBase).
    if (filterPeriod !== 'all') {
      const criadoEm = deal.created ? new Date(deal.created).getTime() : 0
      const dias = filterPeriod === '7d' ? 7 : 30
      const limite = Date.now() - dias * 24 * 60 * 60 * 1000
      if (!criadoEm || criadoEm < limite) return false
    }

    // Search query — SEM ACENTO (regra geral): nome comparado ignorando
    // acentos/caixa (normalizarTexto, src/lib/texto.ts).
    if (searchQuery.trim()) {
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

  const limparFiltros = () => {
    setSearchQuery('')
    setFilterGrade('all')
    setFilterShift('all')
    setFilterType('all')
    setFilterOwner('all')
    setFilterOrigin('all')
    setFilterPeriod('all')
  }

  // Group deals by stage
  const dealsByStage = stages.reduce(
    (acc, stage) => {
      acc[stage.id] = filteredDeals.filter((d) => d.stage === stage.id)
      return acc
    },
    {} as Record<string, Deal[]>,
  )

  return (
    <div className="space-y-4 pb-12">
      {/* Header & Controls - RD Conversas Clean Style */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E5E9F0] shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900 tracking-tight">Funil de Captação</h1>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-[#c7ede6]">
                {filteredDeals.length} famílias
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Gestão de atendimento das famílias interessadas do primeiro contato à matrícula
            </p>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            {/* New Deal Button */}
            {/* Arquivados: famílias que já são da escola. Ficam fora do
                quadro de captação, mas continuam consultáveis aqui. */}
            <Button
              variant="outline"
              onClick={() => setShowArchived((v) => !v)}
              className="h-8.5 text-xs font-medium rounded-lg flex items-center gap-1.5 px-3.5"
              title="Famílias já matriculadas, retiradas do funil de captação"
            >
              <span>{showArchived ? 'Ver funil' : 'Arquivados'}</span>
            </Button>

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
          {/* Search Box */}
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por nome, contato, telefone..."
              className="pl-8.5 h-8 text-xs bg-white border-[#E5E9F0] rounded-lg focus-visible:ring-1 focus-visible:ring-teal-500 placeholder:text-slate-400"
            />
          </div>

          {/* Grade Filter */}
          <Select value={filterGrade} onValueChange={setFilterGrade}>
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

          {/* Shift Filter */}
          <Select value={filterShift} onValueChange={setFilterShift}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-32 text-slate-700 font-normal">
              <SelectValue placeholder="Turno" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Turnos</SelectItem>
              <SelectItem value="matutino">Matutino</SelectItem>
              <SelectItem value="vespertino">Vespertino</SelectItem>
            </SelectContent>
          </Select>

          {/* Type Filter */}
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-36 text-slate-700 font-normal">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Tipos</SelectItem>
              <SelectItem value="nova_matricula">Nova Matrícula</SelectItem>
              <SelectItem value="rematricula">Rematrícula</SelectItem>
            </SelectContent>
          </Select>

          {/* Owner Filter */}
          <Select value={filterOwner} onValueChange={setFilterOwner}>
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

          {/* Origin Filter (anúncio vs orgânico) */}
          <Select value={filterOrigin} onValueChange={setFilterOrigin}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-36 text-slate-700 font-normal">
              <SelectValue placeholder="Origem" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as Origens</SelectItem>
              <SelectItem value="anuncio">Anúncio</SelectItem>
              <SelectItem value="organico">Orgânico / Direto</SelectItem>
            </SelectContent>
          </Select>

          {/* Period Filter (data de criação do negócio) */}
          <Select value={filterPeriod} onValueChange={setFilterPeriod}>
            <SelectTrigger className="h-8 text-xs bg-white border-[#E5E9F0] rounded-lg w-36 text-slate-700 font-normal">
              <SelectValue placeholder="Período" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo o Período</SelectItem>
              <SelectItem value="7d">Últimos 7 dias</SelectItem>
              <SelectItem value="30d">Últimos 30 dias</SelectItem>
            </SelectContent>
          </Select>

          {/* Reset Filters button if active */}
          {(searchQuery ||
            filterGrade !== 'all' ||
            filterShift !== 'all' ||
            filterType !== 'all' ||
            filterOwner !== 'all' ||
            filterOrigin !== 'all' ||
            filterPeriod !== 'all') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={limparFiltros}
              className="h-8 text-xs text-slate-500 hover:text-slate-800 px-2"
              title="Limpar filtros"
            >
              <RotateCcw className="w-3 h-3 mr-1" />
              Limpar
            </Button>
          )}
        </div>
      </div>

      {/* Estado vazio: filtros ativos e nenhum resultado. O quadro continua
          renderizado (arrastar entre colunas segue funcionando), mas o aviso
          deixa claro que o recorte não achou nada. */}
      {!loading && filteredDeals.length === 0 && stages.length > 0 && (
        <div className="bg-white rounded-2xl border border-[#E5E9F0] shadow-2xs p-10 flex flex-col items-center justify-center text-center">
          <div className="w-12 h-12 rounded-full bg-slate-50 border border-[#E5E9F0] flex items-center justify-center mb-3">
            <Search className="w-5 h-5 text-slate-300" />
          </div>
          <p className="text-sm font-semibold text-slate-700">
            Nenhum negócio encontrado com esses filtros
          </p>
          <p className="text-xs text-slate-400 mt-1 mb-4">
            Ajuste ou limpe os filtros para ver todas as famílias do funil.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={limparFiltros}
            className="h-8 text-xs rounded-lg"
          >
            <RotateCcw className="w-3 h-3 mr-1.5" />
            Limpar filtros
          </Button>
        </div>
      )}

      {/* Kanban Board - Clean inbox styling */}
      <div className="overflow-x-auto pb-6 pt-1">
        <div className="inline-flex gap-3 min-w-full items-start px-0.5">
          {stages.map((stage) => {
            const stageDeals = dealsByStage[stage.id] || []
            const isDragOver = dragOverStageId === stage.id

            return (
              <div
                key={stage.id}
                onDragOver={(e) => handleDragOver(e.target as any, stage.id)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, stage.id)}
                className={`w-80 shrink-0 flex flex-col rounded-2xl bg-[#f8fafc] border transition-all duration-150 ${
                  isDragOver
                    ? 'border-teal-500 bg-teal-50/40 ring-2 ring-teal-200'
                    : 'border-[#E5E9F0]'
                }`}
              >
                {/* Stage Header */}
                <div className="p-3 border-b border-[#E5E9F0] bg-white rounded-t-2xl flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: stage.color || '#0d9488' }}
                    />
                    <span className="text-xs font-semibold text-slate-800 truncate">
                      {stage.name}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full shrink-0">
                    {stageDeals.length}
                  </span>
                </div>

                {/* Deal Cards Column */}
                <div className="p-2 flex-1 space-y-2 min-h-[500px] max-h-[calc(100vh-270px)] overflow-y-auto">
                  {stageDeals.length === 0 ? (
                    <div className="h-32 flex flex-col items-center justify-center border border-dashed border-[#E5E9F0] rounded-xl text-slate-400 text-[11px] bg-white/40">
                      <span>Nenhuma família</span>
                    </div>
                  ) : (
                    stageDeals.map((deal) => {
                      return (
                        <DealInboxCard
                          key={deal.id}
                          deal={deal}
                          onClick={() => setSelectedDealId(deal.id)}
                          onDragStart={(e) => handleDragStart(e, deal.id)}
                          isDragging={draggedDealId === deal.id}
                          stageClosed={stage.is_closed}
                        />
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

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

export default Pipeline
