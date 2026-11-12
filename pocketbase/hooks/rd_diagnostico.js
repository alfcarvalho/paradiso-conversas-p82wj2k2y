// Diagnóstico e extração do RD Station Conversas (Tallos).
//
// Existe porque, enquanto o WhatsApp não está ligado ao CRM, os leads dos
// anúncios caem no RD — e precisamos saber o que o RD consegue nos entregar.
//
// GET  /backend/v1/rd-conversas/diagnostico   -> quais endpoints respondem
// GET  /backend/v1/rd-conversas/atendimentos  -> conversas com contato e datas
//
// Nada é gravado: o diagnóstico só lê e devolve o formato.

function rdToken() {
  let token = ''
  try {
    token = $secrets.get('RD_CONVERSAS_TOKEN') || ''
  } catch (_) {}
  if (!token) token = $os.getenv('RD_CONVERSAS_TOKEN') || ''
  return token
}

function chamar(token, caminho, timeout) {
  try {
    const res = $http.send({
      url: 'https://api.tallos.com.br' + caminho,
      method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      timeout: timeout || 20,
    })
    let corpo = null
    try {
      corpo = res.json
    } catch (_) {
      corpo = null
    }
    // resumo do formato: quantas chaves, quais são, e se é lista
    let formato = 'vazio'
    let amostra = ''
    if (Array.isArray(corpo)) {
      formato = 'lista de ' + corpo.length
      amostra = corpo.length ? Object.keys(corpo[0] || {}).join(',') : ''
    } else if (corpo && typeof corpo === 'object') {
      const chaves = Object.keys(corpo)
      formato = 'objeto: ' + chaves.slice(0, 8).join(',')
      for (let i = 0; i < chaves.length; i++) {
        if (Array.isArray(corpo[chaves[i]])) {
          formato += ' | ' + chaves[i] + '[]=' + corpo[chaves[i]].length
          if (corpo[chaves[i]].length) {
            amostra = Object.keys(corpo[chaves[i]][0] || {}).join(',')
          }
          break
        }
      }
    }
    return {
      caminho: caminho,
      status: res.statusCode,
      formato: formato,
      campos_da_amostra: amostra,
    }
  } catch (err) {
    return { caminho: caminho, status: 0, formato: 'erro: ' + err.message }
  }
}

routerAdd('GET', '/backend/v1/rd-conversas/diagnostico', (e) => {
  const token = rdToken()
  if (!token) {
    return e.json(400, { success: false, error: 'RD_CONVERSAS_TOKEN ausente' })
  }

  // Os endpoints documentados e os que a API do Tallos usa na prática.
  const rotas = [
    '/v2/employees',
    '/v2/customers?page=1&per_page=2',
    '/v2/contacts?page=1&limit=2',
    '/v2/conversations?page=1&per_page=2',
    '/v2/chats?page=1&per_page=2',
    '/v2/tickets?page=1&per_page=2',
    '/v2/departments',
    '/v2/tags',
  ]

  const out = []
  for (let i = 0; i < rotas.length; i++) {
    out.push(chamar(token, rotas[i], 15))
  }

  return e.json(200, { success: true, resultados: out })
})

routerAdd('GET', '/backend/v1/rd-conversas/atendimentos', (e) => {
  const token = rdToken()
  if (!token) {
    return e.json(400, { success: false, error: 'RD_CONVERSAS_TOKEN ausente' })
  }

  const q = e.requestInfo().query || {}
  const maxPaginas = Math.min(Number(q.paginas || 5), 20)
  const porPagina = 100

  // Tenta as rotas de conversa em ordem de preferência; para na primeira que
  // devolver uma lista com itens.
  const candidatas = ['/v2/conversations?page=', '/v2/chats?page=', '/v2/tickets?page=']

  let escolhida = ''
  let bruto = []

  for (let c = 0; c < candidatas.length && bruto.length === 0; c++) {
    const base = candidatas[c]
    for (let page = 1; page <= maxPaginas; page++) {
      const sep = base.indexOf('?') === -1 ? '?' : '&'
      const url = base + page + sep + 'per_page=' + porPagina + '&limit=' + porPagina
      const res = chamar(token, url, 20)
      if (res.status < 200 || res.status >= 300) break

      // relê o corpo cru desta página
      let corpo = null
      try {
        const r2 = $http.send({
          url: 'https://api.tallos.com.br' + url,
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          timeout: 20,
        })
        corpo = r2.json
      } catch (_) {
        break
      }

      let lista = []
      if (Array.isArray(corpo)) lista = corpo
      else if (corpo && Array.isArray(corpo.data)) lista = corpo.data
      else if (corpo && Array.isArray(corpo.conversations)) lista = corpo.conversations
      else if (corpo && Array.isArray(corpo.chats)) lista = corpo.chats
      else if (corpo && Array.isArray(corpo.tickets)) lista = corpo.tickets
      else if (corpo && Array.isArray(corpo.items)) lista = corpo.items

      if (!lista.length) break
      escolhida = base
      for (let i = 0; i < lista.length; i++) bruto.push(lista[i])
      if (lista.length < porPagina) break
    }
  }

  if (!bruto.length) {
    return e.json(200, {
      success: false,
      error:
        'O token do RD responde em /v2/customers, mas nenhuma rota de conversa (/v2/conversations, /v2/chats, /v2/tickets) devolveu dados. O plano/escopo do token não inclui atendimentos.',
      rota_usada: '',
      total: 0,
      atendimentos: [],
    })
  }

  // Normaliza os campos mais prováveis, sem inventar: se não vier, fica vazio.
  const atendimentos = []
  for (let i = 0; i < bruto.length; i++) {
    const it = bruto[i] || {}
    const contato = it.contact || it.customer || {}
    const nome = (contato.name || it.contact_name || it.customer_name || it.name || '').trim()
    const telefone = (
      contato.phone ||
      contato.cell_phone ||
      it.phone ||
      it.phone_number ||
      ''
    ).trim()
    atendimentos.push({
      id: it.id || it._id || '',
      nome: nome,
      telefone: telefone,
      status: it.status || it.state || '',
      canal: it.channel || it.source || '',
      aberto_em: it.created_at || it.started_at || '',
      ultima_mensagem_em: it.updated_at || it.last_message_at || '',
      atendente: (it.user && it.user.name) || it.attendant_name || it.agent_name || '',
      mensagens: it.messages_count || it.message_count || 0,
    })
  }

  return e.json(200, {
    success: true,
    rota_usada: escolhida,
    total: atendimentos.length,
    atendimentos: atendimentos,
  })
})
