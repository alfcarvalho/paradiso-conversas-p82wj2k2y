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

    return e.json(200, out)
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
