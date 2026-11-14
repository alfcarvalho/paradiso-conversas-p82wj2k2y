// Agendamento de visita — formulário público + calendário de horários.
//
// COMO FUNCIONA
// -------------
// A família preenche nome dos pais, nome da criança, nascimento, o período que
// pretende (semi integral / integral / regular) e como conheceu a escola.
// Depois escolhe um horário livre de visita. O sistema grava o negócio em
// "Visita Agendada" e dispara as mensagens de acompanhamento.
//
// JORNADA COMPLETA (pedido da direção em 14/11/2026)
// --------------------------------------------------
//   visita marcada        → mensagem de confirmação já no agendamento
//   véspera (dia anterior) → confirmação da visita
//   1 hora antes           → lembrete com endereço
//   depois da visita       → "o que achou?", tirar dúvidas e mandar o link
//                            da pré-matrícula
//
// REGRA DE OURO (janela de 24h do WhatsApp)
// -----------------------------------------
// A Meta só deixa mandar texto livre até 24h depois da última mensagem da
// FAMÍLIA. Passado isso, só template aprovado. Por isso:
//   - se a última mensagem da família foi há menos de 23h → texto livre
//     (mais natural, e não custa template);
//   - senão → usa o template aprovado `lembrete_visita`;
//   - se não houver template para o caso, registra a falha na visita e a
//     secretaria vê na tela. NUNCA inventa um "enviado" que não aconteceu.
//
// HORÁRIOS DA VISITA
// ------------------
// A agenda é fixa por dia da semana (as visitas são acompanhadas por alguém da
// equipe, não é slot de calendário). Duas visitas simultâneas na mesma sala
// atrapalham o atendimento, então cada horário aceita 1 família.

// ---------------------------------------------------------------- tabela
// 0 = domingo … 6 = sábado. `null` = não há visita nesse dia.
// Segunda a sexta: 8h às 17h. Sábado: só de manhã.
const AGENDA_ANTERIOR = null

routerAdd('GET', '/backend/v1/public/horarios-visita/{slug}', (e) => {
  try {
    const slug = ('' + (e.request.pathValue('slug') || '')).trim().toLowerCase()

    // resolve a escola (comparação em memória: filtro por campo novo não resolve
    // no runtime do hook — ver public_pre_matricula.js)
    let teamId = ''
    try {
      const times = $app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        let apelido = ''
        try {
          apelido = (times[i].getString('public_slug') || '').trim().toLowerCase()
        } catch (_) {
          apelido = ''
        }
        if ((apelido && apelido === slug) || times[i].id === slug) {
          teamId = times[i].id
          break
        }
      }
    } catch (_) {}
    if (!teamId) return e.json(404, { ok: false, erro: 'Escola não encontrada' })

    // quantas visitas já existem por horário (para não ofertar o que está cheio)
    const ocupados = {}
    try {
      const deals = $app.findRecordsByFilter(
        'deals',
        'team = {:t} && visit_date != ""',
        'visit_date',
        5000,
        0,
        { t: teamId },
      )
      for (let i = 0; i < deals.length; i++) {
        const vd = deals[i].getDateTime('visit_date')
        if (!vd) continue
        const iso = vd.string()
        if (!iso) continue
        ocupados[iso.substring(0, 16)] = (ocupados[iso.substring(0, 16)] || 0) + 1
      }
    } catch (errOc) {
      console.log('horarios-visita: erro ao contar ocupados: ' + errOc.message)
    }

    // grade: próximos 21 dias, só dias úteis e sábado de manhã
    const HORARIOS_SEMANA = ['08:00', '09:10', '10:20', '14:00', '15:10', '16:20']
    const HORARIOS_SABADO = ['08:30', '09:40', '10:50']

    const hoje = new Date()
    const dias = []
    for (let d = 0; d < 21 && dias.length < 12; d++) {
      const dia = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + d)
      const dow = dia.getDay()
      if (dow === 0) continue // domingo não tem visita
      const lista = dow === 6 ? HORARIOS_SABADO : HORARIOS_SEMANA

      const slots = []
      for (let s = 0; s < lista.length; s++) {
        const hora = lista[s]
        const chave = new Date(
          dia.getFullYear(),
          dia.getMonth(),
          dia.getDate(),
          parseInt(hora.substring(0, 2), 10),
          parseInt(hora.substring(3, 5), 10),
        )
        // 2 horas de antecedência mínima
        if (chave.getTime() - hoje.getTime() < 2 * 60 * 60 * 1000) continue
        // a chave de ocupação precisa estar no mesmo formato do banco (UTC)
        const chaveIso = chave.toISOString().substring(0, 16)
        const qtd = ocupados[chaveIso] || 0
        if (qtd >= 1) continue
        slots.push(hora)
      }
      if (slots.length === 0) continue
      dias.push({
        data:
          dia.getFullYear() +
          '-' +
          String(dia.getMonth() + 1).padStart(2, '0') +
          '-' +
          String(dia.getDate()).padStart(2, '0'),
        dia_semana: dow,
        rotulo:
          ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][dow] +
          ' · ' +
          String(dia.getDate()).padStart(2, '0') +
          '/' +
          String(dia.getMonth() + 1).padStart(2, '0'),
        horarios: slots,
      })
    }

    return e.json(200, { ok: true, dias: dias })
  } catch (err) {
    console.log('horarios-visita erro: ' + err.message)
    return e.json(500, { ok: false, erro: 'Não foi possível carregar os horários.' })
  }
})

// ---------------------------------------------------------------------------
// POST /backend/v1/public/agendar-visita
// ---------------------------------------------------------------------------
routerAdd('POST', '/backend/v1/public/agendar-visita', (e) => {
  const erros = []
  try {
    const b = (e.requestInfo() || {}).body || {}

    const limpar = (v) => ('' + (v || '')).replace(/\s+/g, ' ').trim()
    const soDigitos = (v) => ('' + (v || '')).replace(/\D/g, '')

    // anti-bot
    if (limpar(b._gotcha) !== '') return e.json(200, { ok: true })

    const slug = limpar(b.school_slug).toLowerCase()
    if (!slug) return e.badRequestError('school_slug é obrigatório')

    let teamId = ''
    let teamName = ''
    try {
      const times = $app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        let apelido = ''
        try {
          apelido = (times[i].getString('public_slug') || '').trim().toLowerCase()
        } catch (_) {
          apelido = ''
        }
        if ((apelido && apelido === slug) || times[i].id === slug) {
          teamId = times[i].id
          teamName = times[i].getString('name') || ''
          break
        }
      }
    } catch (_) {}
    if (!teamId) return e.badRequestError('Escola não encontrada')

    // ------------------------------------------------------------- dados
    const mae = limpar(b.mae)
    const pai = limpar(b.pai)
    const crianca = limpar(b.crianca_nome)
    const nascimento = limpar(b.crianca_nascimento)
    const periodo = limpar(b.periodo)
    const comoConheceu = limpar(b.como_conheceu)
    const observacoes = ('' + (b.observacoes || '')).trim().slice(0, 1000)
    const consentimento = b.consentimento === true

    let telefone = soDigitos(b.telefone)
    if (telefone.length === 10 || telefone.length === 11) telefone = '55' + telefone

    const data = limpar(b.data) // YYYY-MM-DD
    const hora = limpar(b.hora) // HH:MM

    if (!mae && !pai) erros.push('Informe o nome da mãe ou do pai.')
    if (telefone.length < 12 || telefone.length > 15)
      erros.push('Informe um WhatsApp válido com DDD.')
    if (crianca.length < 3) erros.push('Informe o nome completo da criança.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento))
      erros.push('Informe a data de nascimento da criança.')
    if (!consentimento) erros.push('É necessário autorizar o uso dos dados.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !/^\d{2}:\d{2}$/.test(hora)) {
      erros.push('Escolha o dia e o horário da visita.')
    }

    const PERIODOS = ['Semi-integral', 'Integral', 'Regular', 'Ainda não sei']
    const periodoFinal = PERIODOS.indexOf(periodo) !== -1 ? periodo : 'Ainda não sei'

    if (erros.length > 0) return e.json(400, { ok: false, erros: erros })

    // -------------------------------------------------- horário é válido?
    const chaveIso = data + ' ' + hora + ':00.000Z'
    const alvo = new Date(data + 'T' + hora + ':00')
    if (isNaN(alvo.getTime())) return e.json(400, { ok: false, erros: ['Data inválida.'] })
    if (alvo.getTime() - Date.now() < 60 * 60 * 1000) {
      return e.json(400, {
        ok: false,
        erros: ['Escolha um horário com pelo menos 1 hora de antecedência.'],
      })
    }
    const dow = alvo.getDay()
    const permitidos =
      dow === 0
        ? []
        : dow === 6
          ? ['08:30', '09:40', '10:50']
          : ['08:00', '09:10', '10:20', '14:00', '15:10', '16:20']
    if (permitidos.indexOf(hora) === -1) {
      return e.json(400, { ok: false, erros: ['Este horário não está disponível para visita.'] })
    }

    // ------------------------------------------------------- vaga livre?
    let jaOcupado = false
    try {
      const doDia = $app.findRecordsByFilter(
        'deals',
        'team = {:t} && visit_date != ""',
        'visit_date',
        5000,
        0,
        { t: teamId },
      )
      const alvoMin = alvo.getTime().toString()
      for (let i = 0; i < doDia.length; i++) {
        const vd = doDia[i].getDateTime('visit_date')
        if (!vd) continue
        const t = vd.unix() * 1000
        if (Math.abs(t - alvo.getTime()) < 60 * 1000) {
          jaOcupado = true
          break
        }
      }
    } catch (_) {}

    if (jaOcupado) {
      return e.json(409, {
        ok: false,
        erros: ['Esse horário acabou de ser ocupado. Escolha outro.'],
      })
    }

    // ------------------------------------------------------- etapa do funil
    let stageVisita = ''
    try {
      const etapas = $app.findRecordsByFilter(
        'pipeline_stages',
        'team = {:t}',
        'position',
        100,
        0,
        {
          t: teamId,
        },
      )
      for (let i = 0; i < etapas.length; i++) {
        if ((etapas[i].getString('name') || '').toLowerCase().indexOf('visita agendada') !== -1) {
          stageVisita = etapas[i].id
          break
        }
      }
      if (!stageVisita) {
        for (let i = 0; i < etapas.length; i++) {
          if (!etapas[i].getBool('is_closed')) {
            stageVisita = etapas[i].id
            break
          }
        }
      }
    } catch (_) {}
    if (!stageVisita)
      return e.json(500, { ok: false, erros: ['Funil da escola sem etapa aberta.'] })

    // ------------------------------------------- família já está no funil?
    const chave = telefone.slice(-8)
    let deal = null
    try {
      const todos = $app.findRecordsByFilter('deals', 'team = {:t}', '-created', 20000, 0, {
        t: teamId,
      })
      for (let i = 0; i < todos.length; i++) {
        const p = soDigitos(todos[i].getString('contact_phone'))
        if (p && p.slice(-8) === chave) {
          deal = todos[i]
          break
        }
      }
    } catch (_) {}

    const agoraIso = new Date().toISOString()
    const agoraPb = agoraIso.replace('T', ' ').substring(0, 19) + 'Z'
    const nomeContato = mae || pai
    const dataBr = data.substring(8, 10) + '/' + data.substring(5, 7) + '/' + data.substring(0, 4)

    const linhaRastro =
      '[Agendamento de visita] ' +
      dataBr +
      ' às ' +
      hora +
      ' · ' +
      crianca +
      ' (' +
      nascimento.split('-').reverse().join('/') +
      ')' +
      ' · período pretendido: ' +
      periodoFinal +
      (comoConheceu ? ' · como conheceu: ' + comoConheceu : '') +
      (observacoes ? ' · obs: ' + observacoes : '')

    let criadoAgora = false
    if (deal) {
      if (!deal.getString('contact_name')) deal.set('contact_name', nomeContato)
      if (!deal.getString('contact_phone')) deal.set('contact_phone', telefone)
      if (mae && !deal.getString('mother_name')) deal.set('mother_name', mae)
      if (pai && !deal.getString('father_name')) deal.set('father_name', pai)
      deal.set('visit_date', chaveIso)
      deal.set('registration_link_sent_at', '')
      const notasAntigas = deal.getString('notes') || ''
      if (notasAntigas.indexOf(linhaRastro) === -1) {
        deal.set('notes', (notasAntigas ? notasAntigas + '\n' : '') + linhaRastro)
      }
      // só avança se ainda estiver antes da visita; nunca volta o funil
      const etapaAtual = deal.getString('stage')
      if (!etapaAtual || etapaAtual === stageVisita) {
        deal.set('stage', stageVisita)
      } else {
        try {
          const atual = $app.findRecordById('pipeline_stages', etapaAtual)
          const posAtual = atual.getInt('position')
          const posVisita = $app.findRecordById('pipeline_stages', stageVisita).getInt('position')
          if (posAtual < posVisita) deal.set('stage', stageVisita)
        } catch (_) {}
      }
      deal.set('last_activity_at', agoraPb)
      $app.save(deal)
    } else {
      const col = $app.findCollectionByNameOrId('deals')
      const novo = new Record(col)
      novo.set('team', teamId)
      novo.set('title', nomeContato + ' — visita agendada')
      novo.set('contact_name', nomeContato)
      novo.set('contact_phone', telefone)
      if (mae) novo.set('mother_name', mae)
      if (pai) novo.set('father_name', pai)
      novo.set('child_name', crianca)
      novo.set('child_dob', nascimento + ' 12:00:00.000Z')
      novo.set('visit_date', chaveIso)
      novo.set('stage', stageVisita)
      novo.set('origin', 'site')
      novo.set('outcome', 'em_andamento')
      novo.set('last_activity_at', agoraPb)
      novo.set('notes', linhaRastro + ' · consentimento LGPD registrado')
      $app.save(novo)
      deal = novo
      criadoAgora = true
    }

    // ------------------------------------------------------ criança
    try {
      const norm = (s) =>
        ('' + (s || ''))
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      const ja = $app.findRecordsByFilter('deal_children', 'deal = {:d}', 'position', 50, 0, {
        d: deal.id,
      })
      let existe = false
      for (let i = 0; i < ja.length; i++) {
        if (norm(ja[i].getString('full_name')) === norm(crianca)) existe = true
      }
      if (!existe) {
        const colFilhos = $app.findCollectionByNameOrId('deal_children')
        const f = new Record(colFilhos)
        f.set('team', teamId)
        f.set('deal', deal.id)
        f.set('full_name', crianca)
        f.set('birth_date', nascimento + ' 12:00:00.000Z')
        f.set('notes', 'período pretendido: ' + periodoFinal + ' · visita agendada pelo site')
        f.set('position', Math.min(ja.length + 1, 5))
        $app.save(f)
      }
    } catch (errFilho) {
      console.log('agendar-visita: erro ao gravar criança: ' + errFilho.message)
    }

    // ------------------------------------------- mensagem de confirmação
    // Tentativa imediata. Se a janela de 24h estiver fechada, o cron da
    // véspera tenta de novo com template.
    let confirmacao = 'pendente'
    try {
      const primeiro = (nomeContato || '').split(' ')[0]
      const texto =
        'Olá, ' +
        primeiro +
        '! Sua visita à Escola Paradiso está marcada para ' +
        dataBr +
        ' às ' +
        hora +
        '. A visita dura cerca de 40 minutos e é acompanhada pela nossa equipe. ' +
        'Endereço: QE 26, Conjunto A, casa 1 — Guará II. ' +
        'Se precisar remarcar, é só responder aqui.'
      const r = enviarWhats(teamId, telefone, texto, 'bot', deal.id)
      confirmacao = r.ok ? 'enviada' : 'falhou:' + (r.motivo || '')
    } catch (errMsg) {
      confirmacao = 'falhou: ' + errMsg.message
    }

    // avisa a equipe dentro do CRM
    try {
      const colNotif = $app.findCollectionByNameOrId('notifications')
      const membros = $app.findRecordsByFilter('team_members', 'team = {:t}', '', 50, 0, {
        t: teamId,
      })
      for (let i = 0; i < membros.length && i < 10; i++) {
        const u = membros[i].getString('user')
        if (!u) continue
        const n = new Record(colNotif)
        n.set('user', u)
        n.set('title', 'Visita agendada: ' + (primeiroNomeDe(nomeContato) || 'família'))
        n.set('message', dataBr + ' às ' + hora + ' — ' + crianca + '. Confira na agenda.')
        try {
          n.set('team', teamId)
        } catch (_) {}
        $app.save(n)
      }
    } catch (_) {}

    return e.json(200, {
      ok: true,
      escola: teamName,
      data: dataBr,
      hora: hora,
      crianca: crianca,
      confirmacao: confirmacao,
      criado: criadoAgora,
    })
  } catch (err) {
    console.log('agendar-visita erro: ' + err.message + ' | ' + erros.join('; '))
    return e.json(500, { ok: false, erros: ['Não foi possível agendar agora. Tente novamente.'] })
  }
})

// ---------------------------------------------------------------------------
// Helper de envio de WhatsApp — precisa existir em cada callback porque hooks
// rodam em VM separada (declaração de topo não é visível dentro das rotas).
// ---------------------------------------------------------------------------
function primeiroNomeDe(nome) {
  return ('' + (nome || '')).trim().split(' ')[0] || ''
}

function enviarWhats(teamId, telefone, texto, quem, dealId) {
  try {
    let token = ''
    let phoneId = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      phoneId = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!phoneId) phoneId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    if (!token || !phoneId) return { ok: false, motivo: 'sem credencial da Meta' }

    let digits = ('' + (telefone || '')).replace(/\D/g, '')
    if (digits.length === 10 || digits.length === 11) digits = '55' + digits

    const res = $http.send({
      url: 'https://graph.facebook.com/v21.0/' + phoneId + '/messages',
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: digits,
        type: 'text',
        text: { preview_url: false, body: texto },
      }),
      timeout: 20,
    })

    if (res.statusCode >= 200 && res.statusCode < 300) {
      gravarHistorico(teamId, digits, texto, quem || 'bot', dealId)
      return { ok: true }
    }

    const j = res.json || {}
    const erro = (j.error && j.error.message) || 'falha na Meta'
    const janela =
      res.statusCode === 422 || (j.error && (j.error.code === 131047 || j.error.code === 470))
    return { ok: false, motivo: janela ? 'janela de 24h fechada' : erro }
  } catch (err) {
    return { ok: false, motivo: err.message }
  }
}

function gravarHistorico(teamId, digits, texto, quem, dealId) {
  try {
    const chave = digits.length > 9 ? digits.slice(-9) : digits
    let conv = null
    const achadas = $app.findRecordsByFilter(
      'whatsapp_conversations',
      'team = {:t}',
      '-created',
      300,
      0,
      {
        t: teamId,
      },
    )
    for (let i = 0; i < achadas.length; i++) {
      const tel = (achadas[i].getString('phone_number') || '').replace(/\D/g, '')
      const c = tel.length > 9 ? tel.slice(-9) : tel
      if (c && c === chave) {
        conv = achadas[i]
        break
      }
    }
    if (!conv) {
      const convCol = $app.findCollectionByNameOrId('whatsapp_conversations')
      conv = new Record(convCol)
      conv.set('team', teamId)
      conv.set('phone_number', '+' + digits)
      conv.set('family_name', 'Contato +' + digits)
      conv.set('status', 'bot')
    }
    let hist = []
    try {
      const raw = conv.get('messages_history')
      if (raw) hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
    } catch (_) {
      hist = []
    }
    if (!Array.isArray(hist)) hist = []
    hist.push({ sender: quem, text: texto, timestamp: new Date().toISOString() })
    if (hist.length > 60) hist = hist.slice(hist.length - 60)
    conv.set('last_message', texto)
    conv.set('last_message_at', new Date().toISOString())
    conv.set('message_count', hist.length)
    conv.set('messages_history', JSON.stringify(hist))
    if (dealId) {
      try {
        conv.set('deal', dealId)
      } catch (_) {}
    }
    $app.save(conv)
  } catch (err) {
    console.log('agendar-visita: histórico falhou: ' + err.message)
  }
}
