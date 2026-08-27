import React, { useState, useEffect } from 'react'
import {
  Search,
  Filter,
  Plus,
  Eye,
  Trash2,
  Users,
  Baby,
  Calendar,
  Phone,
  Mail,
  Sun,
  Moon,
  ChevronDown,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { dealService, stageService, teamService } from '@/services/crm'
import { formatDateBR } from '@/lib/formatters'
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
import { useToast } from '@/hooks/use-toast'
import type { Deal, PipelineStage, TeamMember } from '@/types/crm'

export const Deals: React.FC = () => {
  const { team } = useAuth()
  const { toast } = useToast()

  const [deals, setDeals] = useState<Deal[]>([])
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [members, setMembers] = useState<TeamMember[]>([])
  const [loading, setLoading] = useState(true)

  // Filters
  const [searchQuery, setSearchQuery] = useState('')
  const [stageFilter, setStageFilter] = useState<string>('all')
  const [gradeFilter, setGradeFilter] = useState<string>('all')
  const [shiftFilter, setShiftFilter] = useState<string>('all')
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
    if (stageFilter !== 'all' && deal.stage !== stageFilter) return false
    if (gradeFilter !== 'all' && deal.grade !== gradeFilter) return false
    if (shiftFilter !== 'all' && deal.shift !== shiftFilter) return false
    if (ownerFilter !== 'all' && deal.owner !== ownerFilter) return false

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim()
      const matchTitle = deal.title?.toLowerCase().includes(q)
      const matchChild = deal.child_name?.toLowerCase().includes(q)
      const matchFather = deal.father_name?.toLowerCase().includes(q)
      const matchMother = deal.mother_name?.toLowerCase().includes(q)
      const matchContact = deal.contact_name?.toLowerCase().includes(q)
      const matchEmail = deal.contact_email?.toLowerCase().includes(q)
      const matchPhone = deal.contact_phone?.toLowerCase().includes(q)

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
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Famílias & Alunos</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {filteredDeals.length} registros
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Gestão completa e busca de famílias interessadas em matrícula
          </p>
        </div>

        <Button
          onClick={() => setCreateModalOpen(true)}
          className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Nova Família</span>
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5">
          {/* Search */}
          <div className="md:col-span-2 relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por criança, pai, mãe, telefone..."
              className="pl-8.5 h-9 text-xs bg-slate-50"
            />
          </div>

          {/* Grade filter */}
          <Select value={gradeFilter} onValueChange={setGradeFilter}>
            <SelectTrigger className="h-9 text-xs bg-slate-50">
              <SelectValue placeholder="Todas as Séries" />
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
            <SelectTrigger className="h-9 text-xs bg-slate-50">
              <SelectValue placeholder="Todos os Turnos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os Turnos</SelectItem>
              <SelectItem value="matutino">Matutino</SelectItem>
              <SelectItem value="vespertino">Vespertino</SelectItem>
            </SelectContent>
          </Select>

          {/* Stage filter */}
          <Select value={stageFilter} onValueChange={setStageFilter}>
            <SelectTrigger className="h-9 text-xs bg-slate-50">
              <SelectValue placeholder="Todas as Etapas" />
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
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Criança / Aluno
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Série & Turno
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Responsáveis
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Contato Principal
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Etapa do Funil
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Visita</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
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
                  <p className="text-xs font-medium">Nenhuma família encontrada</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Tente ajustar os filtros ou cadastre uma nova família.
                  </p>
                </TableCell>
              </TableRow>
            ) : (
              filteredDeals.map((deal) => {
                const stage = stages.find((s) => s.id === deal.stage)

                return (
                  <TableRow
                    key={deal.id}
                    onClick={() => setSelectedDealId(deal.id)}
                    className="cursor-pointer hover:bg-slate-50/70 transition-colors"
                  >
                    {/* Criança */}
                    <TableCell className="py-3">
                      <div>
                        <span className="text-xs font-bold text-slate-900 block truncate">
                          {deal.child_name || deal.title}
                        </span>
                        {deal.child_name && deal.title !== deal.child_name && (
                          <span className="text-[11px] text-slate-400 block truncate">
                            {deal.title}
                          </span>
                        )}
                      </div>
                    </TableCell>

                    {/* Série & Turno */}
                    <TableCell className="py-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {deal.grade ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                            {deal.grade}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs">-</span>
                        )}
                        {deal.shift && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 inline-flex items-center gap-1">
                            {deal.shift === 'matutino' ? (
                              <Sun className="w-2.5 h-2.5 text-amber-500" />
                            ) : (
                              <Moon className="w-2.5 h-2.5 text-indigo-500" />
                            )}
                            <span className="capitalize">{deal.shift}</span>
                          </span>
                        )}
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
                          <span className="text-slate-400 text-xs">-</span>
                        )}
                      </div>
                    </TableCell>

                    {/* Contato Principal */}
                    <TableCell className="py-3">
                      <div className="text-xs">
                        <span className="font-medium text-slate-800 block truncate">
                          {deal.contact_name || '-'}
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                          {deal.contact_phone && <span>{deal.contact_phone}</span>}
                        </div>
                      </div>
                    </TableCell>

                    {/* Etapa */}
                    <TableCell className="py-3">
                      <span
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full text-white shadow-2xs"
                        style={{ backgroundColor: stage?.color || '#3B82F6' }}
                      >
                        {stage?.name || 'Contato Inicial'}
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
                        <span className="text-slate-300">-</span>
                      )}
                    </TableCell>

                    {/* Ações */}
                    <TableCell className="py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedDealId(deal.id)}
                        className="h-7 text-xs text-teal-600 hover:text-teal-700 hover:bg-teal-50 px-2.5 font-semibold"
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
