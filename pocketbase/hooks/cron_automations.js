// Cron automation for Nexo CRM:
// Checks deals without activities for more than X days according to the stage follow_up_after_days
// and creates an automated follow-up activity for the owner.
cronAdd('automation_followups', '0 * * * *', () => {
  try {
    const teams = $app.findRecordsByFilter('teams', 'automations_enabled = true', '', 50, 0)
    const now = new Date()

    for (let i = 0; i < teams.length; i++) {
      const team = teams[i]
      const stages = $app.findRecordsByFilter(
        'pipeline_stages',
        `team = '${team.id}' && is_closed = false && follow_up_after_days > 0`,
        '',
        50,
        0,
      )

      for (let s = 0; s < stages.length; s++) {
        const stage = stages[s]
        const days = stage.getInt('follow_up_after_days')
        if (days <= 0) continue

        const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000)
        const cutoffIso = cutoff.toISOString().replace('T', ' ').substring(0, 19) + 'Z'

        const deals = $app.findRecordsByFilter(
          'deals',
          `team = '${team.id}' && stage = '${stage.id}' && last_activity_at < '${cutoffIso}'`,
          '',
          50,
          0,
        )

        for (let d = 0; d < deals.length; d++) {
          const deal = deals[d]
          const ownerId = deal.getString('owner')
          if (!ownerId) continue

          // Check if there is already an uncompleted automated follow up for this deal
          const existingActs = $app.findRecordsByFilter(
            'activities',
            `deal = '${deal.id}' && completed = false && type = 'follow-up'`,
            '',
            1,
            0,
          )
          if (existingActs.length > 0) continue

          // Create new follow-up activity
          const actCol = $app.findCollectionByNameOrId('activities')
          const act = new Record(actCol)
          act.set('deal', deal.id)
          act.set('type', 'follow-up')
          act.set('title', `[Automático] Follow-up necessário (${days} dias sem atividade)`)
          act.set('due_at', now.toISOString().replace('T', ' ').substring(0, 19) + 'Z')
          act.set('completed', false)
          act.set('created_by', ownerId)
          $app.save(act)

          // Also notify owner
          const notifCol = $app.findCollectionByNameOrId('notifications')
          const notif = new Record(notifCol)
          notif.set('user', ownerId)
          notif.set('title', '⏰ Follow-up automático gerado')
          notif.set(
            'message',
            `O negócio "${deal.getString('title')}" está há ${days} dias sem atividade.`,
          )
          notif.set('link', `/pipeline?deal=${deal.id}`)
          notif.set('read', false)
          $app.save(notif)
        }
      }
    }
  } catch (err) {
    console.error('Error in automation_followups cron:', err)
  }
})
