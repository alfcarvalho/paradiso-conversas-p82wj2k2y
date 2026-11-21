import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  Bot,
  Settings as SettingsIcon,
  Plus,
  Trash2,
  Layers,
  Save,
  Sparkles,
  Image as ImageIcon,
  GraduationCap,
  Upload,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Calendar,
  Sun,
  Moon,
  Clock,
  Edit2,
  Info,
  Tags as TagsIcon,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import {
  stageService,
  teamService,
  schoolStructureService,
  rdConversasService,
  whatsappOfficialService,
  dealService,
  getPocketBaseFileUrl,
} from '@/services/crm'
import type { RdConversasStatusResponse } from '@/services/crm'
import type { RdContact, WhatsAppOfficialStatus } from '@/types/crm'
import * as XLSX from 'xlsx'
import {
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  CheckCircle,
  XCircle,
  Users,
  Download,
  UserPlus,
  Search,
  CheckSquare,
  Square,
  Building2,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  Sparkles as SparklesIcon,
  Copy,
  Check,
  KeyRound,
  Hash,
  Globe2,
  AlertTriangle,
  HelpCircle,
  ExternalLink,
  Send,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import type {
  PipelineStage,
  SchoolGrade,
  SchoolClass,
  SchoolSegment,
  SchoolShift,
} from '@/types/crm'

export const Settings: React.FC = () => {
  const { team, role, refreshAuth, canManageSettingsAndTeam } = useAuth()
  const { toast } = useToast()

  const [loading, setLoading] = useState(true)

  // Tab 1: General & Funnel
  const [stages, setStages] = useState<PipelineStage[]>([])
  const [automationsEnabled, setAutomationsEnabled] = useState(false)
  const [newStageName, setNewStageName] = useState('')
  const [newStageColor, setNewStageColor] = useState('#3B82F6')
  const [newStageFollowup, setNewStageFollowup] = useState('2')
  const [addingStage, setAddingStage] = useState(false)

  // Tab 2: Identity & Branding
  const [teamName, setTeamName] = useState('')
  const [teamDescription, setTeamDescription] = useState('')
  const [savingBrand, setSavingBrand] = useState(false)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string>('')

  // Tab 3: Grades & Classes (Módulo 10)
  const [grades, setGrades] = useState<SchoolGrade[]>([])
  const [classes, setClasses] = useState<SchoolClass[]>([])
  const [loadingStructure, setLoadingStructure] = useState(false)

  // Tab 4: WhatsApp Oficial (Meta Cloud API)
  const [officialStatus, setOfficialStatus] = useState<WhatsAppOfficialStatus | null>(null)
  const [loadingOfficialStatus, setLoadingOfficialStatus] = useState(false)
  const [savingOfficialSettings, setSavingOfficialSettings] = useState(false)
  const [testingOfficialSend, setTestingOfficialSend] = useState(false)
  const [officialAccessToken, setOfficialAccessToken] = useState('')
  const [officialPhoneNumberId, setOfficialPhoneNumberId] = useState('')
  const [officialAppSecret, setOfficialAppSecret] = useState('')
  const [officialVerifyToken, setOfficialVerifyToken] = useState('nexo_whatsapp_token_2026')
  const [officialBusinessAccountId, setOfficialBusinessAccountId] = useState('')
  const [officialTestPhone, setOfficialTestPhone] = useState('')
  const [officialTestMessage, setOfficialTestMessage] = useState(
    'Olá! Mensagem de teste enviada diretamente pelo WhatsApp Oficial da escola (Meta Cloud API).',
  )
  const [copiedWebhook, setCopiedWebhook] = useState(false)
  const [copiedVerifyToken, setCopiedVerifyToken] = useState(false)

  // Tab 5: RD Station Conversas Status (Histórico / Legado)
  const [rdStatus, setRdStatus] = useState<RdConversasStatusResponse | null>(null)
  const [loadingRdStatus, setLoadingRdStatus] = useState(false)
  const [testingRdSend, setTestingRdSend] = useState(false)
  const [testPhone, setTestPhone] = useState('')
  const [testMessage, setTestMessage] = useState(
    'Olá! Mensagem de teste enviada pelo Vínculo via RD Station Conversas.',
  )

  // Tab 6: RD Contacts Download & Import (Histórico)
  const [rdContacts, setRdContacts] = useState<RdContact[]>([])
  const [loadingRdContacts, setLoadingRdContacts] = useState(false)
  const [hasFetchedContacts, setHasFetchedContacts] = useState(false)
  const [contactsSearchTerm, setContactsSearchTerm] = useState('')
  const [selectedContactIds, setSelectedContactIds] = useState<Set<string>>(new Set())
  const [importingDeals, setImportingDeals] = useState(false)
  const [importProgress, setImportProgress] = useState<{ current: number; total: number } | null>(
    null,
  )

  const checkOfficialStatus = async () => {
    if (!team) return
    setLoadingOfficialStatus(true)
    try {
      const res = await whatsappOfficialService.getStatus(team.id)
      setOfficialStatus(res)
      if (res.verify_token) {
        setOfficialVerifyToken(res.verify_token)
      }
      if (res.phone_number_id && !officialPhoneNumberId) {
        setOfficialPhoneNumberId(res.phone_number_id)
      }
    } catch (err: any) {
      setOfficialStatus({
        configured: false,
        connected: false,
        status_code: 'ERROR',
        status_label: 'Erro',
        message: err.message || 'Erro ao consultar status da Cloud API da Meta',
      })
    } finally {
      setLoadingOfficialStatus(false)
    }
  }

  const handleSaveOfficialSettings = async () => {
    if (!team) return
    if (!officialAccessToken.trim() && !officialStatus?.has_token) {
      toast({
        variant: 'destructive',
        title: 'Token obrigatório',
        description: 'Informe o Token de Acesso da Meta Cloud API.',
      })
      return
    }
    if (!officialPhoneNumberId.trim() && !officialStatus?.has_phone_number_id) {
      toast({
        variant: 'destructive',
        title: 'Phone Number ID obrigatório',
        description: 'Informe o Phone Number ID gerado pela Meta.',
      })
      return
    }

    setSavingOfficialSettings(true)
    try {
      // Token e App Secret NÃO são enviados daqui: eles vivem nos secrets do
      // servidor (WHATSAPP_TOKEN / WHATSAPP_APP_SECRET). Mandar pelo navegador
      // colocaria o segredo no banco de novo — foi exatamente o furo corrigido.
      // Mantemos os campos na tela apenas como conferência visual do que já
      // está ativo no servidor.
      await whatsappOfficialService.saveSettings({
        team_id: team.id,
        access_token: '',
        phone_number_id: officialPhoneNumberId.trim(),
        app_secret: '',
        verify_token: officialVerifyToken.trim() || 'nexo_whatsapp_token_2026',
        business_account_id: officialBusinessAccountId.trim(),
      })

      setOfficialAccessToken('')
      setOfficialAppSecret('')

      toast({
        title: 'Número salvo com sucesso 🔒',
        description:
          'Token e App Secret ficam nos secrets do servidor, não no banco. Se o status abaixo continuar "Pendente", falta configurar WHATSAPP_TOKEN no painel de secrets do projeto.',
      })

      // Re-validate connection right after saving
      await checkOfficialStatus()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar configurações',
        description: err.message || 'Não foi possível gravar as credenciais da Meta.',
      })
    } finally {
      setSavingOfficialSettings(false)
    }
  }

  const handleTestOfficialSendMessage = async () => {
    const cleanPhone = officialTestPhone.replace(/\D/g, '')
    if (!cleanPhone) {
      toast({
        variant: 'destructive',
        title: 'Número obrigatório',
        description: 'Digite o número do WhatsApp com DDD para o teste.',
      })
      return
    }

    setTestingOfficialSend(true)
    try {
      await whatsappOfficialService.sendMessage({
        phone: cleanPhone,
        message: officialTestMessage,
        team_id: team?.id,
        name: 'Teste de Conexão',
      })

      toast({
        title: 'Teste enviado com sucesso! 💬',
        description: `Mensagem entregue via WhatsApp Oficial da Meta para +55${cleanPhone}.`,
      })
    } catch (err: any) {
      console.warn('Erro teste WhatsApp Oficial:', err)
      toast({
        variant: 'destructive',
        title: 'Falha no teste de envio',
        description:
          err.code === 'WHATSAPP_WINDOW_CLOSED'
            ? 'Janela de 24h fechada no WhatsApp para este número. Envie uma mensagem do seu celular para o número da escola primeiro e repita o teste.'
            : err.message || 'Verifique se o token de acesso e Phone Number ID são válidos.',
      })
    } finally {
      setTestingOfficialSend(false)
    }
  }

  const handleCopyWebhookUrl = () => {
    const url = officialStatus?.webhook_url?.startsWith('http')
      ? officialStatus.webhook_url
      : `${window.location.origin}${officialStatus?.webhook_url || '/backend/v1/whatsapp/webhook'}`
    navigator.clipboard.writeText(url)
    setCopiedWebhook(true)
    toast({
      title: 'URL do Webhook copiada! 📋',
      description: 'Cole esta URL no painel da Meta for Developers em WhatsApp > Configuração.',
    })
    setTimeout(() => setCopiedWebhook(false), 2500)
  }

  const handleCopyVerifyToken = () => {
    const token = officialVerifyToken || officialStatus?.verify_token || 'nexo_whatsapp_token_2026'
    navigator.clipboard.writeText(token)
    setCopiedVerifyToken(true)
    toast({
      title: 'Verify Token copiado! 📋',
      description: 'Cole no campo "Verificar token" do painel da Meta.',
    })
    setTimeout(() => setCopiedVerifyToken(false), 2500)
  }

  const checkRdStatus = async () => {
    setLoadingRdStatus(true)
    try {
      const res = await rdConversasService.getStatus()
      setRdStatus(res)
    } catch (err: any) {
      setRdStatus({
        configured: false,
        connected: false,
        message: err.message || 'Erro ao consultar status do RD Conversas',
      })
    } finally {
      setLoadingRdStatus(false)
    }
  }

  // Fetch RD Contacts from Backend Endpoint
  const handleFetchRdContacts = async () => {
    setLoadingRdContacts(true)
    try {
      const res = await rdConversasService.getContacts()
      const list = res.contacts || []
      setRdContacts(list)
      setHasFetchedContacts(true)
      // Select all by default
      setSelectedContactIds(new Set(list.map((c) => c.id)))
      toast({
        title: 'Contatos sincronizados! 👥',
        description: `${list.length} contatos encontrados no RD Station Conversas.`,
      })
    } catch (err: any) {
      console.error('Erro ao buscar contatos RD:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao buscar contatos',
        description:
          err.message ||
          'Não foi possível obter os contatos do RD Conversas. Verifique a chave de API.',
      })
    } finally {
      setLoadingRdContacts(false)
    }
  }

  // Toggle selection for a single contact
  const handleToggleSelectContact = (id: string) => {
    setSelectedContactIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // Toggle select all filtered
  const handleToggleSelectAll = (filteredList: RdContact[]) => {
    const allFilteredSelected = filteredList.every((c) => selectedContactIds.has(c.id))
    if (allFilteredSelected) {
      setSelectedContactIds((prev) => {
        const next = new Set(prev)
        filteredList.forEach((c) => next.delete(c.id))
        return next
      })
    } else {
      setSelectedContactIds((prev) => {
        const next = new Set(prev)
        filteredList.forEach((c) => next.add(c.id))
        return next
      })
    }
  }

  // Export RD Contacts to Excel (.xlsx)
  const handleExportExcel = () => {
    const listToExport =
      selectedContactIds.size > 0
        ? rdContacts.filter((c) => selectedContactIds.has(c.id))
        : rdContacts

    if (listToExport.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nenhum contato para exportar',
        description: 'Busque os contatos ou selecione pelo menos um contato para exportar.',
      })
      return
    }

    const rows = listToExport.map((c) => {
      const cf = c.custom_fields || {}
      return {
        Nome: c.name || '',
        Celular: c.phone || '',
        'E-mail': c.email || '',
        Endereço: c.address || '',
        Cidade: c.city || '',
        Estado: c.state || '',
        CEP: c.zip || '',
        Empresa: c.company || '',
        Cargo: c.role || '',
        'Nome Criança/Aluno':
          cf.nome_crianca ||
          cf['@nome_crianca'] ||
          cf.child_name ||
          cf.nome_aluno ||
          cf['@nome_aluno'] ||
          '',
        'Data Nascimento':
          cf.data_nascimento ||
          cf['@data_nascimento'] ||
          cf.child_dob ||
          cf.nascimento ||
          cf['@nascimento'] ||
          '',
        Série: cf.serie || cf['@serie'] || cf.grade || cf['@grade'] || '',
        Turno: cf.turno || cf['@turno'] || cf.shift || cf['@shift'] || '',
        'Período Letivo':
          cf.periodo_letivo || cf['@periodo_letivo'] || cf.ano_letivo || cf['@ano_letivo'] || '',
        'Tipo Atendimento':
          cf.tipo_atendimento ||
          cf['@tipo_atendimento'] ||
          cf.rematricula ||
          cf['@rematricula'] ||
          '',
      }
    })

    const worksheet = XLSX.utils.json_to_sheet(rows)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Contatos RD')

    const dateStr = new Date().toISOString().split('T')[0]
    const fileName = `contatos_rd_conversas_${dateStr}.xlsx`
    XLSX.writeFile(workbook, fileName)

    toast({
      title: 'Planilha Excel gerada! 📊',
      description: `${listToExport.length} contatos exportados com sucesso para ${fileName}.`,
    })
  }

  // Import selected RD Contacts into CRM Deals
  const handleImportToCrm = async () => {
    if (!team) return

    const contactsToImport =
      selectedContactIds.size > 0
        ? rdContacts.filter((c) => selectedContactIds.has(c.id))
        : rdContacts

    if (contactsToImport.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nenhum contato selecionado',
        description: 'Selecione pelo menos um contato para importar para o CRM.',
      })
      return
    }

    // Resolve initial stage: "Contato" or first stage
    const sortedStages = [...stages].sort((a, b) => a.position - b.position)
    const initialStage =
      sortedStages.find((s) => {
        const nameLower = s.name.toLowerCase()
        return (
          nameLower.includes('contato') ||
          nameLower.includes('inicial') ||
          nameLower.includes('lead') ||
          nameLower.includes('primeiro')
        )
      }) || sortedStages[0]

    if (!initialStage) {
      toast({
        variant: 'destructive',
        title: 'Nenhuma etapa de funil encontrada',
        description: 'Cadastre ao menos uma etapa de funil antes de importar.',
      })
      return
    }

    setImportingDeals(true)
    setImportProgress({ current: 0, total: contactsToImport.length })

    try {
      const result = await dealService.importRdContacts(
        team.id,
        contactsToImport,
        initialStage.id,
        (current, total) => {
          setImportProgress({ current, total })
        },
      )

      toast({
        title: 'Importação concluída com sucesso! 🚀',
        description: `${result.imported} importados • ${result.skipped} duplicados ignorados${result.errors > 0 ? ` • ${result.errors} com erro` : ''}.`,
      })
    } catch (err: any) {
      console.error('Erro na importação de contatos:', err)
      toast({
        variant: 'destructive',
        title: 'Erro durante a importação',
        description: err.message || 'Falha ao importar contatos para o CRM.',
      })
    } finally {
      setImportingDeals(false)
      setImportProgress(null)
    }
  }

  const handleTestRdSendMessage = async () => {
    const cleanPhone = testPhone.replace(/\D/g, '')
    if (!cleanPhone) {
      toast({
        variant: 'destructive',
        title: 'Número obrigatório',
        description: 'Digite o número do WhatsApp com DDD para o teste.',
      })
      return
    }

    setTestingRdSend(true)
    try {
      const res = await rdConversasService.sendMessage({
        phone: cleanPhone,
        message: testMessage,
        name: 'Contato de Teste',
      })

      toast({
        title: 'Teste enviado com sucesso! 🎉',
        description: `Mensagem entregue via RD Conversas para +55${cleanPhone}.`,
      })
    } catch (err: any) {
      console.warn('Erro teste RD:', err)
      toast({
        variant: 'destructive',
        title: 'Falha no teste de envio',
        description:
          err.message ||
          'Verifique se o contato já iniciou conversa no WhatsApp (janela 24h) ou se o token está ativo.',
      })
    } finally {
      setTestingRdSend(false)
    }
  }

  // Add Grade Form
  const [newGradeName, setNewGradeName] = useState('')
  const [newGradeSegment, setNewGradeSegment] = useState<SchoolSegment>('Infantil')
  const [newGradeOrder, setNewGradeOrder] = useState<number>(1)
  const [newGradeCapacity, setNewGradeCapacity] = useState<number>(16)
  const [newGradeEntryAge, setNewGradeEntryAge] = useState<number | string>(3)
  const [newGradeCutoff, setNewGradeCutoff] = useState('03-31')
  const [savingGrade, setSavingGrade] = useState(false)

  // Edit Grade Modal
  const [editingGrade, setEditingGrade] = useState<SchoolGrade | null>(null)
  const [editGradeName, setEditGradeName] = useState('')
  const [editGradeSegment, setEditGradeSegment] = useState<SchoolSegment>('Infantil')
  const [editGradeOrder, setEditGradeOrder] = useState<number>(1)
  const [editGradeCapacity, setEditGradeCapacity] = useState<number>(16)
  const [editGradeEntryAge, setEditGradeEntryAge] = useState<number | string>(3)
  const [editGradeCutoff, setEditGradeCutoff] = useState('03-31')

  // Add / Edit Class Modal
  const [addClassGradeId, setAddClassGradeId] = useState<string | null>(null)
  const [editingClass, setEditingClass] = useState<SchoolClass | null>(null)
  const [newClassName, setNewClassName] = useState('Turma A')
  const [newClassShift, setNewClassShift] = useState<SchoolShift>('matutino')
  const [newClassCapacity, setNewClassCapacity] = useState<number>(16)
  const [savingClass, setSavingClass] = useState(false)
  const [reordering, setReordering] = useState(false)

  const loadData = async () => {
    if (!team) return
    setLoading(true)
    try {
      const [stgs, grds, clss] = await Promise.all([
        stageService.getStagesByTeam(team.id),
        schoolStructureService.getGradesByTeam(team.id),
        schoolStructureService.getClassesByTeam(team.id),
      ])
      setStages(stgs)
      setGrades(grds)
      setClasses(clss)
      setAutomationsEnabled(team.automations_enabled ?? true)
      setTeamName(team.name || '')
      setTeamDescription(team.description || '')

      if (team.logo) {
        setLogoPreview(getPocketBaseFileUrl('teams', team.id, team.logo))
      }
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar configurações',
        description: 'Não foi possível carregar os dados.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    checkOfficialStatus()
    checkRdStatus()
  }, [team?.id])

  // Update default capacity and entry age when segment changes
  const handleSegmentChange = (segment: SchoolSegment) => {
    setNewGradeSegment(segment)
    if (segment === 'Infantil') {
      setNewGradeCapacity(16)
      setNewGradeEntryAge(3)
    } else if (segment === 'Fundamental 1') {
      setNewGradeCapacity(22)
      setNewGradeEntryAge(6)
    } else if (segment === 'Fundamental 2') {
      setNewGradeCapacity(22)
      setNewGradeEntryAge(11)
    } else if (segment === 'Médio') {
      setNewGradeCapacity(25)
      setNewGradeEntryAge(15)
    }
  }

  // Handle Logo file pick
  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (file.size > 2 * 1024 * 1024) {
      toast({
        variant: 'destructive',
        title: 'Arquivo muito grande',
        description: 'O logotipo deve ter no máximo 2MB (PNG, JPG ou SVG).',
      })
      return
    }

    setLogoFile(file)
    const reader = new FileReader()
    reader.onload = () => {
      setLogoPreview(reader.result as string)
    }
    reader.readAsDataURL(file)
  }

  // Save Identity & Branding (Módulo 6)
  const handleSaveBrand = async () => {
    if (!team || !teamName.trim()) return
    setSavingBrand(true)
    try {
      const formData = new FormData()
      formData.append('name', teamName.trim())
      formData.append('description', teamDescription.trim())
      if (logoFile) {
        formData.append('logo', logoFile)
      }

      const updated = await teamService.updateTeam(team.id, formData)
      await refreshAuth()

      // Update favicon if logo exists
      if (updated.logo) {
        const logoUrl = getPocketBaseFileUrl('teams', updated.id, updated.logo)
        const favicon = document.querySelector("link[rel*='icon']") as HTMLLinkElement
        if (favicon) {
          favicon.href = logoUrl
        }
      }

      toast({
        title: 'Identidade da escola atualizada!',
        description: 'O logotipo e nome foram aplicados em toda a plataforma.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar',
        description: err.message || 'Não foi possível salvar a identidade.',
      })
    } finally {
      setSavingBrand(false)
    }
  }

  // Toggle automations
  const handleToggleAutomations = async (checked: boolean) => {
    if (!team) return
    setAutomationsEnabled(checked)
    try {
      await teamService.updateTeam(team.id, { automations_enabled: checked })
      await refreshAuth()
      toast({
        title: 'Automação atualizada',
        description: checked ? 'Automações ativadas.' : 'Automações desativadas.',
      })
    } catch {
      setAutomationsEnabled(!checked)
    }
  }

  // Add Stage
  const handleAddStage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newStageName.trim()) return

    setAddingStage(true)
    try {
      const highestPos = stages.reduce((max, s) => Math.max(max, s.position), 0)
      const days = parseInt(newStageFollowup, 10)
      const created = await stageService.createStage(team.id, {
        name: newStageName.trim(),
        color: newStageColor,
        position: highestPos + 1,
        is_closed: false,
        follow_up_after_days: isNaN(days) ? null : days,
      })

      setStages((prev) => [...prev, created])
      setNewStageName('')
      toast({
        title: 'Etapa criada!',
        description: `"${created.name}" foi adicionada ao funil.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar etapa',
        description: 'Não foi possível adicionar a nova etapa.',
      })
    } finally {
      setAddingStage(false)
    }
  }

  const handleDeleteStage = async (id: string, name: string) => {
    try {
      await stageService.deleteStage(id)
      setStages((prev) => prev.filter((s) => s.id !== id))
      toast({
        title: 'Etapa excluída',
        description: `"${name}" foi removida.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir etapa',
        description: 'Verifique se não há famílias vinculadas a esta etapa.',
      })
    }
  }

  // --- MÓDULO 10: SÉRIES E TURMAS ---
  const handleAddGrade = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newGradeName.trim()) return
    setSavingGrade(true)
    try {
      const highestOrder = grades.reduce((max, g) => Math.max(max, g.order), 0)
      const parsedAge =
        typeof newGradeEntryAge === 'string' ? parseInt(newGradeEntryAge, 10) : newGradeEntryAge
      const created = await schoolStructureService.createGrade({
        team: team.id,
        name: newGradeName.trim(),
        segment: newGradeSegment,
        order: highestOrder + 1,
        capacity: newGradeCapacity,
        entry_age: isNaN(parsedAge) ? undefined : parsedAge,
        cutoff_date: newGradeCutoff.trim() || '03-31',
      })

      // Create default Turma A for this grade
      await schoolStructureService.createClass({
        team: team.id,
        grade: created.id,
        name: 'Turma A',
        shift: 'matutino',
        capacity: newGradeCapacity,
      })

      await loadData()
      setNewGradeName('')
      toast({
        title: 'Série adicionada com sucesso!',
        description: `${created.name} (${created.segment}) adicionada com idade de corte e capacidade de ${created.capacity} vagas.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao adicionar série',
        description: err.message || 'Não foi possível criar a série.',
      })
    } finally {
      setSavingGrade(false)
    }
  }

  const handleUpdateGrade = async () => {
    if (!editingGrade) return
    try {
      const parsedAge =
        typeof editGradeEntryAge === 'string' ? parseInt(editGradeEntryAge, 10) : editGradeEntryAge
      await schoolStructureService.updateGrade(editingGrade.id, {
        name: editGradeName.trim(),
        segment: editGradeSegment,
        order: editGradeOrder,
        capacity: editGradeCapacity,
        entry_age: isNaN(parsedAge) ? undefined : parsedAge,
        cutoff_date: editGradeCutoff.trim() || '03-31',
      })
      await loadData()
      setEditingGrade(null)
      toast({
        title: 'Série atualizada!',
        description: 'As alterações de série, turno e data de corte foram salvas.',
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar série',
        description: err.message || 'Não foi possível atualizar.',
      })
    }
  }

  // Move grade Up / Down in progression sequence
  const handleMoveGrade = async (gradeIndex: number, direction: 'up' | 'down') => {
    if (reordering) return
    const sorted = [...grades].sort((a, b) => a.order - b.order)
    const targetIndex = direction === 'up' ? gradeIndex - 1 : gradeIndex + 1
    if (targetIndex < 0 || targetIndex >= sorted.length) return

    setReordering(true)
    try {
      // Swap elements
      const current = sorted[gradeIndex]
      const neighbor = sorted[targetIndex]
      sorted[gradeIndex] = neighbor
      sorted[targetIndex] = current

      // Re-assign 1..N order
      const updates = sorted.map((g, idx) => ({ id: g.id, order: idx + 1 }))
      await schoolStructureService.reorderGrades(updates)

      // Optimistic UI update
      setGrades(
        sorted.map((g, idx) => ({
          ...g,
          order: idx + 1,
        })),
      )

      toast({
        title: 'Ordem de progressão atualizada!',
        description: `"${current.name}" foi movida para a posição ${targetIndex + 1}.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao reordenar',
        description: err.message || 'Não foi possível salvar a nova ordem.',
      })
      await loadData()
    } finally {
      setReordering(false)
    }
  }

  const handleDeleteGrade = async (grade: SchoolGrade) => {
    if (!team) return
    try {
      await schoolStructureService.deleteGrade(grade.id, team.id)
      setGrades((prev) => prev.filter((g) => g.id !== grade.id))
      toast({
        title: 'Série removida',
        description: `${grade.name} foi removida.`,
      })
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Não é possível excluir esta série',
        description:
          err.message || 'Esta série tem alunos vinculados. Realoque-os antes de excluir.',
      })
    }
  }

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !newClassName.trim()) return
    setSavingClass(true)
    try {
      if (editingClass) {
        // Edit existing class
        await schoolStructureService.updateClass(editingClass.id, {
          name: newClassName.trim(),
          shift: newClassShift,
          capacity: newClassCapacity,
        })
        toast({
          title: 'Turma atualizada!',
          description: `Turma "${newClassName}" atualizada com sucesso.`,
        })
      } else if (addClassGradeId) {
        // Create new class
        await schoolStructureService.createClass({
          team: team.id,
          grade: addClassGradeId,
          name: newClassName.trim(),
          shift: newClassShift,
          capacity: newClassCapacity,
        })
        toast({
          title: 'Turma criada!',
          description: `Nova turma "${newClassName}" (${newClassShift}) adicionada.`,
        })
      }
      await loadData()
      setAddClassGradeId(null)
      setEditingClass(null)
      setNewClassName('Turma B')
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao salvar turma',
        description: err.message || 'Não foi possível salvar a turma.',
      })
    } finally {
      setSavingClass(false)
    }
  }

  const handleDeleteClass = async (classId: string) => {
    try {
      await schoolStructureService.deleteClass(classId)
      setClasses((prev) => prev.filter((c) => c.id !== classId))
      toast({
        title: 'Turma excluída',
        description: 'A turma foi removida.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao excluir turma',
        description: 'Não foi possível excluir a turma.',
      })
    }
  }

  const isAdmin = canManageSettingsAndTeam

  return (
    <div className="max-w-5xl space-y-6 pb-12">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <SettingsIcon className="w-5 h-5 text-teal-600" />
          <span>Configurações da Escola & Estrutura Pedagógica</span>
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Identidade visual (Módulo 6), Séries e Turmas com progressão de vagas (Módulo 10) e funil
          de captação
        </p>
      </div>

      {/* Atalhos de admin: Agente de WhatsApp e Regras de tags */}
      {isAdmin && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Link
            to="/configuracoes/agente"
            className="flex items-center gap-4 rounded-2xl border border-teal-200 bg-teal-50/60 p-4 shadow-xs transition-colors hover:bg-teal-100/60"
          >
            <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                Agente de WhatsApp
                <Sparkles className="w-3.5 h-3.5 text-teal-600" />
              </p>
              <p className="text-xs text-slate-500">
                Calibração e bases de conhecimento do atendimento automático
              </p>
            </div>
            <ArrowUp className="w-4 h-4 text-teal-600 -rotate-45" />
          </Link>
          <Link
            to="/configuracoes/regras-tags"
            className="flex items-center gap-4 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-xs transition-colors hover:bg-amber-100/60"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center shrink-0">
              <TagsIcon className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-slate-900">Regras de tags</p>
              <p className="text-xs text-slate-500">
                Tags automáticas das conversas — ligar/desligar e recalcular
              </p>
            </div>
            <ArrowUp className="w-4 h-4 text-amber-600 -rotate-45" />
          </Link>
        </div>
      )}

      <Tabs defaultValue="identity" className="space-y-4">
        <TabsList className="bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
          <TabsTrigger
            value="identity"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Identidade & Branding (Módulo 6)</span>
          </TabsTrigger>
          <TabsTrigger
            value="grades"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Séries, Turmas & Vagas (Módulo 10)</span>
          </TabsTrigger>
          <TabsTrigger
            value="pipeline"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Funil de Captação & Follow-ups</span>
          </TabsTrigger>
          <TabsTrigger
            value="whatsapp-official"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5 shadow-2xs"
          >
            <MessageSquare className="w-3.5 h-3.5 text-teal-200" />
            <span>WhatsApp Oficial (Meta Cloud API)</span>
          </TabsTrigger>
          <TabsTrigger
            value="rdconversas"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5 opacity-80"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>WhatsApp RD (Legado)</span>
          </TabsTrigger>
          <TabsTrigger
            value="rdcontacts"
            className="text-xs font-semibold data-[state=active]:bg-teal-600 data-[state=active]:text-white rounded-lg flex items-center gap-1.5 opacity-80"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Contatos RD (Histórico)</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: IDENTIDADE & BRANDING (MÓDULO 6) */}
        <TabsContent value="identity" className="space-y-4 m-0">
          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <CardTitle className="text-base text-slate-800">Identidade da Escola</CardTitle>
              <CardDescription className="text-xs">
                Logotipo e nome da instituição exibidos na barra lateral, login e favicon
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Logo Upload & Preview */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-6 p-4 bg-slate-50 rounded-2xl border border-slate-200/80">
                <div className="shrink-0 flex flex-col items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    Preview em Tempo Real
                  </span>
                  <div className="w-24 h-24 rounded-2xl bg-white border-2 border-dashed border-slate-300 flex items-center justify-center overflow-hidden shadow-xs relative">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
                        alt="Logo da Escola"
                        className="w-full h-full object-contain p-2"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 flex items-center justify-center text-white font-black text-2xl shadow-sm">
                        N
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {logoPreview ? 'Logo personalizado' : 'Ícone "N" padrão'}
                  </span>
                </div>

                <div className="flex-1 space-y-3">
                  <div>
                    <Label className="text-xs font-bold text-slate-700">Upload de Logotipo</Label>
                    <p className="text-[11px] text-slate-500 mb-2">
                      Formatos aceitos: PNG, JPG ou SVG. Tamanho máximo recomendado: 2MB.
                    </p>
                    {isAdmin && (
                      <div className="flex items-center gap-3">
                        <label className="cursor-pointer">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/svg+xml,image/webp"
                            onChange={handleLogoChange}
                            className="hidden"
                          />
                          <div className="h-9 px-4 text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-xl flex items-center gap-1.5 shadow-2xs">
                            <Upload className="w-3.5 h-3.5 text-teal-600" />
                            <span>Selecionar Imagem</span>
                          </div>
                        </label>
                        {logoFile && (
                          <span className="text-xs text-emerald-700 font-medium truncate max-w-xs">
                            Arquivo selecionado: {logoFile.name}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* School Name & Description */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Nome Oficial da Escola
                  </Label>
                  <Input
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    disabled={!isAdmin}
                    placeholder="Ex: Colégio Horizonte"
                    className="h-10 text-xs bg-slate-50 rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Slogan / Unidade</Label>
                  <Input
                    value={teamDescription}
                    onChange={(e) => setTeamDescription(e.target.value)}
                    disabled={!isAdmin}
                    placeholder="Ex: Unidade Jardins • Ensino Bilíngue"
                    className="h-10 text-xs bg-slate-50 rounded-xl"
                  />
                </div>
              </div>

              {isAdmin && (
                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <Button
                    onClick={handleSaveBrand}
                    disabled={savingBrand}
                    className="h-10 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl shadow-xs flex items-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    <span>{savingBrand ? 'Salvando Alterações…' : 'Salvar Identidade Visual'}</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: SÉRIES, TURMAS E VAGAS (MÓDULO 10 & AJUSTES) */}
        <TabsContent value="grades" className="space-y-4 m-0">
          {/* Card Info Regra de Corte & Progressão */}
          <div className="p-4 bg-teal-50/70 rounded-2xl border border-teal-200 flex items-start gap-3">
            <Info className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
            <div className="text-xs text-teal-900 space-y-1">
              <span className="font-bold block">
                Ordenação de Séries, Múltiplas Turmas por Turno e Data de Corte:
              </span>
              <p className="leading-relaxed text-[11px] text-teal-800">
                • <strong>Ordenação:</strong> use as setas ↑ ↓ para definir a sequência. Na
                rematrícula, o aluno avança para a série de ordem seguinte mantendo o mesmo turno.
                <br />• <strong>Múltiplas turmas no mesmo turno:</strong> você pode cadastrar
                quantas turmas desejar no turno Matutino (ex: Turma A e Turma B) ou Vespertino
                (Turma C).
                <br />• <strong>Data de Corte:</strong> a idade que a criança completa até 31 de
                março (ou data configurada) define a sugestão automática e avisos na importação.
              </p>
            </div>
          </div>

          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="text-base text-slate-800 flex items-center justify-between">
                <span>Estrutura de Séries & Turmas</span>
                <span className="text-xs font-bold px-2.5 py-0.5 bg-teal-50 text-teal-700 border border-teal-200 rounded-full">
                  {grades.length} séries cadastradas
                </span>
              </CardTitle>
              <CardDescription className="text-xs">
                Defina a sequência de progressão automática de rematrícula, idade de entrada, data
                de corte e turmas por turno
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Add Grade Form */}
              {isAdmin && (
                <form
                  onSubmit={handleAddGrade}
                  className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3"
                >
                  <span className="text-xs font-bold text-slate-800 block">
                    + Adicionar Nova Série Escolar
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs font-semibold text-slate-700">Nome da Série</Label>
                      <Input
                        value={newGradeName}
                        onChange={(e) => setNewGradeName(e.target.value)}
                        placeholder="Ex: Infantil III ou 1º Ano"
                        required
                        className="h-9 text-xs bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Segmento</Label>
                      <Select
                        value={newGradeSegment}
                        onValueChange={(val: SchoolSegment) => handleSegmentChange(val)}
                      >
                        <SelectTrigger className="h-9 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Infantil">Infantil (16 vagas)</SelectItem>
                          <SelectItem value="Fundamental 1">Fundamental 1 (22 vagas)</SelectItem>
                          <SelectItem value="Fundamental 2">Fundamental 2 (22 vagas)</SelectItem>
                          <SelectItem value="Médio">Médio (25 vagas)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Idade de Entrada
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        max="25"
                        value={newGradeEntryAge}
                        onChange={(e) => setNewGradeEntryAge(e.target.value)}
                        placeholder="Ex: 3"
                        className="h-9 text-xs bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">Data de Corte</Label>
                      <Select value={newGradeCutoff} onValueChange={setNewGradeCutoff}>
                        <SelectTrigger className="h-9 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="03-31">31 de Março (Padrão MEC)</SelectItem>
                          <SelectItem value="06-30">30 de Junho</SelectItem>
                          <SelectItem value="12-31">31 de Dezembro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="space-y-1 w-48">
                      <Label className="text-xs font-semibold text-slate-700">
                        Capacidade Total da Série
                      </Label>
                      <Input
                        type="number"
                        min="1"
                        value={newGradeCapacity}
                        onChange={(e) => setNewGradeCapacity(parseInt(e.target.value, 10) || 16)}
                        className="h-9 text-xs bg-white"
                      />
                    </div>

                    <Button
                      type="submit"
                      disabled={savingGrade}
                      className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl self-end"
                    >
                      {savingGrade ? 'Salvando…' : 'Adicionar Série'}
                    </Button>
                  </div>
                </form>
              )}

              {/* Grades & Classes Tree List */}
              <div className="space-y-4">
                {[...grades]
                  .sort((a, b) => a.order - b.order)
                  .map((grade, idx, sortedArr) => {
                    const gradeClasses = classes.filter((c) => c.grade === grade.id)
                    const totalClassCapacity = gradeClasses.reduce((sum, c) => sum + c.capacity, 0)
                    const isConcluinte = idx === sortedArr.length - 1
                    const isFirst = idx === 0

                    // Agrupamento de turmas por turno
                    const matutinoClasses = gradeClasses.filter((c) => c.shift === 'matutino')
                    const vespertinoClasses = gradeClasses.filter((c) => c.shift === 'vespertino')
                    const integralClasses = gradeClasses.filter((c) => c.shift === 'integral')

                    const cutoffDisplay =
                      grade.cutoff_date === '03-31' || !grade.cutoff_date
                        ? '31 de março'
                        : grade.cutoff_date.split('-').reverse().join('/')

                    return (
                      <div
                        key={grade.id}
                        className="p-4 rounded-2xl bg-white border border-slate-200/90 shadow-2xs space-y-3 hover:border-teal-300/80 transition-all"
                      >
                        {/* Header da Série com Ordenação */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                          <div className="flex items-center gap-3">
                            {/* Botoes de Reordenação */}
                            {isAdmin && (
                              <div className="flex flex-col items-center gap-0.5 shrink-0">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={isFirst || reordering}
                                  onClick={() => handleMoveGrade(idx, 'up')}
                                  className="h-5 w-6 p-0 text-slate-400 hover:text-teal-600 hover:bg-teal-50 disabled:opacity-20"
                                  title="Subir ordem (progressão)"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </Button>
                                <span className="w-6 h-5 rounded bg-slate-100 text-slate-800 font-mono font-bold text-xs flex items-center justify-center">
                                  {grade.order}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  disabled={isConcluinte || reordering}
                                  onClick={() => handleMoveGrade(idx, 'down')}
                                  className="h-5 w-6 p-0 text-slate-400 hover:text-teal-600 hover:bg-teal-50 disabled:opacity-20"
                                  title="Descer ordem (progressão)"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            )}

                            <div>
                              <div className="flex items-center flex-wrap gap-2">
                                <span className="font-bold text-sm text-slate-900">
                                  {grade.name}
                                </span>
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200">
                                  {grade.segment}
                                </span>
                                {typeof grade.entry_age === 'number' && (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 flex items-center gap-1">
                                    <Calendar className="w-3 h-3 text-blue-600" />
                                    Entrada: {grade.entry_age} anos até {cutoffDisplay}
                                  </span>
                                )}
                                {isConcluinte && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-100 text-purple-800">
                                    Concluinte (Última Série)
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] text-slate-500 block mt-0.5">
                                Capacidade da Série: <strong>{grade.capacity} vagas</strong> •
                                Turmas alocadas: {totalClassCapacity} vagas
                              </span>
                            </div>
                          </div>

                          {isAdmin && (
                            <div className="flex items-center gap-1.5 self-end sm:self-center">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setEditingClass(null)
                                  setAddClassGradeId(grade.id)
                                  setNewClassName(
                                    `Turma ${String.fromCharCode(65 + gradeClasses.length)}`,
                                  )
                                  setNewClassShift('matutino')
                                  setNewClassCapacity(
                                    Math.ceil(
                                      grade.capacity / Math.max(1, gradeClasses.length + 1),
                                    ),
                                  )
                                }}
                                className="h-7 text-xs text-teal-700 border-teal-200 hover:bg-teal-50 px-2.5 font-semibold"
                              >
                                <Plus className="w-3 h-3 mr-1" />
                                Nova Turma
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setEditingGrade(grade)
                                  setEditGradeName(grade.name)
                                  setEditGradeSegment(grade.segment)
                                  setEditGradeOrder(grade.order)
                                  setEditGradeCapacity(grade.capacity)
                                  setEditGradeEntryAge(grade.entry_age ?? '')
                                  setEditGradeCutoff(grade.cutoff_date || '03-31')
                                }}
                                className="h-7 text-xs text-slate-600 hover:text-slate-900 px-2"
                              >
                                Editar
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteGrade(grade)}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          )}
                        </div>

                        {/* Agrupamento de Turmas por Turno */}
                        <div className="space-y-3 pt-1">
                          {gradeClasses.length === 0 ? (
                            <div className="text-[11px] text-slate-400 italic p-2 bg-slate-50 rounded-xl">
                              Nenhuma turma cadastrada nesta série. Clique em "+ Nova Turma" para
                              adicionar.
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                              {/* TURNO MATUTINO */}
                              {matutinoClasses.length > 0 && (
                                <div className="p-3 bg-amber-50/40 rounded-xl border border-amber-200/70 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-amber-900 flex items-center gap-1.5 uppercase tracking-wider">
                                      <Sun className="w-3.5 h-3.5 text-amber-600" />
                                      Turno Matutino ({matutinoClasses.length})
                                    </span>
                                  </div>
                                  <div className="space-y-1.5">
                                    {matutinoClasses.map((cl) => (
                                      <div
                                        key={cl.id}
                                        className="p-2 rounded-lg bg-white border border-amber-200/60 flex items-center justify-between text-xs shadow-2xs"
                                      >
                                        <div>
                                          <span className="font-bold text-slate-800">
                                            {cl.name}
                                          </span>
                                          <span className="text-[10px] text-slate-500 block">
                                            {cl.capacity} vagas
                                          </span>
                                        </div>
                                        {isAdmin && (
                                          <div className="flex items-center gap-1">
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              onClick={() => {
                                                setEditingClass(cl)
                                                setAddClassGradeId(grade.id)
                                                setNewClassName(cl.name)
                                                setNewClassShift(cl.shift)
                                                setNewClassCapacity(cl.capacity)
                                              }}
                                              className="h-6 w-6 p-0 text-slate-400 hover:text-slate-700"
                                            >
                                              <Edit2 className="w-3 h-3" />
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              onClick={() => handleDeleteClass(cl.id)}
                                              className="h-6 w-6 p-0 text-slate-400 hover:text-rose-600"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </Button>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* TURNO VESPERTINO */}
                              {vespertinoClasses.length > 0 && (
                                <div className="p-3 bg-indigo-50/40 rounded-xl border border-indigo-200/70 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-indigo-900 flex items-center gap-1.5 uppercase tracking-wider">
                                      <Moon className="w-3.5 h-3.5 text-indigo-600" />
                                      Turno Vespertino ({vespertinoClasses.length})
                                    </span>
                                  </div>
                                  <div className="space-y-1.5">
                                    {vespertinoClasses.map((cl) => (
                                      <div
                                        key={cl.id}
                                        className="p-2 rounded-lg bg-white border border-indigo-200/60 flex items-center justify-between text-xs shadow-2xs"
                                      >
                                        <div>
                                          <span className="font-bold text-slate-800">
                                            {cl.name}
                                          </span>
                                          <span className="text-[10px] text-slate-500 block">
                                            {cl.capacity} vagas
                                          </span>
                                        </div>
                                        {isAdmin && (
                                          <div className="flex items-center gap-1">
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              onClick={() => {
                                                setEditingClass(cl)
                                                setAddClassGradeId(grade.id)
                                                setNewClassName(cl.name)
                                                setNewClassShift(cl.shift)
                                                setNewClassCapacity(cl.capacity)
                                              }}
                                              className="h-6 w-6 p-0 text-slate-400 hover:text-slate-700"
                                            >
                                              <Edit2 className="w-3 h-3" />
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              onClick={() => handleDeleteClass(cl.id)}
                                              className="h-6 w-6 p-0 text-slate-400 hover:text-rose-600"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </Button>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {/* TURNO INTEGRAL */}
                              {integralClasses.length > 0 && (
                                <div className="p-3 bg-teal-50/40 rounded-xl border border-teal-200/70 space-y-2">
                                  <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-bold text-teal-900 flex items-center gap-1.5 uppercase tracking-wider">
                                      <Clock className="w-3.5 h-3.5 text-teal-600" />
                                      Turno Integral ({integralClasses.length})
                                    </span>
                                  </div>
                                  <div className="space-y-1.5">
                                    {integralClasses.map((cl) => (
                                      <div
                                        key={cl.id}
                                        className="p-2 rounded-lg bg-white border border-teal-200/60 flex items-center justify-between text-xs shadow-2xs"
                                      >
                                        <div>
                                          <span className="font-bold text-slate-800">
                                            {cl.name}
                                          </span>
                                          <span className="text-[10px] text-slate-500 block">
                                            {cl.capacity} vagas
                                          </span>
                                        </div>
                                        {isAdmin && (
                                          <div className="flex items-center gap-1">
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              onClick={() => {
                                                setEditingClass(cl)
                                                setAddClassGradeId(grade.id)
                                                setNewClassName(cl.name)
                                                setNewClassShift(cl.shift)
                                                setNewClassCapacity(cl.capacity)
                                              }}
                                              className="h-6 w-6 p-0 text-slate-400 hover:text-slate-700"
                                            >
                                              <Edit2 className="w-3 h-3" />
                                            </Button>
                                            <Button
                                              variant="ghost"
                                              size="sm"
                                              onClick={() => handleDeleteClass(cl.id)}
                                              className="h-6 w-6 p-0 text-slate-400 hover:text-rose-600"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </Button>
                                          </div>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: CONTATOS RD STATION CONVERSAS */}
        <TabsContent value="rdcontacts" className="space-y-4 m-0">
          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <CardTitle className="text-base text-slate-800 flex items-center gap-2">
                    <Users className="w-5 h-5 text-teal-600" />
                    <span>Contatos & Leads do RD Station Conversas</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Busque contatos históricos do WhatsApp/RD Conversas, visualize em tabela,
                    exporte para Excel e importe automaticamente para a etapa "Contato" do CRM com
                    deduplicação.
                  </CardDescription>
                </div>

                {/* Actions Toolbar */}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    onClick={handleFetchRdContacts}
                    disabled={loadingRdContacts || importingDeals}
                    className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingRdContacts ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {loadingRdContacts ? 'Buscando contatos...' : 'Buscar contatos do RD'}
                    </span>
                  </Button>

                  {rdContacts.length > 0 && (
                    <>
                      <Button
                        variant="outline"
                        onClick={handleExportExcel}
                        disabled={loadingRdContacts || importingDeals}
                        className="h-9 text-xs font-semibold text-slate-700 border-slate-300 hover:bg-slate-50 flex items-center gap-1.5 rounded-xl shadow-2xs"
                      >
                        <Download className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Exportar Excel (.xlsx)</span>
                      </Button>

                      {isAdmin && (
                        <Button
                          onClick={handleImportToCrm}
                          disabled={
                            loadingRdContacts ||
                            importingDeals ||
                            (selectedContactIds.size === 0 && rdContacts.length === 0)
                          }
                          className="h-9 text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs"
                        >
                          <UserPlus className="w-3.5 h-3.5 text-teal-400" />
                          <span>
                            {importingDeals
                              ? `Importando (${importProgress?.current || 0}/${importProgress?.total || 0})...`
                              : `Importar para o CRM (${selectedContactIds.size || rdContacts.length})`}
                          </span>
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Progress Bar when importing */}
              {importingDeals && importProgress && (
                <div className="p-4 bg-teal-50 rounded-2xl border border-teal-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-teal-900">
                    <span className="flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-teal-600" />
                      Importando negócios para o funil do CRM...
                    </span>
                    <span>
                      {importProgress.current} de {importProgress.total} (
                      {Math.round(
                        (importProgress.current / Math.max(1, importProgress.total)) * 100,
                      )}
                      %)
                    </span>
                  </div>
                  <div className="w-full bg-teal-200 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-teal-600 h-full transition-all duration-300"
                      style={{
                        width: `${Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100)}%`,
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-teal-700">
                    Criando negócios na etapa "Contato" e verificando duplicidades por telefone.
                  </p>
                </div>
              )}

              {/* State 1: No fetch yet */}
              {!hasFetchedContacts && !loadingRdContacts && (
                <div className="p-12 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-teal-100 text-teal-700 flex items-center justify-center mx-auto shadow-2xs">
                    <Users className="w-6 h-6" />
                  </div>
                  <div className="max-w-md mx-auto space-y-1">
                    <h3 className="text-sm font-bold text-slate-800">
                      Sincronize os contatos do RD Station Conversas
                    </h3>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Clique no botão <strong>"Buscar contatos do RD"</strong> para carregar
                      automaticamente todos os clientes e conversas registrados no WhatsApp.
                    </p>
                  </div>
                  <Button
                    onClick={handleFetchRdContacts}
                    className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl shadow-xs"
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                    Buscar contatos agora
                  </Button>
                </div>
              )}

              {/* State 2: Contacts loaded */}
              {hasFetchedContacts && (
                <div className="space-y-4">
                  {/* Search and Summary bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="flex items-center gap-3">
                      <div className="relative w-64">
                        <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-slate-400" />
                        <Input
                          value={contactsSearchTerm}
                          onChange={(e) => setContactsSearchTerm(e.target.value)}
                          placeholder="Buscar por nome, telefone, e-mail, cidade..."
                          className="h-8 pl-8 text-xs bg-white rounded-lg"
                        />
                      </div>
                      <span className="text-xs text-slate-600 font-medium">
                        Total:{' '}
                        <strong className="text-slate-900 font-bold">{rdContacts.length}</strong>{' '}
                        contatos
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-600">
                        Selecionados:{' '}
                        <strong className="text-teal-700 font-bold">
                          {selectedContactIds.size}
                        </strong>{' '}
                        de {rdContacts.length}
                      </span>
                    </div>
                  </div>

                  {/* Filtered List */}
                  {(() => {
                    const term = contactsSearchTerm.toLowerCase().trim()
                    const filtered = rdContacts.filter((c) => {
                      if (!term) return true
                      const cf = c.custom_fields || {}
                      const cfValues = Object.values(cf)
                        .map((v) => String(v || '').toLowerCase())
                        .join(' ')
                      return (
                        c.name.toLowerCase().includes(term) ||
                        c.phone.toLowerCase().includes(term) ||
                        c.email.toLowerCase().includes(term) ||
                        c.city.toLowerCase().includes(term) ||
                        c.state.toLowerCase().includes(term) ||
                        c.company.toLowerCase().includes(term) ||
                        c.role.toLowerCase().includes(term) ||
                        c.address.toLowerCase().includes(term) ||
                        cfValues.includes(term)
                      )
                    })

                    const allFilteredSelected =
                      filtered.length > 0 && filtered.every((c) => selectedContactIds.has(c.id))

                    if (filtered.length === 0) {
                      return (
                        <div className="p-8 text-center bg-slate-50 rounded-xl text-xs text-slate-500">
                          Nenhum contato encontrado para o termo pesquisado.
                        </div>
                      )
                    }

                    return (
                      <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                        <div className="overflow-x-auto max-h-[480px]">
                          <table className="w-full text-left text-xs text-slate-700">
                            <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 sticky top-0 z-10">
                              <tr>
                                <th className="p-3 w-10 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSelectAll(filtered)}
                                    className="text-slate-600 hover:text-teal-700 flex items-center justify-center mx-auto"
                                    title={
                                      allFilteredSelected
                                        ? 'Desmarcar todos'
                                        : 'Selecionar todos os filtrados'
                                    }
                                  >
                                    {allFilteredSelected ? (
                                      <CheckSquare className="w-4 h-4 text-teal-600" />
                                    ) : (
                                      <Square className="w-4 h-4 text-slate-400" />
                                    )}
                                  </button>
                                </th>
                                <th className="p-3">Nome do Contato</th>
                                <th className="p-3">Celular / WhatsApp</th>
                                <th className="p-3">E-mail</th>
                                <th className="p-3">Campos Personalizados (Aluno/Série/Turno)</th>
                                <th className="p-3">Cidade / UF</th>
                                <th className="p-3">Empresa / Cargo</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                              {filtered.map((contact) => {
                                const isSelected = selectedContactIds.has(contact.id)
                                const cf = contact.custom_fields || {}
                                const child =
                                  cf.nome_crianca ||
                                  cf['@nome_crianca'] ||
                                  cf.child_name ||
                                  cf.nome_aluno ||
                                  cf['@nome_aluno'] ||
                                  ''
                                const grade =
                                  cf.serie || cf['@serie'] || cf.grade || cf['@grade'] || ''
                                const shift =
                                  cf.turno || cf['@turno'] || cf.shift || cf['@shift'] || ''
                                const dob =
                                  cf.data_nascimento ||
                                  cf['@data_nascimento'] ||
                                  cf.child_dob ||
                                  cf.nascimento ||
                                  cf['@nascimento'] ||
                                  ''
                                const periodo =
                                  cf.periodo_letivo ||
                                  cf['@periodo_letivo'] ||
                                  cf.ano_letivo ||
                                  cf['@ano_letivo'] ||
                                  ''
                                const tipoAtendimento =
                                  cf.tipo_atendimento ||
                                  cf['@tipo_atendimento'] ||
                                  cf.rematricula ||
                                  cf['@rematricula'] ||
                                  ''

                                return (
                                  <tr
                                    key={contact.id}
                                    onClick={() => handleToggleSelectContact(contact.id)}
                                    className={`cursor-pointer transition-colors hover:bg-teal-50/40 ${
                                      isSelected ? 'bg-teal-50/20' : ''
                                    }`}
                                  >
                                    <td
                                      className="p-3 text-center"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        handleToggleSelectContact(contact.id)
                                      }}
                                    >
                                      {isSelected ? (
                                        <CheckSquare className="w-4 h-4 text-teal-600 mx-auto" />
                                      ) : (
                                        <Square className="w-4 h-4 text-slate-300 mx-auto" />
                                      )}
                                    </td>
                                    <td className="p-3">
                                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                        <span>{contact.name || 'Sem nome'}</span>
                                      </div>
                                    </td>
                                    <td className="p-3">
                                      {contact.phone ? (
                                        <span className="font-mono text-[11px] text-slate-700 flex items-center gap-1">
                                          <Phone className="w-3 h-3 text-teal-600" />
                                          {contact.phone}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400 italic text-[11px]">—</span>
                                      )}
                                    </td>
                                    <td className="p-3">
                                      {contact.email ? (
                                        <span className="text-slate-600 flex items-center gap-1 truncate max-w-[180px]">
                                          <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                                          {contact.email}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400 italic text-[11px]">—</span>
                                      )}
                                    </td>
                                    <td className="p-3">
                                      {child ||
                                      grade ||
                                      shift ||
                                      dob ||
                                      periodo ||
                                      tipoAtendimento ? (
                                        <div className="space-y-0.5 text-[11px]">
                                          {child && (
                                            <div className="font-semibold text-teal-800 flex items-center gap-1">
                                              <span>👶 {child}</span>
                                              {dob && (
                                                <span className="text-[10px] text-slate-500 font-normal">
                                                  ({dob})
                                                </span>
                                              )}
                                            </div>
                                          )}
                                          {(grade || shift) && (
                                            <div className="text-slate-600 text-[10px]">
                                              {[
                                                grade ? `Série: ${grade}` : '',
                                                shift ? `Turno: ${shift}` : '',
                                              ]
                                                .filter(Boolean)
                                                .join(' • ')}
                                            </div>
                                          )}
                                          {(periodo || tipoAtendimento) && (
                                            <div className="text-slate-500 text-[10px]">
                                              {[
                                                periodo ? `Período: ${periodo}` : '',
                                                tipoAtendimento ? `Tipo: ${tipoAtendimento}` : '',
                                              ]
                                                .filter(Boolean)
                                                .join(' • ')}
                                            </div>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 italic text-[11px]">—</span>
                                      )}
                                    </td>
                                    <td className="p-3">
                                      {contact.city || contact.state ? (
                                        <span className="flex items-center gap-1 text-slate-700">
                                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                          {[contact.city, contact.state]
                                            .filter(Boolean)
                                            .join(' / ')}
                                        </span>
                                      ) : (
                                        <span className="text-slate-400 italic text-[11px]">—</span>
                                      )}
                                    </td>
                                    <td className="p-3">
                                      {contact.company || contact.role ? (
                                        <div className="text-[11px]">
                                          {contact.company && (
                                            <span className="font-medium text-slate-800 block">
                                              {contact.company}
                                            </span>
                                          )}
                                          {contact.role && (
                                            <span className="text-slate-500 block">
                                              {contact.role}
                                            </span>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-slate-400 italic text-[11px]">—</span>
                                      )}
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>{' '}
                          </table>
                        </div>
                      </div>
                    )
                  })()}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: WHATSAPP OFICIAL (META CLOUD API) */}
        <TabsContent value="whatsapp-official" className="space-y-4 m-0">
          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base text-slate-800 flex items-center gap-2">
                    <MessageSquare className="w-5 h-5 text-teal-600" />
                    <span>WhatsApp Oficial da Escola (Meta Cloud API)</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Conexão direta ao WhatsApp Business da escola via API oficial da Meta: recepção
                    de leads com rodízio (round-robin) e envios com contingência.
                  </CardDescription>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={checkOfficialStatus}
                  disabled={loadingOfficialStatus}
                  className="h-8 text-xs font-semibold text-slate-700 border-slate-300 hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-teal-600 ${loadingOfficialStatus ? 'animate-spin' : ''}`}
                  />
                  <span>{loadingOfficialStatus ? 'Testando...' : 'Testar Conexão'}</span>
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Status Banner */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Status da Conexão */}
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-teal-600" />
                      Status da Conexão
                    </span>
                    {officialStatus?.connected ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Online & Autenticado
                      </span>
                    ) : officialStatus?.configured ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Configurado
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        Pendente
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {officialStatus?.message || 'Aguardando inserção das credenciais da Meta.'}
                  </p>
                  {officialStatus?.tested_at && (
                    <div className="text-[10px] text-slate-400">
                      Última verificação:{' '}
                      {new Date(officialStatus.tested_at).toLocaleString('pt-BR')}
                    </div>
                  )}
                </div>

                {/* Número Conectado */}
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Phone className="w-4 h-4 text-teal-600" />
                    Número Oficial
                  </span>
                  <div className="text-sm font-bold text-slate-800">
                    {officialStatus?.display_phone_number ||
                      officialStatus?.phone_number_id ||
                      'Nenhum número ativo'}
                  </div>
                  {officialStatus?.verified_name && (
                    <div className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      Nome verificado: {officialStatus.verified_name}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500">
                    ID do Número:{' '}
                    <code className="bg-slate-200 px-1 py-0.5 rounded font-mono text-[10px]">
                      {officialStatus?.phone_number_id || 'Não informado'}
                    </code>
                  </p>
                </div>

                {/* Entrada Automática de Leads */}
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-2">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-teal-600" />
                    Entrada & Rodízio
                  </span>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Mensagens novas criam negócios na etapa <strong>Contato</strong> e são
                    distribuídas em <strong>round-robin</strong> entre os membros ativos da equipe.
                  </p>
                  <span className="text-[10px] font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full inline-block border border-teal-200">
                    Anti-duplicação ativo por telefone
                  </span>
                </div>
              </div>

              {/* Guia dos 4 Valores da Meta */}
              <div className="p-4 bg-teal-50/60 rounded-2xl border border-teal-200/80 space-y-3">
                <div className="flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-teal-700 shrink-0" />
                  <span className="text-xs font-bold text-teal-900">
                    Instruções: parâmetros da Meta for Developers para a integração e segurança
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-[11px] text-teal-900">
                  <div className="p-2.5 bg-white/80 rounded-xl border border-teal-200/60 space-y-1">
                    <span className="font-bold flex items-center gap-1 text-teal-800">
                      <KeyRound className="w-3.5 h-3.5 text-teal-600" /> 1. Token de Acesso
                    </span>
                    <p className="text-slate-600 leading-relaxed">
                      Token permanente do Sistema ou temporário gerado no aplicativo Meta em{' '}
                      <strong>WhatsApp &gt; Início da API</strong>. Salvo de forma segura no backend
                      (nunca exposto no frontend).
                    </p>
                  </div>
                  <div className="p-2.5 bg-white/80 rounded-xl border border-teal-200/60 space-y-1">
                    <span className="font-bold flex items-center gap-1 text-teal-800">
                      <Hash className="w-3.5 h-3.5 text-teal-600" /> 2. Phone Number ID
                    </span>
                    <p className="text-slate-600 leading-relaxed">
                      Identificador numérico do telefone da escola gerado no painel da Meta (ex:{' '}
                      <code className="font-mono">109283746501928</code>). Mensagens só entram se
                      houver match exato deste ID.
                    </p>
                  </div>
                  <div className="p-2.5 bg-white/80 rounded-xl border border-teal-200/60 space-y-1">
                    <span className="font-bold flex items-center gap-1 text-teal-800">
                      <Globe2 className="w-3.5 h-3.5 text-teal-600" /> 3. Verify Token
                    </span>
                    <p className="text-slate-600 leading-relaxed">
                      Palavra-chave secreta para validar o handshake GET do webhook na configuração
                      da Meta.
                    </p>
                  </div>
                  <div className="p-2.5 bg-white/80 rounded-xl border border-teal-200/60 space-y-1">
                    <span className="font-bold flex items-center gap-1 text-teal-800">
                      <ShieldCheck className="w-3.5 h-3.5 text-teal-600" /> 4. App Secret (Meta)
                    </span>
                    <p className="text-slate-600 leading-relaxed">
                      Chave secreta do app em <strong>Configurações do App &gt; Básico</strong>.
                      Quando preenchida, o webhook exige assinatura HMAC-SHA256 (rejeita 401 se
                      inválida). Se vazia, aceita com aviso nos logs.
                    </p>
                  </div>
                </div>
              </div>

              {/* URL do Webhook com Botão Copiar */}
              <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-teal-300 flex items-center gap-1.5">
                    <Globe2 className="w-4 h-4" />
                    URL do Webhook da Meta (Copie e cole no painel da Meta)
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Evento obrigatório: <strong>messages</strong>
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">
                  No painel da Meta for Developers &gt; WhatsApp &gt; Configuração &gt; Webhook,
                  clique em <strong>Editar</strong> e cole:
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                  <div className="flex-1 bg-slate-800/90 border border-slate-700 rounded-xl px-3 py-2 font-mono text-xs text-teal-200 break-all select-all">
                    {officialStatus?.webhook_url?.startsWith('http')
                      ? officialStatus.webhook_url
                      : `${typeof window !== 'undefined' ? window.location.origin : ''}${officialStatus?.webhook_url || '/backend/v1/whatsapp/webhook'}`}
                  </div>
                  <Button
                    type="button"
                    onClick={handleCopyWebhookUrl}
                    className="h-9 text-xs bg-teal-600 hover:bg-teal-500 text-white font-semibold flex items-center gap-1.5 shrink-0 rounded-xl"
                  >
                    {copiedWebhook ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedWebhook ? 'Copiado!' : 'Copiar URL'}</span>
                  </Button>
                </div>
              </div>

              {/* Formulário de Credenciais */}
              {isAdmin && (
                <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-teal-600" />
                      Credenciais da Cloud API da Meta (Salvas com segurança no servidor)
                    </h3>
                    {officialStatus?.source && (
                      <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full font-mono">
                        Origem:{' '}
                        {officialStatus.source === 'environment'
                          ? 'Variável de Ambiente'
                          : 'Coleção Segura'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5 md:col-span-2">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                        <span>Token de Acesso da Meta (WHATSAPP_TOKEN)</span>
                        {officialStatus?.has_token && (
                          <span className="text-[10px] text-emerald-600 font-normal">
                            ✓ Token já cadastrado no servidor (preencha apenas se for trocar)
                          </span>
                        )}
                      </Label>
                      <Input
                        type="password"
                        value=""
                        readOnly
                        disabled
                        placeholder={
                          officialStatus?.has_token
                            ? '•••••••••••••••••••••••••••••••••••••••• (configurado no servidor)'
                            : 'Não configurado — pedir à direção para cadastrar WHATSAPP_TOKEN'
                        }
                        className="h-9 text-xs font-mono bg-slate-100 text-slate-500 cursor-not-allowed"
                      />
                      <p className="text-[10px] text-slate-500">
                        Por segurança o token não é editável aqui: ele fica nos secrets do servidor
                        e nunca passa pelo navegador nem pelo banco.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700">
                        Phone Number ID (WHATSAPP_PHONE_NUMBER_ID)
                      </Label>
                      <Input
                        value={officialPhoneNumberId}
                        onChange={(e) => setOfficialPhoneNumberId(e.target.value)}
                        placeholder="Ex: 109283746501928"
                        className="h-9 text-xs font-mono bg-slate-50"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                        <span>App Secret da Meta (HMAC-SHA256)</span>
                        {officialStatus?.has_app_secret && (
                          <span className="text-[10px] text-emerald-600 font-normal">
                            ✓ App Secret ativo (validação HMAC 256 ligada)
                          </span>
                        )}
                      </Label>
                      <Input
                        type="password"
                        value={officialAppSecret}
                        onChange={(e) => setOfficialAppSecret(e.target.value)}
                        placeholder={
                          officialStatus?.has_app_secret
                            ? '•••••••••••••••••••••••••••••••• (validação ativa)'
                            : 'Opcional: cole o App Secret da Meta para endurecer'
                        }
                        className="h-9 text-xs font-mono bg-slate-50"
                      />
                      <p className="text-[10px] text-slate-500">
                        {officialStatus?.has_app_secret
                          ? 'Segurança reforçada: requisições POST sem assinatura válida da Meta são rejeitadas com 401.'
                          : 'Ainda sem App Secret? O webhook funcionará aceitando mensagens da Meta. Ao colar aqui, a validação criptográfica entra em vigor.'}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold text-slate-700">
                          Verify Token do Webhook (WHATSAPP_VERIFY_TOKEN)
                        </Label>
                        <button
                          type="button"
                          onClick={handleCopyVerifyToken}
                          className="text-[11px] text-teal-600 hover:text-teal-700 font-semibold flex items-center gap-1"
                        >
                          {copiedVerifyToken ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedVerifyToken ? 'Copiado!' : 'Copiar Token'}</span>
                        </button>
                      </div>
                      <Input
                        value={officialVerifyToken}
                        onChange={(e) => setOfficialVerifyToken(e.target.value)}
                        placeholder="Ex: nexo_whatsapp_token_2026"
                        className="h-9 text-xs font-mono bg-slate-50"
                      />
                    </div>

                    <div className="space-y-1.5 md:col-span-2">
                      <Label className="text-xs font-semibold text-slate-700">
                        WhatsApp Business Account ID (Opcional)
                      </Label>
                      <Input
                        value={officialBusinessAccountId}
                        onChange={(e) => setOfficialBusinessAccountId(e.target.value)}
                        placeholder="Ex: 102938475610293"
                        className="h-9 text-xs font-mono bg-slate-50"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-100">
                    <Button
                      onClick={handleSaveOfficialSettings}
                      disabled={savingOfficialSettings}
                      className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl flex items-center gap-1.5 shadow-2xs"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {savingOfficialSettings ? 'Salvando...' : 'Salvar Credenciais da Meta'}
                      </span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Teste Rápido de Envio Oficial */}
              {isAdmin && (
                <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4 shadow-2xs">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-teal-600" />
                    Teste Rápido de Disparo pelo WhatsApp Oficial
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Número de Destino (com DDD)
                      </Label>
                      <Input
                        value={officialTestPhone}
                        onChange={(e) => setOfficialTestPhone(e.target.value)}
                        placeholder="Ex: (11) 98765-4321"
                        className="h-9 text-xs"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs font-semibold text-slate-700">
                        Mensagem de Teste
                      </Label>
                      <Input
                        value={officialTestMessage}
                        onChange={(e) => setOfficialTestMessage(e.target.value)}
                        placeholder="Texto da mensagem..."
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2">
                    <p className="text-[11px] text-slate-500">
                      💡 Dica: caso use número de teste da Meta, adicione este telefone como
                      destinatário autorizado no painel.
                    </p>
                    <Button
                      onClick={handleTestOfficialSendMessage}
                      disabled={testingOfficialSend || !officialTestPhone.trim()}
                      className="h-9 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {testingOfficialSend ? 'Enviando teste...' : 'Disparar Mensagem Oficial'}
                      </span>
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: WHATSAPP RD STATION CONVERSAS (LEGADO / HISTÓRICO) */}
        <TabsContent value="rdconversas" className="space-y-4 m-0">
          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base text-slate-800 flex items-center gap-2">
                    <MessageSquare className="w-5 h-5 text-teal-600" />
                    <span>Integração Oficial RD Station Conversas</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Envio automatizado de mensagens de WhatsApp a partir dos cards, aniversariantes
                    e ações de follow-up do CRM
                  </CardDescription>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={checkRdStatus}
                  disabled={loadingRdStatus}
                  className="h-8 text-xs font-semibold text-slate-700 border-slate-300 hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-teal-600 ${loadingRdStatus ? 'animate-spin' : ''}`}
                  />
                  <span>{loadingRdStatus ? 'Verificando...' : 'Testar Conexão'}</span>
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {/* Status Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Card 1: Token e Segredo */}
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-teal-600" />
                      Token de Autenticação (JWT)
                    </span>
                    {rdStatus?.configured ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Configurado no Backend
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" />
                        Pendente
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    O token de integração está armazenado com segurança nas variáveis de ambiente do
                    backend (
                    <code className="bg-slate-200 text-slate-800 px-1 py-0.5 rounded text-[11px] font-mono">
                      RD_CONVERSAS_TOKEN
                    </code>
                    ) e nunca é exposto ao navegador do usuário.
                  </p>

                  <div className="text-[11px] text-slate-500 font-mono bg-white p-2.5 rounded-xl border border-slate-200">
                    Provedor: {rdStatus?.provider || 'RD Station Conversas (Tallos WhatsApp API)'}
                  </div>
                </div>

                {/* Card 2: Conexão com a API */}
                <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-teal-600" />
                      Status da Conexão com a API
                    </span>
                    {rdStatus?.connected ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
                        <CheckCircle className="w-3 h-3" />
                        Online & Autenticado
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 flex items-center gap-1">
                        <XCircle className="w-3 h-3" />
                        Desconectado
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {rdStatus?.message || 'Aguardando verificação de conexão...'}
                  </p>

                  {rdStatus?.tested_at && (
                    <div className="text-[10px] text-slate-400">
                      Última validação: {new Date(rdStatus.tested_at).toLocaleString('pt-BR')}
                    </div>
                  )}
                </div>
              </div>

              {/* Regras e Contingência WhatsApp */}
              <div className="p-4 bg-teal-50/60 rounded-2xl border border-teal-200/80 text-xs text-teal-900 space-y-2">
                <span className="font-bold block flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-teal-700" />
                  Regras de Envio e Janela de 24 horas do WhatsApp:
                </span>
                <ul className="list-disc list-inside space-y-1 text-[11px] text-teal-800 leading-relaxed">
                  <li>
                    <strong>Mensagem Direta de Sessão:</strong> Funciona quando a família já enviou
                    alguma mensagem nos últimos 24h para o número da escola.
                  </li>
                  <li>
                    <strong>
                      Contingência Automática (<code className="font-mono">wa.me</code>):
                    </strong>{' '}
                    Se o contato ainda não tiver iniciado conversa ou a janela estiver fechada, o
                    sistema notifica o usuário e abre instantaneamente o WhatsApp com a mensagem
                    pré-preenchida.
                  </li>
                </ul>
              </div>

              {/* Teste de Envio */}
              {isAdmin && (
                <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4 shadow-2xs">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-teal-600" />
                    Teste Rápido de Disparo RD Conversas
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Número do WhatsApp (com DDD)
                      </Label>
                      <Input
                        value={testPhone}
                        onChange={(e) => setTestPhone(e.target.value)}
                        placeholder="Ex: (11) 98765-4321"
                        className="h-9 text-xs"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-xs font-semibold text-slate-700">
                        Mensagem de Teste
                      </Label>
                      <Input
                        value={testMessage}
                        onChange={(e) => setTestMessage(e.target.value)}
                        placeholder="Texto da mensagem..."
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button
                      onClick={handleTestRdSendMessage}
                      disabled={testingRdSend || !testPhone.trim()}
                      className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-2xs"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>
                        {testingRdSend ? 'Enviando teste...' : 'Enviar Teste via RD Conversas'}
                      </span>
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: FUNIL DE CAPTAÇÃO & FOLLOW-UPS */}
        <TabsContent value="pipeline" className="space-y-4 m-0">
          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base text-slate-800">
                    Automações de Follow-up
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Criação de tarefas automáticas ao avançar etapas no funil de captação.
                  </CardDescription>
                </div>
                <Switch
                  checked={automationsEnabled}
                  onCheckedChange={handleToggleAutomations}
                  disabled={!isAdmin}
                />
              </div>
            </CardHeader>
          </Card>

          <Card className="rounded-2xl border-slate-200/80 shadow-xs">
            <CardHeader className="pb-4">
              <CardTitle className="text-base text-slate-800">
                Etapas do Funil de Captação Escolar
              </CardTitle>
              <CardDescription className="text-xs">
                Etapas padronizadas para guiar a família da captação até o fechamento.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                {stages.map((stage) => (
                  <div
                    key={stage.id}
                    className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: stage.color }}
                      />
                      <span className="font-semibold text-slate-800 truncate">
                        {stage.position}. {stage.name}
                      </span>
                      {stage.is_closed && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                          Fechamento
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {stage.follow_up_after_days ? (
                        <span className="text-[11px] text-slate-500">
                          Follow-up em {stage.follow_up_after_days} dias
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">Sem follow-up</span>
                      )}

                      {isAdmin && stages.length > 2 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteStage(stage.id, stage.name)}
                          className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {isAdmin && (
                <form
                  onSubmit={handleAddStage}
                  className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
                >
                  <div className="sm:col-span-2 space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">Nova Etapa</Label>
                    <Input
                      value={newStageName}
                      onChange={(e) => setNewStageName(e.target.value)}
                      placeholder="Nome da etapa..."
                      className="h-8 text-xs bg-slate-50"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">Cor & Follow-up</Label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={newStageColor}
                        onChange={(e) => setNewStageColor(e.target.value)}
                        className="w-8 h-8 rounded border border-slate-200 cursor-pointer p-0.5 bg-white"
                      />
                      <Input
                        type="number"
                        value={newStageFollowup}
                        onChange={(e) => setNewStageFollowup(e.target.value)}
                        placeholder="Dias"
                        min="1"
                        className="h-8 text-xs w-20 bg-slate-50"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={addingStage}
                    className="h-8 text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold"
                  >
                    + Adicionar Etapa
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* MODAL EDIT GRADE */}
      <Dialog open={Boolean(editingGrade)} onOpenChange={(open) => !open && setEditingGrade(null)}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Editar Série & Regra de Corte
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Série</Label>
              <Input
                value={editGradeName}
                onChange={(e) => setEditGradeName(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Segmento</Label>
              <Select
                value={editGradeSegment}
                onValueChange={(val: SchoolSegment) => setEditGradeSegment(val)}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Infantil">Infantil</SelectItem>
                  <SelectItem value="Fundamental 1">Fundamental 1</SelectItem>
                  <SelectItem value="Fundamental 2">Fundamental 2</SelectItem>
                  <SelectItem value="Médio">Médio</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Idade de Entrada</Label>
                <Input
                  type="number"
                  min="0"
                  max="25"
                  value={editGradeEntryAge}
                  onChange={(e) => setEditGradeEntryAge(e.target.value)}
                  placeholder="Ex: 3"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Corte</Label>
                <Select value={editGradeCutoff} onValueChange={setEditGradeCutoff}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="03-31">31 de Março</SelectItem>
                    <SelectItem value="06-30">30 de Junho</SelectItem>
                    <SelectItem value="12-31">31 de Dezembro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Ordem de Progressão</Label>
                <Input
                  type="number"
                  value={editGradeOrder}
                  onChange={(e) => setEditGradeOrder(parseInt(e.target.value, 10) || 1)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Capacidade Total</Label>
                <Input
                  type="number"
                  value={editGradeCapacity}
                  onChange={(e) => setEditGradeCapacity(parseInt(e.target.value, 10) || 16)}
                  className="h-9 text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditingGrade(null)}
              className="h-9 text-xs"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleUpdateGrade}
              className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              Salvar Alterações
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL ADD / EDIT CLASS */}
      <Dialog
        open={Boolean(addClassGradeId)}
        onOpenChange={(open) => {
          if (!open) {
            setAddClassGradeId(null)
            setEditingClass(null)
          }
        }}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingClass ? 'Editar Turma' : 'Adicionar Turma à Série'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveClass} className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Turma</Label>
              <Input
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="Ex: Turma A, Turma B..."
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Turno</Label>
                <Select
                  value={newClassShift}
                  onValueChange={(val: SchoolShift) => setNewClassShift(val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="matutino">Matutino</SelectItem>
                    <SelectItem value="vespertino">Vespertino</SelectItem>
                    <SelectItem value="integral">Integral</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Capacidade de Vagas</Label>
                <Input
                  type="number"
                  min="1"
                  value={newClassCapacity}
                  onChange={(e) => setNewClassCapacity(parseInt(e.target.value, 10) || 16)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAddClassGradeId(null)
                  setEditingClass(null)
                }}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingClass}
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                {savingClass ? 'Salvando…' : editingClass ? 'Salvar Alterações' : 'Criar Turma'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL ADD CLASS */}
      <Dialog
        open={Boolean(addClassGradeId)}
        onOpenChange={(open) => !open && setAddClassGradeId(null)}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Adicionar Nova Turma à Série
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSaveClass} className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Turma</Label>
              <Input
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="Ex: Turma B"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Turno</Label>
                <Select
                  value={newClassShift}
                  onValueChange={(val: SchoolShift) => setNewClassShift(val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="matutino">Matutino</SelectItem>
                    <SelectItem value="vespertino">Vespertino</SelectItem>
                    <SelectItem value="integral">Integral</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Capacidade de Vagas</Label>
                <Input
                  type="number"
                  min="1"
                  value={newClassCapacity}
                  onChange={(e) => setNewClassCapacity(parseInt(e.target.value, 10) || 16)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddClassGradeId(null)}
                className="h-9 text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingClass}
                className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
              >
                {savingClass ? 'Criando…' : 'Criar Turma'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Settings
