// DIAGNÓSTICO TEMPORÁRIO — estado de um Phone Number ID na Meta.
//
// Confere o número que a escola acabou de cadastrar antes de ligar no CRM:
// dados do número, conta (WABA), app assinado, e teste de envio opcional.
//
// Não devolve telefone completo, nome de família nem o token.
// REMOVER depois do diagnóstico.

routerAdd('GET', '/backend/v1/whatsapp/diag-pn-k3m9z', (e) => {
  try {
    let token = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!token) return e.json(200, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })

    const q = e.requestInfo().query || {}
    const pnid = ('' + (q.pnid || '')).replace(/\D/g, '')
    if (!pnid) return e.json(200, { ok: false, erro: 'pnid é obrigatório' })

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      if (d.length < 6) return '****'
      return d.slice(0, 2) + '****' + d.slice(-4)
    }

    const chamar = (caminho) => {
      try {
        const r = $http.send({
          url: 'https://graph.facebook.com/v21.0' + caminho,
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          timeout: 20,
        })
        return { status: r.statusCode, corpo: r.json || r.raw || '' }
      } catch (err) {
        return { status: 0, corpo: { erro: err.message } }
      }
    }

    const out = { ok: true, pnid: pnid, verificado_em: new Date().toISOString() }

    // 0. Leitura avulsa de um objeto da Graph (para conferir a que conta o
    //    token tem acesso). Só caminho relativo, sem host.
    if (q.ler) {
      const caminhoLivre = ('' + q.ler).replace(/^\/+/, '')
      const livre = chamar('/' + caminhoLivre)
      out.leitura = {
        caminho: caminhoLivre,
        status: livre.status,
        erro: livre.corpo && livre.corpo.error ? livre.corpo.error.message || '' : '',
        codigo: livre.corpo && livre.corpo.error ? livre.corpo.error.code || 0 : 0,
        dados: livre.corpo && livre.corpo.error ? null : livre.corpo,
      }
    }

    // 1. Dados do número
    const campos =
      '?fields=id,display_phone_number,verified_name,name_status,quality_rating,' +
      'platform_type,code_verification_status,account_mode,status,is_official_business_account,' +
      'health_status'
    const num = chamar('/' + pnid + campos)
    out.consulta_numero = { status: num.status }
    if (num.corpo && num.corpo.error) {
      out.consulta_numero.erro = num.corpo.error.message || ''
      out.consulta_numero.codigo = num.corpo.error.code || 0
      out.consulta_numero.subcodigo = num.corpo.error.error_subcode || 0
    } else {
      const c = num.corpo || {}
      out.consulta_numero.dados = {
        id: c.id || '',
        numero: mascarar(c.display_phone_number),
        numero_completo_mascarado: c.display_phone_number
          ? ('' + c.display_phone_number).replace(/\d(?=\d{4})/g, '*')
          : '',
        nome_verificado: c.verified_name || '',
        name_status: c.name_status || '',
        qualidade: c.quality_rating || '',
        plataforma: c.platform_type || '',
        verificacao_codigo: c.code_verification_status || '',
        modo: c.account_mode || '',
        status: c.status || '',
        oficial: c.is_official_business_account,
      }
      // `health_status` traz a entidade WABA onde o número vive HOJE. É a
      // única forma de descobrir a conta quando o token não lista contas, e é
      // o que explica o "Paid Message Account" no erro de envio.
      const hs = (c.health_status && c.health_status.entities) || []
      out.health_status = hs.map((x) => ({
        entidade: x.entity_type || '',
        id: x.id || '',
        pode_enviar: x.can_send_message || '',
        motivos: x.errors || [],
      }))
    }

    // 2. A conta (WABA) do número, se o token alcançar
    const waba = chamar(
      '/' + pnid + '/whatsapp_business_account?fields=id,name,account_review_status',
    )
    out.conta_do_numero = { status: waba.status }
    if (waba.corpo && waba.corpo.error) {
      out.conta_do_numero.erro = waba.corpo.error.message || ''
    } else {
      out.conta_do_numero.dados = waba.corpo && waba.corpo.data ? waba.corpo.data : waba.corpo
    }

    // 3. Contas que o token alcança (para saber se o número novo está numa
    //    dessas, e qual usar em WHATSAPP_BUSINESS_ACCOUNT_ID)
    const negocios = chamar('/me/businesses?fields=id,name,owned_whatsapp_business_accounts')
    out.contas_do_token = { status: negocios.status }
    if (negocios.corpo && negocios.corpo.error) {
      out.contas_do_token.erro = negocios.corpo.error.message || ''
    } else {
      const b = (negocios.corpo && negocios.corpo.data) || []
      out.contas_do_token.dados = b.map((x) => ({
        business_id: x.id,
        business_nome: x.name || '',
        wabas: (
          (x.owned_whatsapp_business_accounts && x.owned_whatsapp_business_accounts.data) ||
          []
        ).map((w) => ({
          id: w.id,
          nome: w.name || '',
        })),
      }))
    }

    // 4. Apps assinados no número (é o que faz o webhook receber)
    const subs = chamar('/' + pnid + '/subscribed_apps')
    out.apps_assinados = { status: subs.status }
    if (subs.corpo && subs.corpo.error) {
      out.apps_assinados.erro = subs.corpo.error.message || ''
    } else {
      out.apps_assinados.dados = subs.corpo
    }

    // 4b. Contas atribuídas ao token por outras rotas
    const atribuidas = chamar('/me/assigned_whatsapp_business_accounts')
    out.contas_atribuidas = {
      status: atribuidas.status,
      erro: atribuidas.corpo && atribuidas.corpo.error ? atribuidas.corpo.error.message : '',
      dados: atribuidas.corpo && atribuidas.corpo.data ? atribuidas.corpo.data : null,
    }

    // 4c. O que o próprio token declara: escopos, ativos e app
    const dep = chamar('/debug_token?input_token=' + encodeURIComponent(token))
    out.sobre_o_token = { status: dep.status }
    if (dep.corpo && dep.corpo.error) {
      out.sobre_o_token.erro = dep.corpo.error.message || ''
    } else {
      const d = (dep.corpo && dep.corpo.data) || {}
      out.sobre_o_token.dados = {
        app_id: d.app_id || '',
        tipo: d.type || '',
        valido: d.is_valid,
        emissao: d.issued_at || 0,
        expira: d.expires_at || 0,
        escopos: d.scopes || [],
        escopos_detalhados: (d.granular_scopes || []).map((g) => ({
          escopo: g.scope,
          alvos: g.target_ids || [],
        })),
        id_usuario: d.user_id || '',
      }
    }

    // 5. É o número que o CRM usa hoje?
    let pnidAtual = ''
    try {
      pnidAtual = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!pnidAtual) pnidAtual = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    out.e_o_numero_configurado_no_crm = Boolean(pnidAtual) && pnidAtual === pnid
    out.pnid_configurado_no_crm = pnidAtual

    // 6. Teste de envio REAL. Só roda com teste=1 e para=... — é mensagem de
    //    verdade, com custo, então não roda por padrão.
    if (q.teste === '1' && q.para) {
      let para = ('' + q.para).replace(/\D/g, '')
      if (para.length === 10 || para.length === 11) para = '55' + para
      try {
        const env = $http.send({
          url: 'https://graph.facebook.com/v21.0/' + pnid + '/messages',
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: para,
            type: 'text',
            text: { preview_url: false, body: 'Teste de conexao do numero da escola.' },
          }),
          timeout: 25,
        })
        const corpo = env.json || {}
        out.teste_de_envio = {
          status: env.statusCode,
          sucesso: env.statusCode >= 200 && env.statusCode < 300,
          erro: corpo.error ? corpo.error.message || '' : '',
          codigo: corpo.error ? corpo.error.code || 0 : 0,
          subcodigo: corpo.error ? corpo.error.error_subcode || 0 : 0,
          detalhe: corpo.error ? corpo.error.error_data || {} : {},
          id_mensagem: corpo.messages && corpo.messages[0] ? corpo.messages[0].id : '',
        }
      } catch (errEnvio) {
        out.teste_de_envio = { status: 0, sucesso: false, erro: errEnvio.message }
      }
    }

    return e.json(200, out)
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
