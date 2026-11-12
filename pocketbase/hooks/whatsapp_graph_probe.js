// Consulta genérica à Graph API da Meta, usando o token guardado no servidor.
//
// Existe porque o token é um segredo e não deve sair do servidor, mas eu preciso
// investigar o que ele alcança para diagnosticar falhas de permissão.
//
// GET /backend/v1/whatsapp/graph?path=/869379749587371&fields=id,status
//
// Só responde a usuário autenticado no app. Não devolve o token em nenhum caso.

routerAdd(
  'GET',
  '/backend/v1/whatsapp/graph',
  (e) => {
    let token = ''
    try {
      token = $secrets.get('WHATSAPP_TOKEN') || ''
    } catch (_) {}
    if (!token) token = $os.getenv('WHATSAPP_TOKEN') || ''
    if (!token) {
      return e.json(400, { success: false, error: 'WHATSAPP_TOKEN ausente' })
    }

    const q = e.requestInfo().query || {}
    const caminho = (q.path || '').trim()
    const campos = (q.fields || '').trim()
    const versao = (q.version || 'v21.0').trim()

    if (!caminho) {
      return e.json(400, { success: false, error: 'path é obrigatório' })
    }
    // só permite caminho relativo, para não virar proxy aberto
    if (caminho.indexOf('/') !== 0) {
      return e.json(400, { success: false, error: 'path deve começar com /' })
    }

    let url = 'https://graph.facebook.com/' + versao + caminho
    if (campos) {
      url += (url.indexOf('?') === -1 ? '?' : '&') + 'fields=' + encodeURIComponent(campos)
    }

    try {
      const res = $http.send({
        url: url,
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        timeout: 25,
      })
      return e.json(200, {
        success: res.statusCode >= 200 && res.statusCode < 300,
        status: res.statusCode,
        url_pedida: caminho,
        resposta: res.json || res.raw || '',
      })
    } catch (err) {
      return e.json(500, { success: false, error: err.message })
    }
  },
  $apis.requireAuth(),
)
