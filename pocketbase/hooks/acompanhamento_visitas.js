// Acompanhamento da visita: véspera, 1 hora antes e pós-visita.
//
// O QUE ESTE ARQUIVO FAZ
// ----------------------
// Roda de 10 em 10 minutos e olha a agenda de visitas:
//
//   1. CONFIRMAÇÃO DA VÉSPERA — na tarde do dia anterior ("é amanhã, confirma?")
//   2. LEMBRETE DE 1 HORA      — com endereço e o que esperar
//   3. PÓS-VISITA              — pergunta o que a família achou, oferece ajuda nas
//                                dúvidas e manda o link da pré-matrícula
//
// CONTROLE DE REPETIÇÃO
// ---------------------
// Cada mensagem só sai uma vez por visita. O registro fica em
// `deals.visit_notes` (linhas com marcador) — sem criação de campo novo agora.
// Se o envio falhar, o marcador NÃO é gravado e a próxima rodada tenta de novo;
// depois de 3 tentativas sem sucesso, marca como falha e a secretaria vê.
//
// JANELA DE 24H DO WHATSAPP
// -------------------------
// Texto livre só vale até 24h depois da última mensagem da família. Para as
// mensagens de véspera e lembrete usamos o template aprovado `lembrete_visita`.
// A pós-visita tenta texto livre (a família acabou de estar na escola) e, se a
// janela estiver fechada, cai no template `comunicado_geral`.
//
// FUSO: o cron do PocketBase roda em UTC. São Paulo é UTC-3 o ano inteiro
// (sem horário de verão desde 2019), então subtraímos 3 horas para raciocinar
// em horário de Brasília.

const TPL_VISITA = 'lembrete_visita'
const TPL_COMUNICADO = 'comunicado_geral'

// ---------------------------------------------------------------- helpers
function agoraBr() {
  return new Date(Date.now() - 3 * 60 * 60 * 1000)
}

function ymd(d) {
  return (
    d.getUTCFullYear() +
    '-' +
    String(d.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getUTCDate()).padStart(2, '0')
  )
}

function textoEnvio(teamId, telefone, texto, dealId, nome) {
  try {
    let token = ''
    let phoneId = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      phoneId = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!phoneId) phoneId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    if (!token || !phoneId) return { ok: false, motivo: 'sem credencial' }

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
      registrarConversa(teamId, digits, texto, dealId)
      return { ok: true }
    }
    const j = res.json || {}
    return {
      ok: false,
      motivo: (j.error && j.error.message) || 'falha Meta',
      status: res.statusCode,
    }
  } catch (err) {
    return { ok: false, motivo: err.message }
  }
}

function templateEnvio(teamId, telefone, templateName, variaveis, dealId) {
  try {
    let token = ''
    let phoneId = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      phoneId = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!phoneId) phoneId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    if (!token || !phoneId) return { ok: false, motivo: 'sem credencial' }

    let digits = ('' + (telefone || '')).replace(/\D/g, '')
    if (digits.length === 10 || digits.length === 11) digits = '55' + digits

    const params = []
    for (let i = 0; i < variaveis.length; i++) {
      params.push({ type: 'text', text: '' + variaveis[i] })
    }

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
        type: 'template',
        template: {
          name: templateName,
          language: { code: 'pt_BR' },
          components: params.length ? [{ type: 'body', parameters: params }] : [],
        },
      }),
      timeout: 20,
    })
    if (res.statusCode >= 200 && res.statusCode < 300) {
      registrarConversa(
        teamId,
        digits,
        '[template ' + templateName + '] ' + variaveis.join(' · '),
        dealId,
      )
      return { ok: true }
    }
    const j = res.json || {}
    return {
      ok: false,
      motivo: (j.error && j.error.message) || 'falha template',
      status: res.statusCode,
    }
  } catch (err) {
    return { ok: false, motivo: err.message }
  }
}

function registrarConversa(teamId, digits, texto, dealId) {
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
    hist.push({ sender: 'bot', text: texto, timestamp: new Date().toISOString() })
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
    console.log('visita: histórico falhou: ' + err.message)
  }
}

function jaEnviado(notas, marcador) {
  return ('' + (notas || '')).indexOf(marcador) !== -1
}

function marcar(deal, marcador, detalhe) {
  const notas = deal.getString('notes') || ''
  deal.set('notes', (notas ? notas + '\n' : '') + marcador + (detalhe ? ' — ' + detalhe : ''))
  $app.save(deal)
}

// ------------------------------------------------------------------ cron
cronAdd('acompanhamento_visitas', '*/10 * * * *', () => {
  const horaBr = agoraBr()
  const hoje = ymd(horaBr)
  const amanha = ymd(new Date(horaBr.getTime() + 24 * 60 * 60 * 1000))

  let deals = []
  try {
    deals = $app.findRecordsByFilter('deals', 'visit_date != ""', 'visit_date', 2000, 0)
  } catch (err) {
    console.log('acompanhamento_visitas: erro ao listar: ' + err.message)
    return
  }

  let enviados = 0
  let falhas = 0

  for (let i = 0; i < deals.length; i++) {
    const d = deals[i]
    let vd = null
    try {
      vd = d.getDateTime('visit_date')
    } catch (_) {
      vd = null
    }
    if (!vd) continue

    const ms = vd.unix() * 1000
    const diff = ms - Date.now()
    const notas = d.getString('notes') || ''
    const teamId = d.getString('team')
    const telefone = d.getString('contact_phone')
    const nome = (d.getString('contact_name') || '').split(' ')[0]
    const crianca = d.getString('child_name') || 'criança'
    if (!teamId || !telefone) continue

    const dataVisita = new Date(ms - 3 * 60 * 60 * 1000)
    const dataBr =
      String(dataVisita.getUTCDate()).padStart(2, '0') +
      '/' +
      String(dataVisita.getUTCMonth() + 1).padStart(2, '0')
    const horaBrTxt =
      String(dataVisita.getUTCHours()).padStart(2, '0') +
      'h' +
      String(dataVisita.getUTCMinutes()).padStart(2, '0')

    // ---------------------------------------------------- 1. véspera
    const marcadorVespera = '[visita:vespera]'
    if (
      ymd(dataVisita) === amanha &&
      horaBr.getUTCHours() >= 13 &&
      !jaEnviado(notas, marcadorVespera)
    ) {
      const r = templateEnvio(
        teamId,
        telefone,
        TPL_VISITA,
        [nome || 'família', dataBr, horaBrTxt],
        d.id,
      )
      if (r.ok) {
        marcar(d, marcadorVespera, 'confirmacao enviada')
        enviados++
      } else {
        falhas++
        const tentativa = (notas.match(/\[visita:vespera:falha (\d+)\]/) || [])[1]
        const n = tentativa ? parseInt(tentativa, 10) + 1 : 1
        if (n >= 3) marcar(d, '[visita:vespera:falha ' + n + ']', r.motivo)
        else marcar(d, '[visita:vespera:falha ' + n + ']', 'tentativa ' + n + ': ' + r.motivo)
      }
      continue
    }

    // ------------------------------------------------ 2. uma hora antes
    const marcadorLembrete = '[visita:lembrete-1h]'
    if (diff > 0 && diff <= 75 * 60 * 1000 && !jaEnviado(notas, marcadorLembrete)) {
      const r = templateEnvio(
        teamId,
        telefone,
        TPL_VISITA,
        [nome || 'família', dataBr, horaBrTxt],
        d.id,
      )
      if (r.ok) {
        marcar(d, marcadorLembrete, 'lembrete enviado')
        enviados++
      } else {
        falhas++
      }
      continue
    }

    // ------------------------------------------------- 3. pós-visita
    const marcadorPos = '[visita:pos]'
    const passouMin = -diff / 60000
    if (passouMin >= 60 && passouMin <= 60 * 36 && !jaEnviado(notas, marcadorPos)) {
      const link = 'https://escolaparadiso.com.br/pre-matricula'
      const texto =
        'Olá, ' +
        (nome || 'família') +
        '! Aqui é a secretaria da Escola Paradiso 💛 Queria saber o que você achou da visita e da nossa proposta para o ' +
        crianca +
        '. Ficou alguma dúvida que eu possa ajudar? ' +
        'Se já quiser adiantar, é só preencher a pré-matrícula: ' +
        link
      const r = textoEnvio(teamId, telefone, texto, d.id, nome)
      if (r.ok) {
        marcar(d, marcadorPos, 'acompanhamento enviado')
        enviados++
        try {
          d.set('post_visit_status', 'enviado')
          $app.save(d)
        } catch (_) {}
      } else {
        // janela fechada: cai no template de comunicado
        const r2 = templateEnvio(
          teamId,
          telefone,
          TPL_COMUNICADO,
          [
            'Passamos para saber o que você achou da visita e se ficou alguma dúvida — é só responder aqui 💛',
          ],
          d.id,
        )
        if (r2.ok) {
          marcar(d, marcadorPos, 'acompanhamento por template')
          enviados++
        } else {
          falhas++
        }
      }
    }
  }

  if (enviados || falhas) {
    console.log('acompanhamento_visitas: ' + enviados + ' enviada(s), ' + falhas + ' falha(s)')
  }
})
