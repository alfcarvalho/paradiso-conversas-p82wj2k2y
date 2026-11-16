// DIAGNÓSTICO TEMPORÁRIO — descobre a conta WhatsApp (WABA) da escola e o que
// o token alcança. Necessário porque `debug_token` não devolveu target_ids e o
// business_account_id gravado no CRM (1166517846315649) não existe mais.
//
// Não devolve token. Não altera nada. Deve ser REMOVIDA após o diagnóstico.

routerAdd('GET', '/backend/v1/whatsapp/diag-waba-9x7k2', (e) => {
  try {
    let token = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!token) return e.json(200, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })

    const base = 'https://graph.facebook.com/v21.0'
    const chamar = (caminho) => {
      try {
        const r = $http.send({
          url: base + caminho,
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          timeout: 20,
        })
        return { status: r.statusCode, corpo: r.json || r.raw || '' }
      } catch (err) {
        return { status: 0, corpo: { erro: err.message } }
      }
    }

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      if (d.length < 6) return '****'
      return d.slice(0, 2) + '****' + d.slice(-4)
    }

    const out = { ok: true, passos: [] }

    // 1. Portfólios de negócio que o token enxerga
    const negocios = chamar('/me/businesses?fields=id,name,verification_status&limit=50')
    out.passos.push({ passo: 'me/businesses', status: negocios.status })
    const listaNegocios = (negocios.corpo && negocios.corpo.data) || []
    out.negocios = listaNegocios.map((b) => ({
      id: b.id,
      nome: b.name || '',
      verificacao: b.verification_status || '',
    }))

    // 2. Para cada portfólio, as contas WhatsApp próprias e de clientes
    out.wabas = []
    for (let i = 0; i < listaNegocios.length && i < 10; i++) {
      const idNeg = listaNegocios[i].id
      const rotas = [
        '/' +
          idNeg +
          '/owned_whatsapp_business_accounts?fields=id,name,account_review_status,currency,timezone_id&limit=50',
        '/' + idNeg + '/client_whatsapp_business_accounts?fields=id,name&limit=50',
      ]
      for (let r = 0; r < rotas.length; r++) {
        const res = chamar(rotas[r])
        const dados = (res.corpo && res.corpo.data) || []
        for (let k = 0; k < dados.length; k++) {
          out.wabas.push({
            negocio_id: idNeg,
            waba_id: dados[k].id,
            nome: dados[k].name || '',
            revisao: dados[k].account_review_status || '',
            moeda: dados[k].currency || '',
            via: r === 0 ? 'propria' : 'cliente',
          })
        }
      }
    }

    // 3. Números de cada WABA encontrada
    out.numeros_por_waba = []
    const vistos = {}
    for (let i = 0; i < out.wabas.length && i < 10; i++) {
      const w = out.wabas[i]
      if (vistos[w.waba_id]) continue
      vistos[w.waba_id] = true
      const nums = chamar(
        '/' +
          w.waba_id +
          '/phone_numbers?fields=id,display_phone_number,verified_name,name_status,quality_rating,platform_type,code_verification_status,account_mode&limit=100',
      )
      const dados = (nums.corpo && nums.corpo.data) || []
      out.numeros_por_waba.push({
        waba_id: w.waba_id,
        nome_waba: w.nome,
        status: nums.status,
        erro: nums.corpo && nums.corpo.error ? nums.corpo.error.message || '' : '',
        numeros: dados.map((n) => ({
          id: n.id,
          numero: mascarar(n.display_phone_number),
          nome_verificado: n.verified_name || '',
          name_status: n.name_status || '',
          qualidade: n.quality_rating || '',
          plataforma: n.platform_type || '',
          verificacao_codigo: n.code_verification_status || '',
          modo: n.account_mode || '',
        })),
      })
    }

    // 4. O dono do phone_number_id em uso (descobre a WABA pelo número)
    let pnid = ''
    try {
      pnid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (pnid) {
      const dono = chamar('/' + pnid + '?fields=id,display_phone_number,verified_name')
      out.numero_em_uso = { status: dono.status, dados: dono.corpo }
    }

    out.verificado_em = new Date().toISOString()
    return e.json(200, out)
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
