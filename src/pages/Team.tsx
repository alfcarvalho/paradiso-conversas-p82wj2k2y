import React, { useState, useEffect } from 'react'
import { Users, UserPlus, Mail, Shield, Trash2, Copy, Check, Clock, Sparkles } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { teamService, invitationService } from '@/services/crm'
import { getInitials, formatDateBR } from '@/lib/formatters'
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
import { useToast } from '@/hooks/use-toast'
import type { TeamMember, Invitation } from '@/types/crm'

export const Team: React.FC = () => {
  const { team, user, role } = useAuth()
  const { toast } = useToast()

  const [members, setMembers] = useState<TeamMember[]>([])
  const [invitations, setInvitations] = useState<Invitation[]>([])
  const [loading, setLoading] = useState(false)

  // Invite modal
  const [inviteModalOpen, setInviteModalOpen] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'admin' | 'member'>('member')
  const [inviting, setInviting] = useState(false)
  const [lastInviteLink, setLastInviteLink] = useState('')
  const [copied, setCopied] = useState(false)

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

  const isAdmin = role === 'admin'

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <span>Equipe de Captação & Atendimento</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              {members.length} membros
            </span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Gerencie os coordenadores e consultores de matrícula da escola
          </p>
        </div>

        {isAdmin && (
          <Button
            onClick={() => {
              setLastInviteLink('')
              setInviteEmail('')
              setInviteModalOpen(true)
            }}
            className="h-9 text-xs bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-xl flex items-center gap-1.5 shadow-xs"
          >
            <UserPlus className="w-4 h-4" />
            <span>Convidar Membro</span>
          </Button>
        )}
      </div>

      {/* Members Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Membros Ativos
          </h2>
        </div>

        <Table>
          <TableHeader className="bg-slate-50/80">
            <TableRow>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">
                Nome / Usuário
              </TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">E-mail</TableHead>
              <TableHead className="text-xs font-bold text-slate-700 py-3.5">Função</TableHead>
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
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                          m.role === 'admin'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {m.role === 'admin' ? 'Coordenador / Admin' : 'Consultor(a) de Atendimento'}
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
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">Função</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5">Expira em</TableHead>
                <TableHead className="text-xs font-bold text-slate-700 py-3.5 text-right">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invitations.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="py-3 text-xs font-semibold text-slate-800">
                    {inv.email}
                  </TableCell>
                  <TableCell className="py-3">
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                      {inv.role === 'admin' ? 'Coordenador / Admin' : 'Consultor(a) de Atendimento'}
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
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Invite Modal */}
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
                  Envie o link abaixo para o colaborador concluir o acesso:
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
                  placeholder="consultor@colegio.com.br"
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nível de Acesso</Label>
                <Select
                  value={inviteRole}
                  onValueChange={(val: 'admin' | 'member') => setInviteRole(val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member">Consultor(a) de Atendimento</SelectItem>
                    <SelectItem value="admin">Coordenador / Administrador</SelectItem>
                  </SelectContent>
                </Select>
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
    </div>
  )
}

export default Team
