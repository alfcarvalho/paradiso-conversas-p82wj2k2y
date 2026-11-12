// Diagnóstico: confere se o WHATSAPP_TOKEN guardado no servidor está íntegro.
//
// Existe porque a Meta respondeu "Malformed access token" — erro de FORMATO,
// não de validade. Antes de culpar o token, precisamos saber se o que está
// gravado é exatamente o que foi enviado (sem corte, sem espaço, sem troca).
//
// Não expõe o token: devolve apenas comprimento, prefixo, sufixo e um hash.
// Só responde a quem está autenticado no app.

routerAdd(
  'GET',
  '/backend/v1/whatsapp/token-check',
  (e) => {
    let token = ''
    try {
      token = $secrets.get('WHATSAPP_TOKEN') || ''
    } catch (_) {}
    if (!token) token = $os.getenv('WHATSAPP_TOKEN') || ''

    const info = {
      presente: token.length > 0,
      comprimento: token.length,
      prefixo: token.substring(0, 12),
      sufixo: token.substring(Math.max(0, token.length - 8)),
      tem_espaco: token.indexOf(' ') !== -1,
      tem_quebra_linha: token.indexOf('\n') !== -1 || token.indexOf('\r') !== -1,
      so_alfanumerico: /^[A-Za-z0-9]+$/.test(token),
    }

    // hash simples (djb2) para comparar com o valor esperado sem expor o token
    let h = 5381
    for (let i = 0; i < token.length; i++) {
      h = ((h << 5) + h + token.charCodeAt(i)) & 0xffffffff
    }
    info.hash = h
    info.hash_hex = (h >>> 0).toString(16)

    // Testa direto na Meta e devolve o erro cru
    let meta = { status: 0, erro: '' }
    if (token) {
      try {
        const res = $http.send({
          url: 'https://graph.facebook.com/v21.0/me?access_token=' + encodeURIComponent(token),
          method: 'GET',
          timeout: 20,
        })
        meta.status = res.statusCode
        const corpo = res.json || {}
        if (corpo.error) {
          meta.erro = corpo.error.message || ''
          meta.codigo = corpo.error.code || 0
          meta.subcodigo = corpo.error.error_subcode || 0
        } else {
          meta.id = corpo.id || ''
          meta.nome = corpo.name || ''
        }
      } catch (err) {
        meta.erro = err.message
      }
    }

    return e.json(200, { servidor: info, meta: meta })
  },
  $apis.requireAuth(),
)
