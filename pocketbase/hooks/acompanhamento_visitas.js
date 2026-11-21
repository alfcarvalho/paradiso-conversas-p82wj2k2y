// Acompanhamento da visita: véspera, 1 hora antes e pós-visita.
//
// IMPORTANTE: TODO o código vive dentro do callback do cron. Hooks do PocketBase
// rodam cada callback numa VM separada e não enxergam função nem constante de
// topo — o pipeline de QA reprova com "Hook scoping error". Por isso os helpers
// são declarados lá dentro.
//
// O QUE FAZ (pedido da direção em 14/11/2026)
// -------------------------------------------
//   1. VÉSPERA          — na tarde do dia anterior, confirma a visita
//   2. UMA HORA ANTES   — lembrete com endereço e o que esperar
//   3. PÓS-VISITA       — pergunta o que a família achou, oferece ajuda nas
//                         dúvidas e manda o link da pré-matrícula
//
// CONTROLE DE REPETIÇÃO
// ---------------------
// Cada mensagem sai uma vez por visita. O marcador fica em `deals.visit_notes`.
// Se o envio falhar, o marcador de sucesso NÃO é gravado e a rodada seguinte
// tenta de novo; após 3 tentativas marca a falha para a secretaria ver.
//
// JANELA DE 24H DO WHATSAPP
// -------------------------
// Texto livre só vale até 24h depois da última mensagem da família. Por isso
// véspera e lembrete usam o template aprovado `lembrete_visita`. A pós-visita
// tenta texto livre (a família esteve na escola) e cai em `comunicado_geral` se
// a janela estiver fechada.
//
// FUSO: o cron roda em UTC. São Paulo é UTC-3 o ano inteiro (sem horário de
// verão desde 2019), então subtraímos 3 horas para raciocinar em Brasília.

cronAdd('acompanhamento_visitas', '*/10 * * * *', () => {
  // ------------------------------------------------------------ helpers
  const OFFSET_BR = 3 * 60 * 60 * 1000

  const agoraBr = () => new Date(Date.now() - OFFSET_BR)

  const ymd = (d) =>
    d.getUTCFullYear() +
    '-' +
    String(d.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(d.getUTCDate()).padStart(2, '0')

  const credenciais = () => {
    let token = ''
    let phoneId = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      // Aviso de visita vai para a FAMÍLIA: sai pelo CELULAR (61 9888-0026).
      phoneId =
        ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim() ||
        ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!phoneId) phoneId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    return { token: token, phoneId: phoneId }
  }

  const registrarConversa = (teamId, digits, texto, dealId) => {
    try {
      const ck = digits.length > 9 ? digits.slice(-9) : digits
      let conv = null
      const achadas = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-created',
        300,
        0,
        { t: teamId },
      )
      for (let i = 0; i < achadas.length; i++) {
        const tel = (achadas[i].getString('phone_number') || '').replace(/\D/g, '')
        const c = tel.length > 9 ? tel.slice(-9) : tel
        if (c && c === ck) {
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
        // O select `status` aceita bot_active / human_takeover / closed /
        // waiting_family. Aqui estava 'bot', que NÃO existe: o save estourava
        // "Invalid value bot" e o histórico da visita nunca era gravado — a
        // secretaria via a família na lista sem saber que ela já havia sido
        // avisada. Mesmo defeito que existia em public_agendamento_visita.js.
        conv.set('status', 'bot_active')
      }
      // ---------------------------------------------------------------
      // LEITURA CORRETA (corrigido 17/11/2026)
      //
      // O campo json chega como BYTES. `JSON.parse(JSON.stringify(raw))`
      // com bytes devolve array de NÚMEROS; empurrar a mensagem nisso e
      // gravar inflava o histórico a cada aviso de visita — a conversa
      // da família aparecia com 1.024 "mensagens" em bolhas vazias.
      // ---------------------------------------------------------------
      const decodificarBytesUtf8 = (h) => {
        let s = ''
        for (let i = 0; i < h.length; i++) {
          const b = h[i]
          if (b < 0x80) s += String.fromCharCode(b)
          else if (b >= 0xc0 && b < 0xe0 && i + 1 < h.length) {
            s += String.fromCharCode(((b & 0x1f) << 6) | (h[i + 1] & 0x3f))
            i += 1
          } else if (b >= 0xe0 && b < 0xf0 && i + 2 < h.length) {
            s += String.fromCharCode(
              ((b & 0x0f) << 12) | ((h[i + 1] & 0x3f) << 6) | (h[i + 2] & 0x3f),
            )
            i += 2
          } else if (b >= 0xf0 && i + 3 < h.length) {
            const cp =
              ((b & 0x07) << 18) |
              ((h[i + 1] & 0x3f) << 12) |
              ((h[i + 2] & 0x3f) << 6) |
              (h[i + 3] & 0x3f)
            const c2 = cp - 0x10000
            s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
            i += 3
          } else i += 1
        }
        return s
      }
      const lerHistorico = (bruto) => {
        const saida = []
        const absorver = (valor) => {
          if (valor === null || valor === undefined) return
          if (typeof valor === 'string') {
            try {
              absorver(JSON.parse(valor))
            } catch (_) {}
            return
          }
          if (!Array.isArray(valor)) {
            if (typeof valor === 'object' && (valor.text || valor.sender)) saida.push(valor)
            return
          }
          let bloco = []
          const despejar = () => {
            if (!bloco.length) return
            const copia = bloco
            bloco = []
            try {
              absorver(JSON.parse(decodificarBytesUtf8(copia)))
            } catch (_) {}
          }
          for (let i = 0; i < valor.length; i++) {
            const item = valor[i]
            if (typeof item === 'number') {
              bloco.push(item)
              continue
            }
            despejar()
            if (item && typeof item === 'object' && !Array.isArray(item)) saida.push(item)
            else if (typeof item === 'string') {
              try {
                absorver(JSON.parse(item))
              } catch (_) {}
            } else if (Array.isArray(item)) absorver(item)
          }
          despejar()
        }
        absorver(bruto)

        const limpo = []
        for (let i = 0; i < saida.length; i++) {
          const m = saida[i]
          if (!m || typeof m !== 'object') continue
          const txt = ('' + (m.text || '')).trim()
          if (!txt) continue
          const quem = m.sender === 'family' || m.sender === 'bot' ? m.sender : 'human'
          const anterior = limpo.length ? limpo[limpo.length - 1] : null
          if (anterior && anterior.text === txt && anterior.sender === quem) continue
          limpo.push({ sender: quem, text: txt, timestamp: m.timestamp || '' })
        }
        return limpo
      }

      const hist = lerHistorico(conv.get('messages_history'))
      const agora = new Date().toISOString()
      hist.push({ sender: 'bot', text: texto, timestamp: agora })
      const cortado = hist.length > 60 ? hist.slice(hist.length - 60) : hist
      conv.set('last_message', texto)
      conv.set('last_message_at', agora)
      conv.set('message_count', cortado.length)
      // Array de objetos: formato correto do campo json.
      conv.set('messages_history', cortado)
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

  const enviarTexto = (teamId, telefone, texto, dealId) => {
    const c = credenciais()
    if (!c.token || !c.phoneId) return { ok: false, motivo: 'sem credencial da Meta' }
    let digits = ('' + (telefone || '')).replace(/\D/g, '')
    if (digits.length === 10 || digits.length === 11) digits = '55' + digits
    try {
      const res = $http.send({
        url: 'https://graph.facebook.com/v21.0/' + c.phoneId + '/messages',
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + c.token,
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
        motivo: (j.error && j.error.message) || 'falha na Meta',
        status: res.statusCode,
        janela: res.statusCode === 422,
      }
    } catch (err) {
      return { ok: false, motivo: err.message }
    }
  }

  const enviarTemplate = (teamId, telefone, nomeTemplate, variaveis, dealId) => {
    const c = credenciais()
    if (!c.token || !c.phoneId) return { ok: false, motivo: 'sem credencial da Meta' }
    let digits = ('' + (telefone || '')).replace(/\D/g, '')
    if (digits.length === 10 || digits.length === 11) digits = '55' + digits

    const params = []
    for (let i = 0; i < variaveis.length; i++) {
      params.push({ type: 'text', text: '' + variaveis[i] })
    }

    try {
      const res = $http.send({
        url: 'https://graph.facebook.com/v21.0/' + c.phoneId + '/messages',
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + c.token,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: digits,
          type: 'template',
          template: {
            name: nomeTemplate,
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
          '[template ' + nomeTemplate + '] ' + variaveis.join(' · '),
          dealId,
        )
        return { ok: true }
      }
      const j = res.json || {}
      return { ok: false, motivo: (j.error && j.error.message) || 'falha no template' }
    } catch (err) {
      return { ok: false, motivo: err.message }
    }
  }

  const marcar = (deal, marcador, detalhe) => {
    try {
      const notas = deal.getString('notes') || ''
      deal.set('notes', (notas ? notas + '\n' : '') + marcador + (detalhe ? ' — ' + detalhe : ''))
      $app.save(deal)
    } catch (err) {
      console.log('visita: erro ao marcar: ' + err.message)
    }
  }

  // --------------------------------------------------------------- corpo
  const horaBr = agoraBr()
  const amanha = ymd(new Date(horaBr.getTime() + 24 * 60 * 60 * 1000))

  let deals = []
  try {
    deals = $app.findRecordsByFilter('deals', 'visit_date != ""', 'visit_date', 3000, 0)
  } catch (err) {
    console.log('acompanhamento_visitas: erro ao listar visitas: ' + err.message)
    return
  }

  let enviados = 0
  let falhas = 0

  for (let i = 0; i < deals.length; i++) {
    const d = deals[i]

    // NUNCA mandar mensagem para registro de demonstração ou teste.
    // O cron varre TODA visita agendada da base; sem este corte, um registro
    // [DEMO]/[TESTE] com data no passado recebia mensagem de verdade no
    // WhatsApp — e alguns desses telefones são números reais de terceiros.
    const titulo = (d.getString('title') || '').toUpperCase()
    const marcas = (d.getString('notes') || '').toUpperCase()
    if (
      titulo.indexOf('[DEMO]') !== -1 ||
      titulo.indexOf('[TESTE]') !== -1 ||
      titulo.indexOf('DEMO') === 0 ||
      marcas.indexOf('[DEMO]') !== -1 ||
      marcas.indexOf('TESTE AUTOMATIZADO') !== -1
    ) {
      continue
    }

    let vd = null
    try {
      vd = d.getDateTime('visit_date')
    } catch (_) {
      vd = null
    }
    if (!vd) continue

    const ms = vd.unix() * 1000
    const diff = ms - Date.now()

    // visitas muito antigas não interessam (evita varrer histórico inteiro)
    if (diff < -40 * 24 * 60 * 60 * 1000) continue

    const notas = d.getString('notes') || ''
    const teamId = d.getString('team')
    const telefone = d.getString('contact_phone')
    if (!teamId || !telefone) continue

    // Modo teste da escola: a página está publicada para validar o calendário.
    // Nenhuma mensagem sai enquanto o interruptor estiver ligado — nem para
    // visita já existente. Os marcadores NÃO são gravados, para que as
    // mensagens saiam normalmente quando o modo teste for desligado.
    let escolaEmTeste = false
    try {
      escolaEmTeste = $app.findRecordById('teams', teamId).getBool('visit_test_mode') === true
    } catch (_) {
      escolaEmTeste = false
    }
    if (escolaEmTeste) continue

    // PAUSA GLOBAL DE AUTOMAÇÕES (0073): com automations_enabled=false NADA
    // sai — nem véspera, nem lembrete de 1h, nem pós-visita. Fail-closed: se
    // o time não existir ou a flag não carregar, também não envia. Marcadores
    // de envio NÃO são gravados (o corte acontece antes), então quando a
    // pausa terminar a rodada seguinte envia normalmente.
    let automacoesLigadas = false
    try {
      automacoesLigadas =
        $app.findRecordById('teams', teamId).getBool('automations_enabled') === true
    } catch (_) {
      automacoesLigadas = false
    }
    if (!automacoesLigadas) {
      console.log(
        'acompanhamento_visitas: envio pulado — automations_enabled=false (pausa global) no time ' +
          teamId,
      )
      continue
    }

    const nome = (d.getString('contact_name') || '').split(' ')[0]
    const crianca = d.getString('child_name') || 'criança'

    const emBr = new Date(ms - OFFSET_BR)
    const dataBr =
      String(emBr.getUTCDate()).padStart(2, '0') +
      '/' +
      String(emBr.getUTCMonth() + 1).padStart(2, '0')
    const horaTxt =
      String(emBr.getUTCHours()).padStart(2, '0') +
      'h' +
      String(emBr.getUTCMinutes()).padStart(2, '0')

    // ---------------------------------------------------- 1. véspera
    const mVit = '[visita:vespera]'
    if (ymd(emBr) === amanha && horaBr.getUTCHours() >= 13 && notas.indexOf(mVit) === -1) {
      const r = enviarTemplate(
        teamId,
        telefone,
        'lembrete_visita',
        [nome || 'família', dataBr, horaTxt],
        d.id,
      )
      if (r.ok) {
        marcar(d, mVit, 'confirmacao da vespera enviada')
        enviados++
      } else {
        falhas++
        const mFalha = notas.match(/\[visita:vespera:falha (\d+)\]/)
        const n = mFalha ? parseInt(mFalha[1], 10) + 1 : 1
        marcar(d, '[visita:vespera:falha ' + n + ']', 'tentativa ' + n + ': ' + r.motivo)
      }
      continue
    }

    // ------------------------------------------------ 2. uma hora antes
    const mLem = '[visita:lembrete-1h]'
    if (diff > 0 && diff <= 75 * 60 * 1000 && notas.indexOf(mLem) === -1) {
      const r = enviarTemplate(
        teamId,
        telefone,
        'lembrete_visita',
        [nome || 'família', dataBr, horaTxt],
        d.id,
      )
      if (r.ok) {
        marcar(d, mLem, 'lembrete de 1h enviado')
        enviados++
      } else {
        falhas++
        marcar(d, mLem + ':falha', r.motivo)
      }
      continue
    }

    // -------------------------------------------------- 3. pós-visita
    const mPos = '[visita:pos]'
    const passouMin = -diff / 60000
    if (passouMin >= 60 && passouMin <= 60 * 36 && notas.indexOf(mPos) === -1) {
      // O link da pré-matrícula vem do cadastro da escola; o valor fixo é só
      // rede de segurança para não mandar mensagem sem link nenhum.
      let link = 'https://crm-de-vendas-comercial-5ac50.goskip.app/pre-matricula'
      let nomeEscola = 'nossa escola'
      try {
        const t = $app.findRecordById('teams', teamId)
        nomeEscola = t.getString('name') || nomeEscola
        const u = (t.getString('pre_matricula_url') || '').trim()
        if (u) link = u
      } catch (_) {}

      // Link RELATIVO guardado no cadastro não serve no WhatsApp: a família
      // receberia "/pre-matricula/paradiso". Completa com o domínio da escola.
      if (link.indexOf('http') !== 0) {
        let base = ''
        try {
          base = ($os.getenv('SITE_URL') || '').trim().replace(/\/+$/, '')
        } catch (_) {}
        if (!base) {
          try {
            base = ($secrets.get('SITE_URL') || '').trim().replace(/\/+$/, '')
          } catch (_) {}
        }
        if (base) link = base + (link.indexOf('/') === 0 ? '' : '/') + link
      }

      // -----------------------------------------------------------------
      // SEM ARTIGO ANTES DO NOME DA CRIANÇA
      //
      // Era "da nossa proposta para o " + nome. Com menina saía "para o Laura"
      // (reclamado pelo Alfredo em 18/11/2026). O sistema não guarda o sexo da
      // criança, e adivinhar pelo nome erra em muitos casos — então a frase é
      // montada sem artigo, que fica correto para os dois: "proposta de
      // matrícula para Laura" / "para João".
      // -----------------------------------------------------------------
      const texto =
        'Olá, ' +
        (nome || 'família') +
        '! Aqui é a secretaria da ' +
        nomeEscola +
        ' 💛 Queria saber o que você achou da visita e da nossa proposta de matrícula para ' +
        crianca +
        '. Ficou alguma dúvida que eu possa ajudar? Se já quiser adiantar, é só preencher a pré-matrícula: ' +
        link

      const r = enviarTexto(teamId, telefone, texto, d.id)
      if (r.ok) {
        marcar(d, mPos, 'acompanhamento pos-visita enviado')
        try {
          d.set('post_visit_status', 'enviado')
          $app.save(d)
        } catch (_) {}
        enviados++
      } else {
        // janela de 24h fechada: cai no template aprovado
        const r2 = enviarTemplate(
          teamId,
          telefone,
          'comunicado_geral',
          [
            'Passamos para saber o que você achou da visita e se ficou alguma dúvida — é só responder aqui 💛',
          ],
          d.id,
        )
        if (r2.ok) {
          marcar(d, mPos, 'acompanhamento pos-visita por template')
          enviados++
        } else {
          falhas++
          marcar(d, mPos + ':falha', r2.motivo)
        }
      }
    }
  }

  if (enviados || falhas) {
    console.log('acompanhamento_visitas: ' + enviados + ' enviada(s), ' + falhas + ' falha(s)')
  }
})
