// ============================================================================
// RADAR DAS AUTOMAÇÕES — SÓ LEITURA (25/11/2026)
//
// Objetivo: dar ao proprietário a lista do que existe e do que voltaria a
// acontecer se a pausa global fosse desligada — sem alterar NADA.
//
// Devolve:
//   - os interruptores do time (automations_enabled, followup_auto_send,
//     followup_auto_limit, visit_test_mode);
//   - as automações configuradas (automations_config), com gatilho, canal,
//     ativa/inativa e quantas vezes já dispararam (automations_log);
//   - quantas conversas HOJE cairiam em cada automação de mensagem;
//   - quantas visitas HOJE receberiam véspera / lembrete / pós-visita;
//   - quantos negócios HOJE receberiam follow-up.
//
// Nenhum $http.send para a Meta. Nenhum $app.save. É leitura pura.
//
// GET /backend/v1/public/radar-automacoes-t5n2x8?team_id=...
// ============================================================================

routerAdd('GET', '/backend/v1/public/radar-automacoes-t5n2x8', (e) => {
  try {
    const q = e.requestInfo().query || {}
    const teamId = ('' + (q.team_id || '3oa9s5vp8qv4wsu')).trim()

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      return d.length >= 4 ? '****' + d.slice(-4) : ''
    }
    const agora = Date.now()
    const DOIS_DIAS = 2 * 24 * 60 * 60 * 1000

    // ---- 1. Interruptores do time --------------------------------------
    let team = null
    const interruptores = {}
    try {
      team = $app.findRecordById('teams', teamId)
      interruptores.automations_enabled = Boolean(team.getBool('automations_enabled'))
      interruptores.followup_auto_send = Boolean(team.getBool('followup_auto_send'))
      interruptores.followup_auto_limit = team.getInt('followup_auto_limit')
      interruptores.visit_test_mode = Boolean(team.getBool('visit_test_mode'))
      interruptores.nome = team.getString('name') || ''
    } catch (errTeam) {
      return e.json(200, { ok: false, erro: 'time não encontrado: ' + errTeam.message })
    }

    // ---- 2. Automações configuradas ------------------------------------
    const configuradas = []
    try {
      const cfgs = $app.findRecordsByFilter('automations_config', 'team = {:t}', '', 200, 0, {
        t: teamId,
      })
      for (let i = 0; i < cfgs.length; i++) {
        const c = cfgs[i]
        configuradas.push({
          id: c.id,
          trigger_key: c.getString('trigger_key') || '',
          nome: c.getString('name') || '',
          ativa: Boolean(c.getBool('enabled')),
          canal: c.getString('channel') || '',
          atraso_dias: c.getInt('delay_days'),
          tem_texto_whatsapp: Boolean((c.getString('template_whatsapp') || '').trim()),
          tem_texto_email: Boolean((c.getString('template_email_body') || '').trim()),
        })
      }
    } catch (errCfg) {
      configuradas.push({ erro: errCfg.message })
    }

    // ---- 3. Histórico de disparos (automations_log) ---------------------
    const porGatilho = {}
    let totalLogs = 0
    try {
      const logs = $app.findRecordsByFilter('automations_log', 'team = {:t}', '-created', 2000, 0, {
        t: teamId,
      })
      totalLogs = logs.length
      for (let i = 0; i < logs.length; i++) {
        const k = logs[i].getString('trigger_key') || '(vazio)'
        const st = logs[i].getString('status') || '(vazio)'
        if (!porGatilho[k]) porGatilho[k] = { total: 0, por_status: {} }
        porGatilho[k].total++
        porGatilho[k].por_status[st] = (porGatilho[k].por_status[st] || 0) + 1
      }
    } catch (errLog) {
      porGatilho.erro = errLog.message
    }

    // ---- 4. Reengajamento: quem receberia HOJE -------------------------
    let convsBotAtivas = 0
    const reengajamento = { candidatas: 0, seriam_encerradas: 0, amostra: [] }
    try {
      const convs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        "team = {:t} && status = 'bot_active'",
        '-last_message_at',
        300,
        0,
        { t: teamId },
      )
      convsBotAtivas = convs.length
      for (let i = 0; i < convs.length; i++) {
        const conv = convs[i]
        let lastInbound = 0
        let lastMessage = 0
        try {
          const li = conv.getString('last_inbound_at') || ''
          const lm = conv.getString('last_message_at') || ''
          if (li) lastInbound = new Date(li).getTime()
          if (lm) lastMessage = new Date(lm).getTime()
        } catch (_) {}
        const jaRetomou = Boolean((conv.getString('reengagement_sent_at') || '').trim())
        const silencioMs = agora - (lastInbound || 0)

        if (lastInbound > 0 && lastMessage >= lastInbound && jaRetomou && silencioMs >= DOIS_DIAS) {
          reengajamento.seriam_encerradas++
          if (reengajamento.amostra.length < 10) {
            reengajamento.amostra.push({
              tel: mascarar(conv.getString('phone_number')),
              acao: 'encerrar',
              dias_de_silencio: Math.floor(silencioMs / 86400000),
            })
          }
          continue
        }
        if (jaRetomou) continue
        if (lastMessage <= 0 || lastMessage < lastInbound) continue
        const semRespostaMs = agora - lastMessage
        if (semRespostaMs < DOIS_DIAS) continue
        reengajamento.candidatas++
        if (reengajamento.amostra.length < 10) {
          reengajamento.amostra.push({
            tel: mascarar(conv.getString('phone_number')),
            acao: 'retomar (2 dias sem resposta)',
            dias_de_silencio: Math.floor(semRespostaMs / 86400000),
          })
        }
      }
    } catch (errConv) {
      reengajamento.erro = errConv.message
    }

    // ---- 5. Visitas: o que sairia HOJE ---------------------------------
    const visitas = {
      vespera: 0,
      lembrete_1h: 0,
      pos_visita: 0,
      total_visitas_futuras: 0,
      modo_teste_bloqueando: Boolean(interruptores.visit_test_mode),
    }
    try {
      const deals = $app.findRecordsByFilter('deals', 'visit_date != ""', 'visit_date', 3000, 0)
      for (let i = 0; i < deals.length; i++) {
        const d = deals[i]
        if (d.getString('team') !== teamId) continue
        const titular = (d.getString('title') || '').toUpperCase()
        const marcas = (d.getString('notes') || '').toUpperCase()
        if (
          titular.indexOf('[DEMO]') !== -1 ||
          titular.indexOf('[TESTE]') !== -1 ||
          titular.indexOf('DEMO') === 0 ||
          marcas.indexOf('[DEMO]') !== -1 ||
          marcas.indexOf('TESTE AUTOMATIZADO') !== -1
        ) {
          continue
        }
        let vd = null
        try {
          vd = d.getDateTime('visit_date')
        } catch (_) {}
        if (!vd) continue
        const ms = vd.unix() * 1000
        const diff = ms - agora
        if (diff < -40 * 24 * 60 * 60 * 1000) continue
        if (diff > 0) visitas.total_visitas_futuras++

        const notas = d.getString('notes') || ''
        const telefone = d.getString('contact_phone')
        if (!telefone) continue

        // véspera: visita amanhã a partir das 13h (hora da escola)
        const emBr = new Date(ms - 3 * 60 * 60 * 1000)
        const hojeBr = new Date(agora - 3 * 60 * 60 * 1000)
        const ymd = (dt) =>
          dt.getUTCFullYear() * 10000 + (dt.getUTCMonth() + 1) * 100 + dt.getUTCDate()
        const amanha = ymd(new Date(hojeBr.getTime() + 24 * 60 * 60 * 1000))
        if (
          ymd(emBr) === amanha &&
          hojeBr.getUTCHours() >= 13 &&
          notas.indexOf('[visita:vespera]') === -1
        ) {
          visitas.vespera++
        }
        if (diff > 0 && diff <= 75 * 60 * 1000 && notas.indexOf('[visita:lembrete-1h]') === -1) {
          visitas.lembrete_1h++
        }
        const passouMin = -diff / 60000
        if (passouMin >= 60 && passouMin <= 60 * 36 && notas.indexOf('[visita:pos]') === -1) {
          visitas.pos_visita++
        }
      }
    } catch (errVis) {
      visitas.erro = errVis.message
    }

    // ---- 6. Follow-up de negócio parado --------------------------------
    const followup = { etapas_com_regra: [], total_candidatos: 0, sairiam_agora: 0 }
    try {
      const etapas = $app.findRecordsByFilter(
        'pipeline_stages',
        "team = {:t} && outcome = '' && follow_up_after_days > 0",
        '',
        50,
        0,
        { t: teamId },
      )
      for (let s = 0; s < etapas.length; s++) {
        const stage = etapas[s]
        const dias = stage.getInt('follow_up_after_days')
        if (dias <= 0) continue
        const cutoffIso =
          new Date(agora - dias * 86400000).toISOString().replace('T', ' ').substring(0, 19) + 'Z'
        let deals = []
        try {
          deals = $app.findRecordsByFilter(
            'deals',
            "team = '{t}' && stage = '{s}' && last_activity_at < '{c}'"
              .replace('{t}', teamId)
              .replace('{s}', stage.id)
              .replace('{c}', cutoffIso),
            '',
            200,
            0,
          )
        } catch (_) {
          deals = []
        }
        let semTel = 0
        let jaEnviado = 0
        let alcancaveis = 0
        let teste = 0
        let baseHistorica = 0
        let semOrigem = 0
        for (let d = 0; d < deals.length; d++) {
          const dl = deals[d]
          if (dl.getString('followup_sent_at')) {
            jaEnviado++
            continue
          }
          if (!(dl.getString('contact_phone') || '').replace(/\D/g, '')) {
            semTel++
            continue
          }
          // MESMO freio do cron (FREIO 0): teste e base histórica não recebem.
          const tit = (dl.getString('title') || '').trim()
          const obs = (dl.getString('notes') || '').toLowerCase()
          const ehTeste = /^\[(teste|demo)\]/i.test(tit) || /^teste\b/i.test(tit)
          const ehHist =
            obs.indexOf('base histórica') !== -1 ||
            obs.indexOf('base historica') !== -1 ||
            obs.indexOf('não é lead novo') !== -1 ||
            obs.indexOf('nao e lead novo') !== -1 ||
            obs.indexOf('recontato') !== -1
          if (ehTeste) {
            teste++
            continue
          }
          if (ehHist) {
            baseHistorica++
            continue
          }
          // Quantos NÃO têm marca nenhuma de origem (os que efetivamente
          // sairiam, e cuja natureza ninguém sabe ao certo).
          if (!dl.getString('origin') || dl.getString('origin') === 'outro') semOrigem++
          alcancaveis++
        }
        followup.etapas_com_regra.push({
          etapa: stage.getString('name'),
          dias_sem_atividade: dias,
          parados: deals.length,
          ja_avisados: jaEnviado,
          sem_telefone: semTel,
          bloqueados_teste: teste,
          bloqueados_base_historica: baseHistorica,
          sem_origem_definida: semOrigem,
          receberiam: alcancaveis,
        })
        followup.total_candidatos += alcancaveis
      }
      const teto = interruptores.followup_auto_limit || 20
      followup.sairiam_agora = interruptores.followup_auto_send
        ? Math.min(followup.total_candidatos, teto)
        : 0
    } catch (errFu) {
      followup.erro = errFu.message
    }

    return e.json(200, {
      ok: true,
      team_id: teamId,
      interruptores: interruptores,
      automacoes_configuradas: configuradas,
      disparos_registrados: { total: totalLogs, por_gatilho: porGatilho },
      conversas_bot_ativas: convsBotAtivas,
      reengajamento_2_dias: reengajamento,
      visitas_hoje: visitas,
      followup: followup,
      verificado_em: new Date().toISOString(),
    })
  } catch (err) {
    return e.json(500, { ok: false, erro: err.message })
  }
})
