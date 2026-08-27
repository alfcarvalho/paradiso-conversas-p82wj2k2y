import React, { useState, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Search,
  Download,
  Plus,
  Briefcase,
  ChevronRight,
  ArrowUpDown,
  Filter,
  Calendar,
  DollarSign,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService, stageService, teamService } from '@/services/crm'
import { formatBRL, formatDateBR, getInitials } from '@/lib/formatters'
import { DealDetailDrawer } from '@/components/DealDetailDrawer'
import { CreateDealModal } from '@/components/CreateDealModal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import type { Deal, PipelineStage, TeamMember } from '@/types/crm'

export const Deals: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()

  const [deals, setDeals] = useState<Deal[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)

  // Filters persisted via URL query params
  const searchQuery = searchParams.get('q') || ''
  const stageFilter = searchParams.get('stage') || 'all'
  const ownerFilter = searchParams.get('owner') || 'all'
  const sortBy = searchParams.get('sort') || 'updated' // 'value-asc', 'value-desc', 'date-asc', 'date-desc', 'updated'

  // Selected deal for drawer
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)

  const loadData = async () => {
    if (!team) return
    try {
      const [fetchedDeals, fetchedStages, fetchedMembers] = await Promise.all([
        dealService.getDeals(team.id),
        stageService.getStages(team.id),
        teamService.getMembers(team.id),
      ])
      setDeals(fetchedDeals)
      setStages(fetchedStages)
      setMembers(fetchedMembers)
    } catch (err) {
      console.error('Error loading deals list:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team])

  const updateFilters = (key: string, value: string) => {
    const newParams = new URLSearchParams(searchParams)
    if (!value || value === 'all') {
      newParams.delete(key)
    } else {
      newParams.set(key, value)
    }
    setSearchParams(newParams)
  }

  // Filtered & sorted deals
  const filteredDeals = useMemo(() => {
    return deals
      .filter((deal) => {
        // Search
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase()
          const matchTitle = deal.title.toLowerCase().includes(q)
          const matchComp = deal.company.toLowerCase().includes(q)
          const matchContact = deal.contact_name && deal.contact_name.toLowerCase().includes(q)
          if (!matchTitle && !matchComp && !matchContact) return false
        }

        // Stage
        if (stageFilter !== 'all' && deal.stage !== stageFilter) {
          return false
        }

        // Owner
        if (ownerFilter !== 'all' && deal.owner !== ownerFilter) {
          return false
        }

        return true
      })
      .sort((a, b) => {
        if (sortBy === 'value-desc') return (b.value || 0) - (a.value || 0)
        if (sortBy === 'value-asc') return (a.value || 0) - (b.value || 0)
        if (sortBy === 'date-asc') {
          const da = a.expected_close_date
            ? new Date(a.expected_close_date).getTime()
            : 9999999999999
          const db = b.expected_close_date
            ? new Date(b.expected_close_date).getTime()
            : 9999999999999
          return da - db
        }
        if (sortBy === 'date-desc') {
          const da = a.expected_close_date ? new Date(a.expected_close_date).getTime() : 0
          const db = b.expected_close_date ? new Date(b.expected_close_date).getTime() : 0
          return db - da
        }
        return new Date(b.updated).getTime() - new Date(a.updated).getTime()
      })
  }, [deals, searchQuery, stageFilter, ownerFilter, sortBy])

  // Export CSV client-side
  const handleExportCSV = () => {
    if (filteredDeals.length === 0) {
      toast({
        title: 'Sem dados',
        description: 'Não há registros correspondentes para exportar.',
      })
      return
    }

    const headers = [
      'Título',
      'Empresa',
      'Valor (BRL)',
      'Etapa',
      'Responsável',
      'Contato',
      'E-mail',
      'Telefone',
      'Fechamento Previsto',
      'Criado em',
    ]

    const stageMap = new Map(stages.map((s) => [s.id, s.name]))
    const memberMap = new Map(members.map((m) => [m.user, m.expand?.user?.name || '']))

    const rows = filteredDeals.map((d) => [
      `"${(d.title || '').replace(/"/g, '""')}"`,
      `"${(d.company || '').replace(/"/g, '""')}"`,
      `"${formatBRL(d.value || 0)}"`,
      `"${stageMap.get(d.stage) || ''}"`,
      `"${d.owner ? memberMap.get(d.owner) || '' : ''}"`,
      `"${(d.contact_name || '').replace(/"/g, '""')}"`,
      `"${d.contact_email || ''}"`,
      `"${d.contact_phone || ''}"`,
      `"${formatDateBR(d.expected_close_date)}"`,
      `"${formatDateBR(d.created)}"`,
    ])

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n')

    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `nexo-crm-negocios-${new Date().toISOString().slice(0, 10)}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    toast({
      title: 'CSV exportado!',
      description: `${filteredDeals.length} negócios exportados com sucesso.`,
    })
  }

  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages])

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Negócios Cadastrados</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tabela completa com filtros por etapa, responsável e exportação em CSV.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            onClick={handleExportCSV}
            className="text-xs font-semibold h-10 px-3.5 rounded-xl border-slate-200 text-slate-700 hover:bg-slate-50 flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>Exportar CSV</span>
          </Button>

          <Button
            onClick={() => setCreateModalOpen(true)}
            className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-10 px-4 rounded-xl shadow-md shadow-teal-700/20 flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Negócio</span>
          </Button>
        </div>
      </div>

      {/* Toolbar / Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row items-center gap-3 justify-between">
        <div className="flex-1 w-full md:w-auto relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => updateFilters('q', e.target.value)}
            placeholder="Filtrar por título, empresa ou contato..."
            className="pl-9 h-9 text-xs bg-slate-50/50 border-slate-200"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {/* Stage filter */}
          <Select value={stageFilter} onValueChange={(val) => updateFilters('stage', val)}>
            <SelectTrigger className="h-9 text-xs min-w-[150px] bg-white">
              <SelectValue placeholder="Todas as etapas" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as etapas</SelectItem>
              {stages.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: s.color }} />
                    <span>{s.name}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Owner filter */}
          <Select value={ownerFilter} onValueChange={(val) => updateFilters('owner', val)}>
            <SelectTrigger className="h-9 text-xs min-w-[150px] bg-white">
              <SelectValue placeholder="Todos os membros" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os responsáveis</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.user} value={m.user}>
                  {m.expand?.user?.name || m.expand?.user?.email || 'Membro'}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Sort */}
          <Select value={sortBy} onValueChange={(val) => updateFilters('sort', val)}>
            <SelectTrigger className="h-9 text-xs min-w-[140px] bg-white">
              <ArrowUpDown className="w-3.5 h-3.5 mr-1 text-slate-400" />
              <SelectValue placeholder="Ordenar por" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="updated">Mais recentes</SelectItem>
              <SelectItem value="value-desc">Maior valor (R$)</SelectItem>
              <SelectItem value="value-asc">Menor valor (R$)</SelectItem>
              <SelectItem value="date-asc">Fechamento próximo</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Desktop Table View */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {filteredDeals.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center justify-center">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
              <Briefcase className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">Nenhum negócio encontrado</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm">
              Não encontramos oportunidades com os filtros selecionados. Tente ajustar a busca ou
              crie um novo negócio.
            </p>
            <Button
              onClick={() => setCreateModalOpen(true)}
              className="mt-4 bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-9 rounded-lg"
            >
              Criar negócio
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/75 text-slate-500 font-bold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-4">Nome & Empresa</th>
                  <th className="py-3 px-4">Valor</th>
                  <th className="py-3 px-4">Etapa</th>
                  <th className="py-3 px-4">Responsável</th>
                  <th className="py-3 px-4">Fechamento</th>
                  <th className="py-3 px-4 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDeals.map((deal) => {
                  const stage = stageMap.get(deal.stage)
                  const isOverdue =
                    deal.expected_close_date &&
                    new Date(deal.expected_close_date) < new Date() &&
                    !stage?.is_closed

                  return (
                    <tr
                      key={deal.id}
                      onClick={() => setSelectedDealId(deal.id)}
                      className="hover:bg-teal-50/30 transition-colors cursor-pointer group"
                    >
                      {/* Name & Company */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
                          {deal.title}
                        </div>
                        <div className="text-[11px] text-slate-400 font-medium mt-0.5">
                          {deal.company}
                        </div>
                      </td>

                      {/* Value */}
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">
                        {formatBRL(deal.value)}
                      </td>

                      {/* Stage Badge */}
                      <td className="py-3 px-4">
                        {stage ? (
                          <span
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
                            style={{
                              backgroundColor: `${stage.color}18`,
                              color: stage.color,
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: stage.color }}
                            />
                            {stage.name}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Owner */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-slate-100 text-teal-700 font-bold text-[10px] flex items-center justify-center flex-shrink-0 border border-slate-200">
                            {getInitials(deal.expand?.owner?.name)}
                          </div>
                          <span className="text-slate-700 font-medium truncate max-w-[120px]">
                            {deal.expand?.owner?.name || 'Não atribuído'}
                          </span>
                        </div>
                      </td>

                      {/* Close Date */}
                      <td className="py-3 px-4">
                        <span
                          className={`font-medium ${
                            isOverdue ? 'text-rose-600 font-semibold' : 'text-slate-600'
                          }`}
                        >
                          {formatDateBR(deal.expected_close_date)}
                        </span>
                      </td>

                      {/* Chevron */}
                      <td className="py-3 px-4 text-right">
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-teal-600 inline-block transition-transform group-hover:translate-x-0.5" />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Drawer */}
      <DealDetailDrawer
        dealId={selectedDealId}
        stages={stages}
        members={members}
        onClose={() => setSelectedDealId(null)}
        onDealUpdated={loadData}
      />

      {/* Create Modal */}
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
