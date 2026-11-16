// DIAGNÓSTICO TEMPORÁRIO — inventário de números da conta WhatsApp (WABA).
//
// Para que serve: responder "o número X já existe na nossa conta da Meta?" e
// em que estado ele está. Não existe endpoint público da Meta que diga se um
// número qualquer "está disponível"; o que dá para saber com segurança é:
//   - quais números a nossa conta (WABA) já tem;
//   - o estado de cada um (conectado, verificado, qualidade);
//   - se o token alcança a conta.
//
// PRIVACIDADE: a rota é pública (precisa rodar sem sessão) e por isso NUNCA
// devolve número completo — só DDD + últimos 4 dígitos. Também não devolve
// token em nenhuma hipótese. Deve ser REMOVIDA depois do diagnóstico.

routerAdd('GET', '/backend/v1/whatsapp/diag-numero-9x7k2', (e) => {
  try {
    let token = ''
    try {
      token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
    } catch (_) {}
    if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
    if (!token) return e.json(200, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })

    let phoneNumberId = ''
    try {
      phoneNumberId = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
    } catch (_) {}
    if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

    const q = e.requestInfo().query || {}
    const alvo = ('' + (q.tel || '')).replace(/\D/g, '')

    const mascarar = (p) => {
      const d = ('' + (p || '')).replace(/\D/g, '')
      if (d.length < 6) return '****'
      return d.slice(0, 2) + '****' + d.slice(-4)
    }

    const chamar = (url) => {
      try {
        const r = $http.send({
          url: url,
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          timeout: 20,
        })
        return { status: r.statusCode, corpo: r.json || r.raw || '' }
      } catch (err) {
        return { status: 0, corpo: { erro: err.message } }
      }
    }

    const base = 'https://graph.facebook.com/v21.0'

    // ------------------------------------------------------------------
    // 1. Quem é este token e quais contas ele alcança
    // ------------------------------------------------------------------
    const resultado = { ok: true, alvo_procurado: mascarar(alvo) }

    const me = chamar(base + '/me?fields=id,name')
    resultado.me = { status: me.status, dados: me.corpo }

    // debug_token revela as permissões e os IDs de conta que o token alcança.
    const dbg = chamar(base + '/debug_token?input_token=' + encodeURIComponent(token))
    const contas = []
    try {
      const gs = (dbg.corpo.data || {}).granular_scopes || []
      for (let i = 0; i < gs.length; i++) {
        const ids = gs[i].target_ids || []
        for (let k = 0; k < ids.length; k++) {
          if (contas.indexOf(ids[k]) === -1) contas.push(ids[k])
        }
      }
      resultado.token_valido = Boolean((dbg.corpo.data || {}).is_valid)
      resultado.token_expira_em = (dbg.corpo.data || {}).expires_at || 0
      resultado.permissoes = ((dbg.corpo.data || {}).scopes || []).join(',')
    } catch (_) {}
    resultado.contas_alcancadas = contas.length

    // ------------------------------------------------------------------
    // 2. Estado do número que o CRM usa hoje
    // ------------------------------------------------------------------
    if (phoneNumberId) {
      const at = chamar(
        base +
          '/' +
          phoneNumberId +
          '?fields=id,display_phone_number,verified_name,name_status,quality_rating,platform_type,code_verification_status,account_mode',
      )
      resultado.numero_em_uso_no_crm = { status: at.status, dados: at.corpo }
    }

    // ------------------------------------------------------------------
    // 3. Inventário de números de cada conta (WABA) alcançada
    // ------------------------------------------------------------------
    // O `debug_token` não devolveu target_ids (a Meta só preenche em alguns
    // tipos de token), então aceitamos a conta informada na query. É o ID que
    // está gravado em `whatsapp_settings.business_account_id`.
    const contaInformada = ('' + (q.conta || '')).trim()
    if (contaInformada && contas.indexOf(contaInformada) === -1) {
      contas.push(contaInformada)
    }

    const inventario = []
    for (let i = 0; i < contas.length && i < 10; i++) {
      const id = contas[i]
      const nums = chamar(
        base +
          '/' +
          id +
          '/phone_numbers?fields=id,display_phone_number,verified_name,name_status,quality_rating,platform_type,code_verification_status,account_mode&limit=100',
      )
      let encontrado = false
      let detalheAlvo = null
      try {
        const dados = nums.corpo.data || []
        for (let k = 0; k < dados.length; k++) {
          if (alvo && mascarar(dados[k].display_phone_number) === mascarar(alvo)) {
            encontrado = true
            detalheAlvo = {
              id: dados[k].id,
              numero: mascarar(dados[k].display_phone_number),
              nome_verificado: dados[k].verified_name || '',
              name_status: dados[k].name_status || '',
              quality_rating: dados[k].quality_rating || '',
              platform_type: dados[k].platform_type || '',
              code_verification_status: dados[k].code_verification_status || '',
              account_mode: dados[k].account_mode || '',
            }
          }
        }
      } catch (_) {}

      inventario.push({
        conta_id: id,
        status_consulta: nums.status,
        erro_da_meta: nums.corpo && nums.corpo.error ? nums.corpo.error.message || '' : '',
        total_numeros: nums.corpo && Array.isArray(nums.corpo.data) ? nums.corpo.data.length : null,
        numeros:
          nums.corpo && Array.isArray(nums.corpo.data)
            ? nums.corpo.data.map((n) => ({
                numero: mascarar(n.display_phone_number),
                nome_verificado: n.verified_name || '',
                name_status: n.name_status || '',
                quality_rating: n.quality_rating || '',
                platform_type: n.platform_type || '',
                code_verification_status: n.code_verification_status || '',
                account_mode: n.account_mode || '',
              }))
            : [],
        alvo_encontrado_nesta_conta: encontrado,
        alvo_detalhe: detalheAlvo,
      })
    }
    resultado.contas = inventario

    // Conclusão objetiva, para não depender de interpretação do JSON.
    let achado = false
    for (let i = 0; i < inventario.length; i++) {
      if (inventario[i].alvo_encontrado_nesta_conta) achado = true
    }
    resultado.alvo_ja_na_conta = alvo ? achado : null
    resultado.verificado_em = new Date().toISOString()

    return e.json(200, resultado)
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
