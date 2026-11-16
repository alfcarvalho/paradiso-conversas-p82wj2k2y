// DIAGNÓSTICO TEMPORÁRIO — estado de um Phone Number ID na Meta.
//
// Usado para conferir o número que a escola acabou de cadastrar antes de ligar
// no CRM. A rota é pública porque a verificação precisa rodar sem sessão; por
// isso devolve o número MASCARADO e nunca o token.
//
// REMOVER depois do diagnóstico.

routerAdd('GET', '/backend/v1/whatsapp/diag-pn-9x7k2', (e) => {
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

    // 1. Dados do número
    const campos =
      '?fields=id,display_phone_number,verified_name,name_status,quality_rating,' +
      'platform_type,code_verification_status,account_mode,status,is_official_business_account,throughput'
    const num = chamar('/' + pnid + campos)
    out.consulta_numero = { status: num.status }
    if (num.corpo && num.corpo.error) {
      out.consulta_numero.erro = num.corpo.error.message || ''
      out.consulta_numero.codigo = num.corpo.error.code || 0
      out.consulta_numero.subcodigo = num.corpo.error.error_subcode || 0
    } else {
      out.consulta_numero.dados = {
        id: num.corpo.id || '',
        numero: mascarar(num.corpo.display_phone_number),
        numero_completo_mascarado: num.corpo.display_phone_number
          ? ('' + num.corpo.display_phone_number).replace(/\d(?=\d{4})/g, '*')
          : '',
        nome_verificado: num.corpo.verified_name || '',
        name_status: num.corpo.name_status || '',
        qualidade: num.corpo.quality_rating || '',
        plataforma: num.corpo.platform_type || '',
        verificacao_codigo: num.corpo.code_verification_status || '',
        modo: num.corpo.account_mode || '',
        status: num.corpo.status || '',
        oficial: num.corpo.is_official_business_account,
      }
    }

    // 2. A que conta WhatsApp (WABA) este número pertence
    const waba = chamar(
      '/' + pnid + '/whatsapp_business_account?fields=id,name,account_review_status',
    )
    out.conta_do_numero = { status: waba.status }
    if (waba.corpo && waba.corpo.error) {
      out.conta_do_numero.erro = waba.corpo.error.message || ''
    } else {
      out.conta_do_numero.dados = waba.corpo && waba.corpo.data ? waba.corpo.data : waba.corpo
    }

    // O edge acima não existe na API. Para descobrir a conta de verdade,
    // pedimos como CAMPO do número — e fazemos o mesmo com o número que o CRM
    // já usa, porque saber se os dois estão na MESMA conta decide se o token
    // atual serve para o número novo.
    const porCampo = (id) =>
      chamar('/' + id + '?fields=id,display_phone_number,whatsapp_business_account')

    const comparar = {}
    const alvoCampo = porCampo(pnid)
    comparar.numero_novo = {
      status: alvoCampo.status,
      conta:
        alvoCampo.corpo && alvoCampo.corpo.whatsapp_business_account
          ? alvoCampo.corpo.whatsapp_business_account
          : null,
      erro: alvoCampo.corpo && alvoCampo.corpo.error ? alvoCampo.corpo.error.message : '',
    }

    let pnidFixo2 = ''
    try {
      pnidFixo2 = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (pnidFixo2) {
      const fixoCampo = porCampo(pnidFixo2)
      comparar.numero_atual_do_crm = {
        status: fixoCampo.status,
        conta:
          fixoCampo.corpo && fixoCampo.corpo.whatsapp_business_account
            ? fixoCampo.corpo.whatsapp_business_account
            : null,
        erro: fixoCampo.corpo && fixoCampo.corpo.error ? fixoCampo.corpo.error.message : '',
      }
    }

    const contaNova =
      comparar.numero_novo.conta && comparar.numero_novo.conta.id
        ? comparar.numero_novo.conta.id
        : ''
    const contaAtual =
      comparar.numero_atual_do_crm && comparar.numero_atual_do_crm.conta
        ? comparar.numero_atual_do_crm.conta.id
        : ''
    comparar.mesma_conta_do_numero_atual = Boolean(
      contaNova && contaAtual && contaNova === contaAtual,
    )
    out.comparacao_de_conta = comparar

    // Na conta do número novo: o app assinado (é o que faz o webhook receber)
    // e os números que ela tem.
    if (contaNova) {
      const subsWaba = chamar('/' + contaNova + '/subscribed_apps')
      out.apps_assinados_na_conta = {
        status: subsWaba.status,
        erro: subsWaba.corpo && subsWaba.corpo.error ? subsWaba.corpo.error.message : '',
        dados: subsWaba.corpo && subsWaba.corpo.data ? subsWaba.corpo.data : subsWaba.corpo,
      }
      const numsWaba = chamar(
        '/' +
          contaNova +
          '/phone_numbers?fields=id,display_phone_number,verified_name,status,code_verification_status,name_status,quality_rating&limit=100',
      )
      const lista = (numsWaba.corpo && numsWaba.corpo.data) || []
      out.numeros_da_conta = lista.map((n) => ({
        id: n.id,
        numero: mascarar(n.display_phone_number),
        nome: n.verified_name || '',
        status: n.status || '',
        verificacao: n.code_verification_status || '',
        nome_status: n.name_status || '',
        qualidade: n.quality_rating || '',
      }))
    }

    // 3. É o mesmo número que o CRM usa hoje?
    let pnidAtual = ''
    try {
      pnidAtual = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!pnidAtual) pnidAtual = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    out.e_o_numero_configurado_no_crm = Boolean(pnidAtual) && pnidAtual === pnid
    out.pnid_configurado_no_crm = pnidAtual

    // 4. O webhook da escola está assinado nesta conta?
    const subs = chamar('/' + pnid + '/subscribed_apps')
    out.apps_assinados = { status: subs.status }
    if (subs.corpo && subs.corpo.error) {
      out.apps_assinados.erro = subs.corpo.error.message || ''
    } else {
      out.apps_assinados.dados = subs.corpo
    }

    // 5. Teste de envio REAL pelo número novo.
    //
    // `status: DISCONNECTED` pode significar várias coisas diferentes (código
    // expirado, número não registrado, conta sem pagamento). O erro devolvido
    // pela Meta ao tentar enviar diz qual é, sem adivinhação. Só roda quando
    // `teste=1` e há um destino informado — é um envio de verdade, com custo
    // de mensagem, e por isso não roda por padrão.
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
