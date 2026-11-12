// Diagnóstico e extração do RD Station Conversas (Tallos).
//
// Existe porque, enquanto o WhatsApp não está ligado ao CRM, os leads dos
// anúncios caem no RD — e precisamos saber o que o RD consegue nos entregar.
//
// GET  /backend/v1/rd-conversas/diagnostico   -> quais endpoints respondem
// GET  /backend/v1/rd-conversas/atendimentos  -> conversas com contato e datas
//
// Nada é gravado: o diagnóstico só lê e devolve o formato.

// ATENÇÃO — ARMADILHA DO JSVM DO POCKETBASE:
// funções e variáveis de topo NÃO existem dentro dos callbacks (cada callback
// roda num pool de VM separado e dá ReferenceError). Todo o código precisa
// ficar inline em cada callback. Já quebrou aqui uma vez.

routerAdd('GET', '/backend/v1/rd-conversas/diagnostico', (e) => {
  let token = ''
  try {
    token = $secrets.get('RD_CONVERSAS_TOKEN') || ''
  } catch (_) {}
  if (!token) token = $os.getenv('RD_CONVERSAS_TOKEN') || ''
  if (!token) {
    return e.json(400, { success: false, error: 'RD_CONVERSAS_TOKEN ausente' })
  }

  // Os endpoints documentados e os que a API do Tallos usa na prática.
  // A segunda leva são tentativas: descobrir se existe alguma rota de
  // atendimento/mensagem que o escopo do token alcance.
  const rotas = [
    '/v2/employees',
    '/v2/customers?page=1&per_page=2',
    '/v2/organizations',
    '/v2/channels',
    '/v2/sessions',
    '/v2/messages?page=1&per_page=2',
    '/v2/threads?page=1&per_page=2',
    '/v2/analytics',
    '/v2/reports',
    '/v2/dashboards',
    '/v1/conversations',
  ]

  const out = []
  for (let i = 0; i < rotas.length; i++) {
    const caminho = rotas[i]
    let linha = {
      caminho: caminho,
      status: 0,
      formato: '',
      campos_da_amostra: '',
    }
    try {
      const res = $http.send({
        url: 'https://api.tallos.com.br' + caminho,
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        timeout: 15,
      })
      linha.status = res.statusCode

      let corpo = null
      try {
        corpo = res.json
      } catch (_) {
        corpo = null
      }

      if (Array.isArray(corpo)) {
        linha.formato = 'lista de ' + corpo.length
        linha.campos_da_amostra = corpo.length ? Object.keys(corpo[0] || {}).join(',') : ''
      } else if (corpo && typeof corpo === 'object') {
        const chaves = Object.keys(corpo)
        linha.formato = 'objeto: ' + chaves.slice(0, 8).join(',')
        for (let k = 0; k < chaves.length; k++) {
          const v = corpo[chaves[k]]
          if (Array.isArray(v)) {
            linha.formato += ' | ' + chaves[k] + '[]=' + v.length
            if (v.length) linha.campos_da_amostra = Object.keys(v[0] || {}).join(',')
            break
          }
        }
      } else {
        linha.formato = 'vazio'
      }
    } catch (err) {
      linha.formato = 'erro: ' + err.message
    }
    out.push(linha)
  }

  return e.json(200, { success: true, resultados: out })
})

routerAdd('GET', '/backend/v1/rd-conversas/atendimentos', (e) => {
  let token = ''
  try {
    token = $secrets.get('RD_CONVERSAS_TOKEN') || ''
  } catch (_) {}
  if (!token) token = $os.getenv('RD_CONVERSAS_TOKEN') || ''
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
      let corpo = null
      try {
        const r2 = $http.send({
          url: 'https://api.tallos.com.br' + url,
          method: 'GET',
          headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
          timeout: 20,
        })
        if (r2.statusCode < 200 || r2.statusCode >= 300) break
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
