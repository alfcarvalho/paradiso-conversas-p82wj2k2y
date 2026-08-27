import pb from '@/lib/pocketbase/client'
import type {
  Team,
  TeamMember,
  PipelineStage,
  Deal,
  Activity,
  Notification,
  Invitation,
  User,
} from '@/types/crm'

// --- AUTH & USERS ---
export const authService = {
  getCurrentUser(): User | null {
    return pb.authStore.record as unknown as User | null
  },
  isAuthenticated(): boolean {
    return pb.authStore.isValid
  },
  logout() {
    pb.authStore.clear()
  },
  async login(email: string, pass: string) {
    return await pb.collection('users').authWithPassword(email, pass)
  },

  async register(email: string, pass: string, passConfirm: string, name: string) {
    await pb.collection('users').create({
      email,
      password: pass,
      passwordConfirm: passConfirm,
      name,
    })
    return await pb.collection('users').authWithPassword(email, pass)
  },
  async getUserMemberships(userId: string): Promise<TeamMember[]> {
    return await pb.collection('team_members').getFullList<TeamMember>({
      filter: `user = '${userId}' && status = 'active'`,
      expand: 'team,user',
      sort: '-created',
    })
  },
  async getUserById(id: string): Promise<User> {
    return await pb.collection('users').getOne<User>(id)
  },
}

// --- TEAMS ---
export const teamService = {
  async getTeam(teamId: string): Promise<Team> {
    return await pb.collection('teams').getOne<Team>(teamId)
  },
  async updateTeam(teamId: string, data: Partial<Team>): Promise<Team> {
    return await pb.collection('teams').update<Team>(teamId, data)
  },
  async createTeamWithDefaults(
    userId: string,
    name: string,
    description?: string,
  ): Promise<{ team: Team; membership: TeamMember }> {
    // 1. Create team
    const team = await pb.collection('teams').create<Team>({
      name,
      description: description || '',
      creator: userId,
      automations_enabled: true,
    })

    // 2. Create admin membership
    const membership = await pb.collection('team_members').create<TeamMember>({
      team: team.id,
      user: userId,
      role: 'admin',
      status: 'active',
    })

    // 3. Create default school pipeline stages
    const defaultStages = [
      {
        name: 'Contato Inicial',
        position: 1,
        color: '#3B82F6',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Visita Agendada',
        position: 2,
        color: '#8B5CF6',
        is_closed: false,
        follow_up_after_days: 1,
      },
      {
        name: 'Visita Realizada',
        position: 3,
        color: '#6366F1',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Pós-Visita',
        position: 4,
        color: '#06B6D4',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Em Negociação',
        position: 5,
        color: '#F59E0B',
        is_closed: false,
        follow_up_after_days: 3,
      },
      {
        name: 'Contrato Fechado',
        position: 6,
        color: '#10B981',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Cadastro Enviado',
        position: 7,
        color: '#14B8A6',
        is_closed: false,
        follow_up_after_days: 2,
      },
      {
        name: 'Matrícula Concluída',
        position: 8,
        color: '#059669',
        is_closed: true,
        follow_up_after_days: null,
      },
      {
        name: 'Perdido',
        position: 9,
        color: '#EF4444',
        is_closed: true,
        follow_up_after_days: null,
      },
    ]

    for (const stage of defaultStages) {
      await pb.collection('pipeline_stages').create({
        team: team.id,
        name: stage.name,
        position: stage.position,
        color: stage.color,
        is_closed: stage.is_closed,
        follow_up_after_days: stage.follow_up_after_days || 0,
      })
    }

    return { team, membership }
  },
  async getMembers(teamId: string): Promise<TeamMember[]> {
    return await pb.collection('team_members').getFullList<TeamMember>({
      filter: `team = '${teamId}'`,
      expand: 'user',
      sort: 'created',
    })
  },
  async updateMemberRole(memberId: string, role: 'admin' | 'member'): Promise<TeamMember> {
    return await pb.collection('team_members').update<TeamMember>(memberId, { role })
  },
  async removeMember(memberId: string): Promise<boolean> {
    return await pb.collection('team_members').delete(memberId)
  },
}

// --- INVITATIONS ---
export const invitationService = {
  async getPendingByTeam(teamId: string): Promise<Invitation[]> {
    return await pb.collection('invitations').getFullList<Invitation>({
      filter: `team = '${teamId}' && status = 'pending'`,
      expand: 'invited_by',
      sort: '-created',
    })
  },
  async createInvitation(
    teamId: string,
    email: string,
    role: 'admin' | 'member',
    invitedBy: string,
  ): Promise<Invitation> {
    // Generate random token
    const token = Array.from(crypto.getRandomValues(new Uint8Array(20)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')

    // Expires in 7 days
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()

    return await pb.collection('invitations').create<Invitation>({
      team: teamId,
      email: email.toLowerCase().trim(),
      role,
      token,
      status: 'pending',
      invited_by: invitedBy,
      expires_at: expiresAt,
    })
  },
  async getByToken(token: string): Promise<Invitation> {
    return await pb.collection('invitations').getFirstListItem<Invitation>(`token = '${token}'`, {
      expand: 'team,invited_by',
    })
  },
  async revokeInvitation(id: string): Promise<Invitation> {
    return await pb.collection('invitations').update<Invitation>(id, { status: 'revoked' })
  },
  async acceptInvitation(
    invitationId: string,
    name: string,
    email: string,
    password: string,
  ): Promise<{ user: User; teamId: string }> {
    const inv = await pb
      .collection('invitations')
      .getOne<Invitation>(invitationId, { expand: 'team' })
    if (inv.status !== 'pending') {
      throw new Error('Este convite não está mais pendente.')
    }
    if (new Date(inv.expires_at) < new Date()) {
      throw new Error('Este convite expirou.')
    }

    // Check if user already exists
    let userRecord: User
    try {
      userRecord = await pb.collection('users').getFirstListItem<User>(`email = '${email}'`)
    } catch (_) {
      // Create user
      userRecord = await pb.collection('users').create<User>({
        email,
        password,
        passwordConfirm: password,
        name,
      })
    }

    // Authenticate user
    await pb.collection('users').authWithPassword(email, password)

    // Create or update active membership
    try {
      const existingMember = await pb
        .collection('team_members')
        .getFirstListItem<TeamMember>(`team = '${inv.team}' && user = '${userRecord.id}'`)
      await pb.collection('team_members').update(existingMember.id, {
        role: inv.role,
        status: 'active',
      })
    } catch (_) {
      await pb.collection('team_members').create({
        team: inv.team,
        user: userRecord.id,
        role: inv.role,
        status: 'active',
      })
    }

    // Mark invitation as accepted
    await pb.collection('invitations').update(inv.id, { status: 'accepted' })

    return { user: userRecord, teamId: inv.team }
  },
}

// --- PIPELINE STAGES ---
export const stageService = {
  async getStages(teamId: string): Promise<PipelineStage[]> {
    return await pb.collection('pipeline_stages').getFullList<PipelineStage>({
      filter: `team = '${teamId}'`,
      sort: 'position',
    })
  },
  async getStagesByTeam(teamId: string): Promise<PipelineStage[]> {
    return await pb.collection('pipeline_stages').getFullList<PipelineStage>({
      filter: `team = '${teamId}'`,
      sort: 'position',
    })
  },
  async createStage(teamId: string, data: Partial<PipelineStage>): Promise<PipelineStage> {
    return await pb.collection('pipeline_stages').create<PipelineStage>({
      team: teamId,
      name: data.name || 'Nova Etapa',
      position: data.position || 99,
      color: data.color || '#3B82F6',
      is_closed: data.is_closed || false,
      follow_up_after_days: data.follow_up_after_days || 0,
    })
  },
  async updateStage(stageId: string, data: Partial<PipelineStage>): Promise<PipelineStage> {
    return await pb.collection('pipeline_stages').update<PipelineStage>(stageId, data)
  },
  async deleteStage(stageId: string): Promise<boolean> {
    return await pb.collection('pipeline_stages').delete(stageId)
  },
  async reorderStages(stages: { id: string; position: number }[]): Promise<void> {
    for (const s of stages) {
      await pb.collection('pipeline_stages').update(s.id, { position: s.position })
    }
  },
}

// --- DEALS ---
export const dealService = {
  async getDeals(teamId: string): Promise<Deal[]> {
    return await pb.collection('deals').getFullList<Deal>({
      filter: `team = '${teamId}'`,
      expand: 'stage,owner',
      sort: '-updated',
    })
  },
  async getDealsByTeam(teamId: string): Promise<Deal[]> {
    return await pb.collection('deals').getFullList<Deal>({
      filter: `team = '${teamId}'`,
      expand: 'stage,owner',
      sort: '-updated',
    })
  },
  async getDeal(id: string): Promise<Deal> {
    return await pb.collection('deals').getOne<Deal>(id, {
      expand: 'stage,owner,team',
    })
  },
  async createDeal(data: Partial<Deal>): Promise<Deal> {
    const now = new Date().toISOString()
    return await pb.collection('deals').create<Deal>(
      {
        ...data,
        last_activity_at: now,
      },
      { expand: 'stage,owner' },
    )
  },
  async updateDeal(id: string, data: Partial<Deal>): Promise<Deal> {
    return await pb.collection('deals').update<Deal>(id, data, { expand: 'stage,owner' })
  },
  async updateDealStage(id: string, stageId: string, isClosed: boolean): Promise<Deal> {
    const updateData: Partial<Deal> = {
      stage: stageId,
      last_activity_at: new Date().toISOString(),
    }
    if (isClosed) {
      updateData.closed_at = new Date().toISOString()
    }
    return await pb.collection('deals').update<Deal>(id, updateData, { expand: 'stage,owner' })
  },
  async deleteDeal(id: string): Promise<boolean> {
    return await pb.collection('deals').delete(id)
  },
}
// --- ACTIVITIES ---
export const activityService = {
  async getActivitiesByDeal(dealId: string): Promise<Activity[]> {
    return await pb.collection('activities').getFullList<Activity>({
      filter: `deal = '${dealId}'`,
      expand: 'created_by',
      sort: '-created',
    })
  },
  async getRecentActivities(teamId: string, limit = 15): Promise<Activity[]> {
    return await pb
      .collection('activities')
      .getList<Activity>(1, limit, {
        filter: `deal.team = '${teamId}'`,
        expand: 'deal,created_by',
        sort: '-created',
      })
      .then((res) => res.items)
  },
  async getUserPendingFollowups(userId: string): Promise<Activity[]> {
    return await pb.collection('activities').getFullList<Activity>({
      filter: `created_by = '${userId}' && completed = false && due_at != ''`,
      expand: 'deal,deal.stage',
      sort: 'due_at',
    })
  },
  async getPendingFollowups(teamId: string): Promise<Activity[]> {
    return await pb.collection('activities').getFullList<Activity>({
      filter: `deal.team = '${teamId}'`,
      expand: 'deal,deal.stage,created_by',
      sort: 'due_at',
    })
  },
  async createActivity(data: Partial<Activity>): Promise<Activity> {
    const act = await pb
      .collection('activities')
      .create<Activity>(data, { expand: 'created_by,deal' })
    // Update deal's last_activity_at
    if (data.deal) {
      await pb.collection('deals').update(data.deal, {
        last_activity_at: new Date().toISOString(),
      })
    }
    return act
  },
  async completeActivity(activityId: string): Promise<Activity> {
    const now = new Date().toISOString()
    return await pb.collection('activities').update<Activity>(activityId, {
      completed: true,
      completed_at: now,
    })
  },
  async deleteActivity(activityId: string): Promise<boolean> {
    return await pb.collection('activities').delete(activityId)
  },
}

// --- NOTIFICATIONS ---
export const notificationService = {
  async getUserNotifications(userId: string): Promise<Notification[]> {
    return await pb.collection('notifications').getFullList<Notification>({
      filter: `user = '${userId}'`,
      sort: '-created',
    })
  },
  async getNotifications(userId: string): Promise<Notification[]> {
    return await pb.collection('notifications').getFullList<Notification>({
      filter: `user = '${userId}'`,
      sort: '-created',
    })
  },
  async markAsRead(id: string): Promise<Notification> {
    return await pb.collection('notifications').update<Notification>(id, { read: true })
  },
  async markAllAsRead(userId: string): Promise<void> {
    const unread = await pb.collection('notifications').getFullList<Notification>({
      filter: `user = '${userId}' && read = false`,
    })
    for (const notif of unread) {
      await pb.collection('notifications').update(notif.id, { read: true })
    }
  },
  async broadcastWonDeal(teamId: string, familyTitle: string, childName?: string): Promise<void> {
    const members = await teamService.getMembers(teamId)
    for (const m of members) {
      if (m.user) {
        await pb
          .collection('notifications')
          .create({
            user: m.user,
            title: '🎓 Nova Matrícula Concluída!',
            message: `${familyTitle}${childName ? ` (${childName})` : ''} concluiu a matrícula com sucesso!`,
            link: '/pipeline',
            read: false,
          })
          .catch(() => {})
      }
    }
  },
}
