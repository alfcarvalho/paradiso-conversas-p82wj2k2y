// Webhook incoming messages receiver for Meta WhatsApp Cloud API
// Receives POST notifications from Meta Cloud API when incoming messages arrive
routerAdd('POST', '/backend/v1/whatsapp/webhook', (e) => {
  try {
    const info = e.requestInfo() || {}
    const body = info.body || {}

    // 1. Obtain raw body for signature verification
    let rawBody = ''
    try {
      if (e.request && e.request.body) {
        if (typeof toString === 'function') {
          rawBody = toString(e.request.body)
        } else if (typeof readerToString === 'function') {
          rawBody = readerToString(e.request.body)
        }
      }
    } catch (_) {}

    if (!rawBody) {
      try {
        rawBody = JSON.stringify(body)
      } catch (_) {
        rawBody = ''
      }
    }

    // 2. Read headers for X-Hub-Signature-256
    const reqHeaders = info.headers || {}
    let signatureHeader =
      reqHeaders['x_hub_signature_256'] ||
      reqHeaders['x-hub-signature-256'] ||
      (e.request && e.request.header ? e.request.header.get('X-Hub-Signature-256') : '') ||
      ''

    // Resolve configured App Secret (env or whatsapp_settings)
    let configuredAppSecret = ($os.getenv('WHATSAPP_APP_SECRET') || '').trim()
    if (!configuredAppSecret) {
      try {
        const records = $app.findRecordsByFilter(
          'whatsapp_settings',
          "app_secret != ''",
          '-updated',
          1,
          0,
        )
        if (records.length > 0) {
          configuredAppSecret = (records[0].getString('app_secret') || '').trim()
        }
      } catch (_) {}
    }

    // 3. Signature verification logic
    if (configuredAppSecret) {
      if (!signatureHeader) {
        console.log(
          'Meta Webhook rejeitado (401): Cabeçalho X-Hub-Signature-256 ausente enquanto App Secret está configurado.',
        )
        return e.string(401, 'Unauthorized: Missing X-Hub-Signature-256')
      }

      // Format is sha256=<hash>
      let expectedHash = signatureHeader
      if (expectedHash.startsWith('sha256=')) {
        expectedHash = expectedHash.substring(7)
      }
      expectedHash = expectedHash.toLowerCase().trim()

      const computedHash = ($security.hs256(rawBody, configuredAppSecret) || '').toLowerCase()

      if (!computedHash || computedHash !== expectedHash) {
        console.log('Meta Webhook rejeitado (401): Assinatura HMAC-SHA256 inválida.')
        return e.string(401, 'Unauthorized: Invalid signature')
      }
    } else {
      console.log(
        'Meta Webhook aviso: App Secret não configurado; validação HMAC-SHA256 ignorada temporariamente.',
      )
    }

    // Meta sends { object: "whatsapp_business_account", entry: [...] }
    const entry = Array.isArray(body.entry) ? body.entry : []
    if (entry.length === 0) {
      // Just ack if empty or heartbeat
      return e.json(200, { status: 'ok', ignored: true })
    }

    // Helper inline to clean phone digits
    const cleanDigits = (p) => {
      if (!p) return ''
      return ('' + p).replace(/\D/g, '')
    }

    let processedCount = 0

    for (let i = 0; i < entry.length; i++) {
      const changes = Array.isArray(entry[i].changes) ? entry[i].changes : []
      for (let c = 0; c < changes.length; c++) {
        const val = changes[c].value || {}
        const metadata = val.metadata || {}
        const phoneNumberId = metadata.phone_number_id || ''
        const messages = Array.isArray(val.messages) ? val.messages : []
        const contacts = Array.isArray(val.contacts) ? val.contacts : []

        // Resolve team for this webhook message: ONLY by matching phone_number_id
        let resolvedTeamId = ''
        if (phoneNumberId) {
          try {
            const matchedSettings = $app.findRecordsByFilter(
              'whatsapp_settings',
              `phone_number_id = '${phoneNumberId}'`,
              '-updated',
              1,
              0,
            )
            if (matchedSettings.length > 0) {
              resolvedTeamId = matchedSettings[0].getString('team')
            }
          } catch (_) {}
        }

        // Sem match de phone_number_id: IGNORAR SEM FALLBACK DE PRIMEIRA EQUIPE
        if (!resolvedTeamId) {
          console.log(
            `Meta Webhook: ignorando mensagem - nenhum time encontrado com phone_number_id="${phoneNumberId}".`,
          )
          continue
        }

        // Map contact profiles (wa_id -> profile.name)
        const profileMap = {}
        for (let k = 0; k < contacts.length; k++) {
          const ct = contacts[k]
          if (ct.wa_id && ct.profile && ct.profile.name) {
            profileMap[ct.wa_id] = ct.profile.name
          }
        }

        for (let m = 0; m < messages.length; m++) {
          const msg = messages[m]
          const fromRaw = msg.from || ''
          const fromDigits = cleanDigits(fromRaw)
          if (!fromDigits) continue

          // Extract text content from message
          let messageText = ''
          if (msg.type === 'text' && msg.text && msg.text.body) {
            messageText = msg.text.body.trim()
          } else if (msg.type === 'button' && msg.button && msg.button.text) {
            messageText = msg.button.text.trim()
          } else if (msg.type === 'interactive') {
            if (msg.interactive?.button_reply?.title) {
              messageText = msg.interactive.button_reply.title
            } else if (msg.interactive?.list_reply?.title) {
              messageText = msg.interactive.list_reply.title
            }
          } else {
            messageText = `[Mensagem recebida tipo: ${msg.type || 'outro'}]`
          }

          const contactProfileName = profileMap[fromRaw] || profileMap[fromDigits] || ''

          // 1. Search for existing Deal in this team matching phone
          let existingDeal = null
          try {
            const deals = $app.findRecordsByFilter(
              'deals',
              `team = '${resolvedTeamId}'`,
              '-created',
              150,
              0,
            )
            for (let d = 0; d < deals.length; d++) {
              const dl = deals[d]
              const dPhone = cleanDigits(dl.getString('contact_phone'))
              if (
                dPhone &&
                (dPhone.endsWith(fromDigits.slice(-8)) || fromDigits.endsWith(dPhone.slice(-8)))
              ) {
                existingDeal = dl
                break
              }
            }
          } catch (_) {}

          const nowIso = new Date().toISOString()
          const nowDateStr = new Date().toLocaleDateString('pt-BR')

          if (existingDeal) {
            // Case A: Existing deal -> append note/message and update last_activity_at without duplicate
            try {
              const currentNotes = existingDeal.getString('notes') || ''
              const updatedNotes = currentNotes
                ? `${currentNotes}\n[WhatsApp ${nowDateStr}]: ${messageText}`
                : `[WhatsApp ${nowDateStr}]: ${messageText}`

              existingDeal.set('notes', updatedNotes)
              existingDeal.set('last_activity_at', nowIso.replace('T', ' ').substring(0, 19) + 'Z')
              $app.save(existingDeal)

              // Notify deal owner if assigned
              const ownerId = existingDeal.getString('owner')
              if (ownerId) {
                try {
                  const notifCol = $app.findCollectionByNameOrId('notifications')
                  const notif = new Record(notifCol)
                  notif.set('user', ownerId)
                  notif.set('title', 'Nova mensagem de WhatsApp')
                  notif.set(
                    'message',
                    `Mensagem recebida de ${existingDeal.getString('title')}: "${messageText.substring(0, 80)}"`,
                  )
                  notif.set('link', `/pipeline?deal=${existingDeal.id}`)
                  notif.set('read', false)
                  $app.save(notif)
                } catch (_) {}
              }
            } catch (errUp) {
              console.log('Error updating existing deal notes:', errUp.message)
            }
          } else {
            // Case B: New phone number -> create new deal in first pipeline stage with round-robin
            let assignedUserId = null
            let assignedUserName = 'Equipe Comercial'

            try {
              // Active team members with secretaria or admin role (or active members if none)
              let members = $app.findRecordsByFilter(
                'team_members',
                `team = '${resolvedTeamId}' && status = 'active' && (role = 'secretaria' || role = 'admin')`,
                'created',
                50,
                0,
              )
              if (members.length === 0) {
                members = $app.findRecordsByFilter(
                  'team_members',
                  `team = '${resolvedTeamId}' && status = 'active'`,
                  'created',
                  50,
                  0,
                )
              }

              if (members.length > 0) {
                const totalDeals = $app.countRecords('deals')
                const pickedMember = members[totalDeals % members.length]
                assignedUserId = pickedMember.getString('user')
                try {
                  const uRec = $app.findRecordById('users', assignedUserId)
                  assignedUserName = uRec.getString('name')
                } catch (_) {}
              }
            } catch (errMember) {
              console.log('Error in round robin assignment:', errMember.message)
            }

            // Find first stage for this team
            let firstStageId = ''
            try {
              const stages = $app.findRecordsByFilter(
                'pipeline_stages',
                `team = '${resolvedTeamId}'`,
                'position',
                1,
                0,
              )
              if (stages.length > 0) {
                firstStageId = stages[0].id
              }
            } catch (_) {}

            try {
              const dealsCol = $app.findCollectionByNameOrId('deals')
              const newDeal = new Record(dealsCol)
              newDeal.set('team', resolvedTeamId)

              const dealTitle = contactProfileName
                ? `Família ${contactProfileName.trim().split(' ').pop() || contactProfileName}`
                : `Lead WhatsApp (+${fromDigits})`

              newDeal.set('title', dealTitle)
              if (contactProfileName) {
                newDeal.set('contact_name', contactProfileName)
              }
              newDeal.set('contact_phone', '+' + fromDigits)
              newDeal.set('origin', 'outro')
              if (firstStageId) {
                newDeal.set('stage', firstStageId)
              }
              if (assignedUserId) {
                newDeal.set('owner', assignedUserId)
              }

              newDeal.set(
                'notes',
                `Lead criado automaticamente via WhatsApp Oficial Meta em ${nowDateStr}.\nPrimeira mensagem: "${messageText}"\nResponsável atribuído via rodízio: ${assignedUserName}`,
              )
              newDeal.set('last_activity_at', nowIso.replace('T', ' ').substring(0, 19) + 'Z')
              $app.save(newDeal)
              existingDeal = newDeal

              // Notify the assigned member
              if (assignedUserId) {
                try {
                  const notifCol = $app.findCollectionByNameOrId('notifications')
                  const notif = new Record(notifCol)
                  notif.set('user', assignedUserId)
                  notif.set('title', 'Novo Lead WhatsApp Oficial')
                  notif.set(
                    'message',
                    `Nova conversa recebida no WhatsApp da escola (${dealTitle}). Atribuído para você via rodízio.`,
                  )
                  notif.set('link', `/pipeline?deal=${newDeal.id}`)
                  notif.set('read', false)
                  $app.save(notif)
                } catch (_) {}
              }
            } catch (errNew) {
              console.log('Error auto-creating deal from WhatsApp webhook:', errNew.message)
            }
          }

          // Also keep whatsapp_conversations in sync for chat simulator/history
          try {
            let convRecord = null
            const existingConvs = $app.findRecordsByFilter(
              'whatsapp_conversations',
              `team = '${resolvedTeamId}' && phone_number = '${'+' + fromDigits}'`,
              '-created',
              1,
              0,
            )

            let history = []
            if (existingConvs.length > 0) {
              convRecord = existingConvs[0]
              const raw = convRecord.get('messages_history')
              if (raw) {
                try {
                  history =
                    typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
                } catch (_) {}
              }
            } else {
              const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
              convRecord = new Record(convCol)
              convRecord.set('team', resolvedTeamId)
              convRecord.set('phone_number', '+' + fromDigits)
              convRecord.set(
                'family_name',
                contactProfileName ? `Família ${contactProfileName}` : `Lead +${fromDigits}`,
              )
              convRecord.set('status', 'bot_active')
            }

            if (!Array.isArray(history)) history = []
            history.push({
              sender: 'family',
              text: messageText,
              timestamp: nowIso,
            })

            convRecord.set('last_message', messageText)
            convRecord.set('last_message_at', nowIso)
            convRecord.set('message_count', history.length)
            convRecord.set('messages_history', JSON.stringify(history))
            if (existingDeal) {
              convRecord.set('deal', existingDeal.id)
            }
            $app.save(convRecord)
          } catch (errConv) {
            console.log('Error updating whatsapp_conversations record:', errConv.message)
          }

          processedCount++
        }
      }
    }

    return e.json(200, { status: 'ok', processed: processedCount })
  } catch (err) {
    console.log('Error in WhatsApp webhook POST:', err.message)
    // Return 200 to Meta even on internal error to prevent webhook retries flooding
    return e.json(200, { status: 'error', error: err.message })
  }
})
