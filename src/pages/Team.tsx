import React, { useState, useEffect } from 'react'
import {
  Users,
  UserPlus,
  Shield,
  User,
  Copy,
  Check,
  Trash2,
  Clock,
  Mail,
  ShieldCheck,
  AlertCircle,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { teamService, invitationService } from '@/services/crm'
import { formatDateBR, getInitials } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import type { TeamMember, Invitation } from '@/types/crm'

export const TeamPage: React.FC = () => {
  const { team, user, role } = useAuth()
  const { toast } = useToast()

  const [members, setMembers] = useState<TeamMember[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [loading, setLoading] = useState(true)

  // Invite modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'admin' | 'member'>('member')
  const [createdInviteLink, setCreatedInviteLink] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)
  const [copied, setCopied] = useState(false)

  // Remove confirmation modal
  const [memberToRemove, setMemberToRemove] = useState<TeamMember | null>(null)
  const [removing, setRemoving] = useState(false)

  const loadTeamData = async () => {
    if (!team) return
    try {
      const [fetchedMembers, fetchedInvites] = await Promise.all([
        teamService.getMembers(team.id),
        invitationService.getPendingByTeam(team.id),
      ])
      setMembers(fetchedMembers)
      setInvitations(fetchedInvites)
    } catch (err) {
      console.error('Error loading team data:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadTeamData()
  }, [team])

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!team || !user || !inviteEmail.trim()) return

    setInviting(true)
    try {
      const inv = await invitationService.createInvitation(
        team.id,
        inviteEmail.trim(),
        inviteRole,
        user.id,
      )

      const inviteUrl = `${window.location.origin}/convite/${inv.token}`
      setCreatedInviteLink(inviteUrl)

      toast({
        title: 'Convite gerado!',
        description: 'Copie o link abaixo para enviar ao novo membro.',
      })
      loadTeamData()
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erro ao criar convite',
        description: err.message || 'Verifique o e-mail informado.',
      })
    } finally {
      setInviting(false)
    }
  }

  const handleCopyLink = (url: string) => {
    navigator.clipboard.writeText(url)
    setCopied(true)
    toast({
      title: 'Link copiado!',
      description: 'O link de convite foi copiado para sua área de transferência.',
    })
    setTimeout(() => setCopied(false), 3000)
  }

  const handleToggleRole = async (member: TeamMember) => {
    if (role !== 'admin') return
    const newRole = member.role === 'admin' ? 'member' : 'admin'

    // Prevent removing the last admin
    if (member.role === 'admin') {
      const adminCount = members.filter((m) => m.role === 'admin').length
      if (adminCount <= 1) {
        toast({
          variant: 'destructive',
          title: 'Ação não permitida',
          description: 'A equipe precisa de pelo menos um administrador.',
        })
        return
      }
    }

    try {
      await teamService.updateMemberRole(member.id, newRole)
      toast({
        title: 'Papel atualizado',
        description: `${member.expand?.user?.name || 'Membro'} agora é ${
          newRole === 'admin' ? 'Administrador' : 'Membro'
        }.`,
      })
      loadTeamData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao atualizar papel',
        description: 'Tente novamente.',
      })
    }
  }

  const handleConfirmRemove = async () => {
    if (!memberToRemove) return
    setRemoving(true)
    try {
      await teamService.removeMember(memberToRemove.id)
      toast({
        title: 'Membro removido',
        description: 'O usuário foi removido da equipe com sucesso.',
      })
      setMemberToRemove(null)
      loadTeamData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao remover',
        description: 'Não foi possível remover este membro.',
      })
    } finally {
      setRemoving(false)
    }
  }

  const handleRevokeInvite = async (invId: string) => {
    try {
      await invitationService.revokeInvitation(invId)
      toast({
        title: 'Convite revogado',
        description: 'O link de convite foi desativado.',
      })
      loadTeamData()
    } catch {
      toast({
        variant: 'destructive',
        title: 'Erro ao revogar',
        description: 'Não foi possível desativar o convite.',
      })
    }
  }

  const isAdmin = role === 'admin'

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              {team?.name || 'Equipe Comercial'}
            </h2>
            <span className="px-2 py-0.5 text-xs font-bold bg-teal-50 text-teal-700 rounded-full border border-teal-200/60">
              {members.length} {members.length === 1 ? 'membro' : 'membros'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {team?.description || 'Gerencie os acessos e permissões do time.'}
          </p>
        </div>

        {isAdmin && (
          <Button
            onClick={() => {
              setInviteEmail('')
              setCreatedInviteLink(null)
              setInviteModalOpen(true)
            }}
            className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold h-10 px-4 rounded-xl shadow-md shadow-teal-700/20 flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>Convidar Membro</span>
          </Button>
        )}
      </div>

      {/* Members Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {members.map((member) => {
          const isCurrentUser = member.user === user?.id
          const isMemberAdmin = member.role === 'admin'

          return (
            <div
              key={member.id}
              className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-teal-500 to-teal-700 text-white font-bold text-sm flex items-center justify-center flex-shrink-0 shadow-inner">
                      {getInitials(member.expand?.user?.name)}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {member.expand?.user?.name || member.expand?.user?.email || 'Membro'}
                        {isCurrentUser && (
                          <span className="ml-1 text-[10px] text-teal-600 font-semibold bg-teal-50 px-1.5 py-0.2 rounded">
                            (você)
                          </span>
                        )}
                      </h3>
                      <p className="text-xs text-slate-400 truncate">
                        {member.expand?.user?.email}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {/* Role pill */}
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      isMemberAdmin ? 'bg-[#0B1F33] text-teal-300' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {isMemberAdmin ? (
                      <ShieldCheck className="w-3 h-3 text-teal-400" />
                    ) : (
                      <User className="w-3 h-3 text-slate-400" />
                    )}
                    {isMemberAdmin ? 'Administrador' : 'Membro'}
                  </span>

                  {/* Status pill */}
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Ativo
                  </span>
                </div>
              </div>

              {/* Admin Actions */}
              {isAdmin && !isCurrentUser && (
                <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    onClick={() => handleToggleRole(member)}
                    className="text-teal-700 hover:text-teal-800 font-medium"
                  >
                    Tornar {isMemberAdmin ? 'Membro' : 'Administrador'}
                  </button>

                  <button
                    onClick={() => setMemberToRemove(member)}
                    className="text-rose-500 hover:text-rose-700 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remover</span>
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Pending Invitations Section */}
      {invitations.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Convites Pendentes</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Pessoas convidadas que ainda não criaram suas contas.
              </p>
            </div>
            <span className="text-xs font-semibold bg-amber-50 text-amber-800 px-2.5 py-0.5 rounded-full">
              {invitations.length} pendentes
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {invitations.map((inv) => {
              const inviteLink = `${window.location.origin}/convite/${inv.token}`

              return (
                <div
                  key={inv.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center font-bold">
                      <Mail className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-900">{inv.email}</p>
                      <p className="text-[11px] text-slate-400">
                        Função: {inv.role === 'admin' ? 'Administrador' : 'Membro'} • Criado em{' '}
                        {formatDateBR(inv.created)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyLink(inviteLink)}
                      className="h-8 text-xs flex items-center gap-1.5 text-slate-700"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar link</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRevokeInvite(inv.id)}
                      className="h-8 text-xs text-rose-500 hover:text-rose-700 hover:bg-rose-50"
                    >
                      Revogar
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Invite Modal */}
      <Dialog open={inviteModalOpen} onOpenChange={setInviteModalOpen}>
        <DialogContent className="max-w-md rounded-2xl p-0 overflow-hidden">
          <DialogHeader className="p-5 pb-4 border-b border-slate-100 bg-slate-50/50">
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-teal-600" />
              Convidar Membro para a Equipe
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-0.5">
              O novo usuário receberá um link único para criar sua senha e entrar diretamente no
              CRM.
            </DialogDescription>
          </DialogHeader>

          {!createdInviteLink ? (
            <form onSubmit={handleCreateInvite} className="p-5 space-y-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  E-mail do convidado <span className="text-rose-500">*</span>
                </Label>
                <Input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="nome@empresa.com.br"
                  required
                  className="h-9 text-sm"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Permissão na equipe</Label>
                <Select value={inviteRole} onValueChange={(v: any) => setInviteRole(v)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member">
                      Membro (Visualiza pipeline e atua nos negócios)
                    </SelectItem>
                    <SelectItem value="admin">
                      Administrador (Gestão de membros e configurações)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <DialogFooter className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setInviteModalOpen(false)}
                  className="h-9 text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  disabled={inviting}
                  className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold"
                >
                  {inviting ? 'Gerando…' : 'Gerar Convite'}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <div className="p-5 space-y-4">
              <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200/80 text-teal-900 text-xs">
                <p className="font-bold flex items-center gap-1.5 mb-1 text-teal-800">
                  <Sparkles className="w-4 h-4 text-teal-600" />
                  Convite criado com sucesso!
                </p>
                <p className="text-[11px] text-teal-700 leading-relaxed">
                  Envie o link abaixo para o convidado via WhatsApp, Slack ou e-mail corporativo.
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Link de Acesso Único</Label>
                <div className="flex items-center gap-2">
                  <Input
                    value={createdInviteLink}
                    readOnly
                    className="h-9 text-xs bg-slate-50 font-mono text-slate-700"
                  />
                  <Button
                    type="button"
                    onClick={() => handleCopyLink(createdInviteLink)}
                    className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold px-3 flex-shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 mr-1" /> Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 mr-1" /> Copiar
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <DialogFooter className="pt-2 border-t border-slate-100 flex items-center justify-between">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setCreatedInviteLink(null)
                    setInviteEmail('')
                  }}
                  className="text-xs text-teal-700"
                >
                  Convidar outro
                </Button>
                <Button
                  onClick={() => setInviteModalOpen(false)}
                  className="h-9 text-xs bg-slate-900 hover:bg-slate-800 text-white"
                >
                  Concluir
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Remove Member Confirmation Dialog */}
      <Dialog open={!!memberToRemove} onOpenChange={(open) => !open && setMemberToRemove(null)}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Remover membro da equipe?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 mt-1">
              {memberToRemove?.expand?.user?.name || 'Este usuário'} perderá o acesso a todos os
              negócios e dados do time.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 mt-3">
            <Button
              variant="outline"
              onClick={() => setMemberToRemove(null)}
              className="text-xs h-9"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleConfirmRemove}
              disabled={removing}
              className="bg-rose-600 hover:bg-rose-700 text-white text-xs h-9 font-semibold"
            >
              {removing ? 'Removendo…' : 'Sim, remover'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export default TeamPage
