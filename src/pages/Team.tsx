import React, { useState, useEffect } from 'react'
import {
  Users,
  UserPlus,
  Mail,
  Shield,
  Trash2,
  Copy,
  Check,
  Sparkles,
  Info,
  CheckCircle2,
  XCircle,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { teamService, invitationService, authService } from '@/services/crm'
import { getInitials, formatDateBR } from '@/lib/formatters'
import { ROLE_INFO, type TeamMember, type Invitation, type UserRole } from '@/types/crm'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { useToast } from '@/hooks/use-toast'

export const Team: React.FC = () => {
  const { team, user, role } = useAuth()
  const { toast } = useToast()

  const [members, setMembers] = useState<TeamMember[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [loading, setLoading] = useState(false)

  // Invite modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<UserRole>('secretaria')
  const [inviting, setInviting] = useState(false)
  const [lastInviteLink, setLastInviteLink] = useState('')
  const [copied, setCopied] = useState(false)

  // Change role modal / state
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null)
  const [editingRole, setEditingRole] = useState<UserRole>('member')
  const [updatingRole, setUpdatingRole] = useState(false)

  // Redefinição de senha pela direção.
  //
  // POR QUÊ (18/11/2026): a secretária ficou sem entrar — 17 tentativas de
  // login recusadas em produção. A conta existe, está verificada e tem
  // vínculo; o que falta é a senha certa. O caminho do e-mail depende de ela
  // abrir a mensagem, e isso não é garantia. Aqui a direção redefine em
  // segundos e entrega a senha nova pessoalmente.
  const [resetMember, setResetMember] = useState<TeamMember | null>(null)
  const [novaSenha, setNovaSenha] = useState('')
  const [salvandoSenha, setSalvandoSenha] = useState(false)

  /** Gera uma senha legível: sem 0/O e 1/l, para ditar por telefone. */
  const gerarSenha = () => {
    const letras = 'ABCDEFGHJKMNPQRSTUVWXYZ'
    const minusculas = 'abcdefghijkmnpqrstuvwxyz'
    const numeros = '23456789'
    const tudo = letras + minusculas + numeros
    let s = ''
    for (let i = 0; i < 10; i++) {
      s += tudo.charAt(Math.floor(Math.random() * tudo.length))
    }
    // Garante que atende a regra mínima de 8 do sistema.
    return s
  }

  const loadData = async () => {
    if (!team?.id) {
      setMembers([])
      setInvitations([])
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const [mmbrs, invs] = await Promise.all([
        teamService.getMembers(team.id).catch(() => [] as TeamMember[]),
        invitationService.getPendingByTeam(team.id).catch(() => [] as Invitation[]),
      ])
      setMembers(Array.isArray(mmbrs) ? mmbrs : [])
      setInvitations(Array.isArray(invs) ? invs : [])
    } catch (err: any) {
      console.error('Error loading team data:', err)
      toast({
        variant: 'destructive',
        title: 'Erro ao carregar equipe',
        description: 'Não foi possível carregar os membros.',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [team?.id])

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !inviteEmail.trim() || !user) return

    setInviting(true)
    try {
      const inv = await invitationService.createInvitation(
        team.id,
        inviteEmail.trim(),
        inviteRole,
        user.id,
      )

      const origin = window.location.origin
      const link = `${origin}/convite/${inv.token}`
      setLastInviteLink(link)

      toast({
        title: 'Convite criado com sucesso!',
        description: 'Copie o link gerado e envie para o novo membro.',
      })

      loadData()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao convidar',
        description: err.message || 'Não foi possível enviar o convite.',
      })
    } finally {
      setInviting(false)
    }
  }

  const handleCopyLink = () => {
    navigator.clipboard.writeText(lastInviteLink)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast({
      title: 'Link copiado!',
      description: 'Envie para o colaborador para que ele entre na equipe da escola.',
    })
  }

  const handleRevokeInvite = async (id: string) => {
    try {
      await invitationService.revokeInvitation(id)
      setInvitations((prev) => prev.filter((i) => i.id !== id))
      toast({
        title: 'Convite revogado',
        description: 'O link não é mais válido.',
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao revogar',
        description: 'Não foi possível revogar o convite.',
      })
    }
  }

  const handleRemoveMember = async (memberId: string, memberName: string) => {
    try {
      await teamService.removeMember(memberId)
      setMembers((prev) => prev.filter((m) => m.id !== memberId))
      toast({
        title: 'Membro removido',
        description: `${memberName} foi removido da equipe.`,
      })
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao remover',
        description: 'Não foi possível remover este membro.',
      })
    }
  }

  const handleSaveMemberRole = async () => {
    if (!editingMember) return
    setUpdatingRole(true)
    try {
      const updated = await teamService.updateMemberRole(editingMember.id, editingRole)
      setMembers((prev) =>
        prev.map((m) => (m.id === editingMember.id ? { ...m, role: updated.role } : m)),
      )
      toast({
        title: 'Perfil atualizado com sucesso!',
        description: `Novo perfil definido como ${ROLE_INFO[editingRole]?.label || editingRole}.`,
      })
      setEditingMember(null)
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar perfil',
        description: err.message || 'Não foi possível alterar a role.',
      })
    } finally {
      setUpdatingRole(false)
    }
  }

  const handleResetPassword = async () => {
    if (!resetMember) return
    const alvo = resetMember.expand?.user
    if (!alvo?.id) return
    if (novaSenha.length < 8) {
      toast({
        variant: 'destructive',
        title: 'Senha curta',
        description: 'Use pelo menos 8 caracteres.',
      })
      return
    }

    setSalvandoSenha(true)
    try {
      await authService.resetUserPassword(alvo.id, novaSenha)
      toast({
        title: 'Senha redefinida',
        description: `Entregue a senha nova para ${alvo.name || alvo.email}. Ela já pode entrar no sistema.`,
      })
      setResetMember(null)
      setNovaSenha('')
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível redefinir',
        description:
          err?.message ||
          'O servidor recusou. Só a direção da escola pode redefinir a senha de outra pessoa.',
      })
    } finally {
      setSalvandoSenha(false)
    }
  }

  const isAdmin = role === 'admin'

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Users className="w-5 h-5 text-teal-600" />
            <span>Gestão de Equipe & Perfis de Acesso (RBAC)</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {members.length} membros
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Cada funcionária vê só a área que usa: Conversas, CRM e Funil, Marketing ou Direção
          </p>
        </div>

        {isAdmin && (
          <Button
            onClick={() => {
              setLastInviteLink('')
              setInviteEmail('')
              setInviteRole('secretaria')
              setInviteModalOpen(true)
            }}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <UserPlus className="w-4 h-4" />
            <span>Convidar Membro</span>
          </Button>
        )}
      </div>

      {/* RBAC Visual Matrix Card */}
      <Card className="rounded-2xl border-slate-200/80 shadow-xs bg-slate-50/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Shield className="w-4 h-4 text-teal-600" />
            Matriz de Perfis e Permissões do Sistema
          </CardTitle>
          <CardDescription className="text-xs">
            A maioria das funcionárias precisa apenas de <strong>Conversas</strong>. Libere CRM,
            Marketing e Direção só para quem realmente usa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            {(['admin', 'secretaria', 'coordenador', 'financeiro', 'member'] as UserRole[]).map(
              (r) => {
                const info = ROLE_INFO[r]
                return (
                  <div
                    key={r}
                    className="p-3.5 bg-white rounded-xl border border-slate-200/80 flex flex-col justify-between space-y-2 shadow-2xs"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${info.badgeColor}`}
                        >
                          {info.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        {info.description}
                      </p>
                    </div>
                  </div>
                )
              },
            )}
          </div>
        </CardContent>
      </Card>

      {/* Members Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Membros Ativos da Escola
          </h2>
        </div>

        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Nome / Usuário
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">E-mail</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Perfil de Acesso
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Status</TableHead>
              {isAdmin && (
                <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                  Ações
                </TableHead>
              )}
            </TableRow>
          </TableHeader>

          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-xs text-slate-400">
                  Carregando membros…
                </TableCell>
              </TableRow>
            ) : members.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="text-center py-8 text-xs text-slate-400">
                  Nenhum membro encontrado.
                </TableCell>
              </TableRow>
            ) : (
              members.map((m) => {
                const u = m.expand?.user
                const isCurrentUser = u?.id === user?.id
                const roleKey = (m.role || 'member') as UserRole
                const roleData = ROLE_INFO[roleKey] || ROLE_INFO.member

                return (
                  <TableRow key={m.id} className="hover:bg-slate-50/60 transition-colors">
                    <TableCell className="py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-xs font-bold flex items-center justify-center shrink-0">
                          {getInitials(u?.name || u?.email || 'M')}
                        </div>
                        <div>
                          <span className="text-xs font-bold text-slate-900 block truncate">
                            {u?.name || 'Membro da Escola'}
                          </span>
                          {isCurrentUser && (
                            <span className="text-[10px] text-teal-600 font-semibold">(Você)</span>
                          )}
                        </div>
                      </div>
                    </TableCell>

                    <TableCell className="py-3 text-xs text-slate-600">{u?.email || '-'}</TableCell>

                    <TableCell className="py-3">
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border inline-flex items-center gap-1 ${roleData.badgeColor}`}
                      >
                        {roleData.label}
                      </span>
                    </TableCell>

                    <TableCell className="py-3">
                      <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Ativo
                      </span>
                    </TableCell>

                    {isAdmin && (
                      <TableCell className="py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingMember(m)
                              setEditingRole(roleKey)
                            }}
                            className="h-7 text-xs text-slate-700 hover:text-slate-900 px-2"
                          >
                            Trocar Perfil
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setResetMember(m)
                              setNovaSenha(gerarSenha())
                            }}
                            className="h-7 text-xs text-teal-700 hover:text-teal-800 border-teal-200 hover:bg-teal-50 px-2"
                          >
                            Redefinir senha
                          </Button>
                          {!isCurrentUser && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRemoveMember(m.id, u?.name || 'Membro')}
                              className="h-7 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2"
                            >
                              Remover
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Invitations Table */}
      {isAdmin && invitations.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50/50">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Convites Pendentes ({invitations.length})
            </h2>
          </div>

          <Table>
            <TableHeader className="bg-slate-50/80">
              <TableRow>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">E-mail</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">Perfil</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">Expira em</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invitations.map((inv) => {
                const rKey = (inv.role || 'member') as UserRole
                const rData = ROLE_INFO[rKey] || ROLE_INFO.member
                return (
                  <TableRow key={inv.id}>
                    <TableCell className="py-3 text-xs font-semibold text-slate-800">
                      {inv.email}
                    </TableCell>
                    <TableCell className="py-3">
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${rData.badgeColor}`}
                      >
                        {rData.label}
                      </span>
                    </TableCell>
                    <TableCell className="py-3 text-xs text-slate-500">
                      {formatDateBR(inv.expires_at)}
                    </TableCell>
                    <TableCell className="py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRevokeInvite(inv.id)}
                        className="h-7 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                      >
                        Revogar
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Modal: Edit Member Role */}
      <Dialog
        open={Boolean(editingMember)}
        onOpenChange={(open) => !open && setEditingMember(null)}
      >
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Shield className="w-5 h-5 text-teal-600" />
              Alterar Perfil de Acesso
            </DialogTitle>
          </DialogHeader>

          {editingMember && (
            <div className="space-y-4 py-2">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500 block">Colaborador:</span>
                <span className="text-xs font-bold text-slate-800">
                  {editingMember.expand?.user?.name || editingMember.expand?.user?.email}
                </span>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Selecione o Novo Perfil
                </Label>
                <Select value={editingRole} onValueChange={(val: UserRole) => setEditingRole(val)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member">Atendente (só Conversas)</SelectItem>
                    <SelectItem value="secretaria">
                      Secretaria (Conversas + CRM + Marketing)
                    </SelectItem>
                    <SelectItem value="coordenador">Coordenação (supervisão de tudo)</SelectItem>
                    <SelectItem value="financeiro">Financeiro (relatórios e leitura)</SelectItem>
                    <SelectItem value="admin">Direção (acesso total)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Dynamic role description */}
              <div className="p-3 bg-teal-50/70 rounded-xl border border-teal-200 space-y-1 text-xs">
                <span className="font-bold text-teal-900 block">
                  Permissões do Perfil {ROLE_INFO[editingRole]?.label}:
                </span>
                <p className="text-[11px] text-teal-800 leading-relaxed">
                  {ROLE_INFO[editingRole]?.description}
                </p>
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingMember(null)}
                  className="text-xs h-9"
                >
                  Cancelar
                </Button>
                <Button
                  onClick={handleSaveMemberRole}
                  disabled={updatingRole}
                  className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                >
                  {updatingRole ? 'Salvando…' : 'Salvar Perfil'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Modal: Invite Member */}
      <Dialog open={inviteModalOpen} onOpenChange={setInviteModalOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-teal-600" />
              Convidar Membro para a Escola
            </DialogTitle>
          </DialogHeader>

          {lastInviteLink ? (
            <div className="space-y-4 py-2">
              <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 space-y-2">
                <p className="text-xs font-semibold text-emerald-900">
                  Convite gerado com sucesso!
                </p>
                <p className="text-[11px] text-emerald-700">
                  Envie o link abaixo para o colaborador concluir o cadastro:
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    readOnly
                    value={lastInviteLink}
                    className="h-8 text-xs font-mono bg-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleCopyLink}
                    className="h-8 text-xs bg-emerald-700 hover:bg-emerald-800 text-white shrink-0"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </Button>
                </div>
              </div>

              <DialogFooter>
                <Button
                  onClick={() => setInviteModalOpen(false)}
                  className="w-full text-xs h-9 bg-slate-900"
                >
                  Fechar
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleSendInvite} className="space-y-4 py-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  E-mail do Colaborador
                </Label>
                <Input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colaborador@colegio.com.br"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Perfil de Acesso</Label>
                <Select value={inviteRole} onValueChange={(val: UserRole) => setInviteRole(val)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member">Atendente (só Conversas)</SelectItem>
                    <SelectItem value="secretaria">
                      Secretaria (Conversas + CRM + Marketing)
                    </SelectItem>
                    <SelectItem value="coordenador">Coordenação (supervisão de tudo)</SelectItem>
                    <SelectItem value="financeiro">Financeiro (relatórios e leitura)</SelectItem>
                    <SelectItem value="admin">Direção (acesso total)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Dynamic preview of selected role */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Info className="w-3.5 h-3.5 text-teal-600" />
                  <span>O que {ROLE_INFO[inviteRole]?.label} acessa:</span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {ROLE_INFO[inviteRole]?.description}
                </p>
              </div>

              <DialogFooter className="pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setInviteModalOpen(false)}
                  className="text-xs h-9"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={inviting}
                  className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                >
                  {inviting ? 'Gerando convite…' : 'Gerar Link de Convite'}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Redefinir senha de uma funcionária (direção da escola). */}
      <Dialog open={!!resetMember} onOpenChange={(aberto) => !aberto && setResetMember(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold">
              Redefinir senha — {resetMember?.expand?.user?.name || 'membro'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <p className="text-xs text-slate-600 leading-relaxed">
              A pessoa entra com{' '}
              <strong>{resetMember?.expand?.user?.email || 'o e-mail dela'}</strong> e a senha
              abaixo. Anote e entregue pessoalmente — o sistema não envia esta senha por e-mail.
            </p>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Senha nova</Label>
              <div className="flex gap-2">
                <Input
                  value={novaSenha}
                  onChange={(e) => setNovaSenha(e.target.value)}
                  className="h-9 text-xs font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setNovaSenha(gerarSenha())}
                  className="h-9 text-xs shrink-0"
                >
                  Gerar
                </Button>
              </div>
              <p className="text-[10px] text-slate-400">
                Mínimo 8 caracteres. Sem 0/O e 1/l, para não errar ao ditar.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setResetMember(null)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleResetPassword}
              disabled={salvandoSenha}
              className="text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-semibold"
            >
              {salvandoSenha ? 'Salvando…' : 'Redefinir senha'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default Team
