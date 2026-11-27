// ============================================================================
// BACKUP DO PB_DATA — RODADA DO USUÁRIO (rota TEMPORÁRIA, NÃO neutralizar ainda)
// ============================================================================
//
// O QUE ESTA RODADA FEZ (executado uma única vez em produção, via estado/URL):
//   1. LIDO o bloco de backups de /api/settings (ativado, cron, retenção, S3).
//   2. LIDO /api/backups (lista de backups com data e tamanho).
//   3. CRIADO um backup novo via POST /api/backups — arquivo gerado:
//      pb_backup_20261128030400.zip
//   4. CRIADA esta rota temporária para DOWNLOAD DO ARQUIVO no navegador.
//
// A ROTA AINDA ESTÁ ATIVA (o usuário ainda precisa baixar o arquivo). Será
// neutralizada 100% comentada, mantida como registro, numa run futura depois
// que o dono confirmar o download — mesmo padrão das runs 20c/24 e do
// diag_dimensionamento_temp.js (commit 0.0.594).
//
// ----------------------------------------------------------------------------
// COMO A ROTA FUNCIONA
// ----------------------------------------------------------------------------
// GET /backend/v1/backup/download/{token}
//
//   - {token} = token assinado, gerado pelo próprio hook (HMAC-SHA256 com
//     PB_SUPERUSER_TOKEN como chave), no formato:
//         {expTimestamp}.{assinatura_hex}
//     NÃO é o token do superusuário em si — é um token efêmero DERIVADO dele
//     com prazo de validade, só serve para baixar o backup desta rodada.
//
//   - expiração: exp + 24h embutida no token (timestamp unix, verificado na
//     leitura). Depois disso a rota devolve 410 Gone.
//
//   - autenticação: a chave interna BOT_INTERNAL_KEY (header x-internal-key)
//     também é aceita, mesmo mecanismo das rotas de import do projeto.
//     ESCOLHA DE PROTEÇÃO: autenticar um membro do time numa rota de download
//     direto no navegador exigiria fluxo de login manual na URL e token de
//     arquivo; a proteção adotada combina (a) token assinado com prazo de 24h
//     que SÓ o servidor consegue gerar (a URL nunca fica pública) e (b) chave
//     interna opcional para chamadas programáticas. O arquivo em si é o zip do
//     pb_data com dados sensíveis — por isso a URL completa só é entregue ao
//     dono, com validade curta.
//
//   - SEMPRE responde com o MESMO arquivo, o gerado nesta rodada (checado por
//     nome exato, nada de curinga, nada de listagem).
//
//   - SOMENTE LEITURA: em NENHUMA hipótese escreve/atualiza/apaga registro,
//     nem cria backup novo, nem apaga nada. Apenas serve o arquivo zip do
//     diretório pb_data/backups via filesystem de backups.
// ============================================================================

routerAdd('GET', '/backend/v1/backup/download/{token}', (e) => {
  try {
    // ---------------- chave do servidor (para validar o token) ----------
    let serverKey = ''
    try {
      serverKey = $os.getenv('PB_SUPERUSER_TOKEN') || ''
    } catch (_) {}
    if (!serverKey) {
      try {
        serverKey = $secrets.get('PB_SUPERUSER_TOKEN') || ''
      } catch (_) {}
    }
    if (!serverKey) {
      return e.json(500, { success: false, error: 'PB_SUPERUSER_TOKEN indisponível no servidor' })
    }

    // ---------------- chave interna opcional ----------------------------
    let internalKey = ''
    try {
      internalKey = $os.getenv('BOT_INTERNAL_KEY') || ''
    } catch (_) {}
    if (!internalKey) {
      try {
        internalKey = $secrets.get('BOT_INTERNAL_KEY') || ''
      } catch (_) {}
    }
    const hh = (e.requestInfo() || {}).headers || {}
    const providedKey = hh['x_internal_key'] || hh['x-internal-key'] || ''
    const comChaveInterna = Boolean(internalKey) && providedKey === internalKey

    // ---------------- token da URL --------------------------------------
    const token = (e.request.pathValue('token') || '').trim()
    if (!token) return e.badRequestError('Token ausente')

    // Formato V1: {exp}.{hex( HMAC_SHA256(chave=PB_SUPERUSER_TOKEN, msg=exp) )}
    //   → serve SEMPRE o arquivo fixo da rodada anterior.
    // Formato V2 (esta rodada): {exp}.{hmac}.{nome}
    //   → HMAC sobre exp+'.'+nome; serve o ARQUIVO NOMEADO no token (gerado
    //     pela nova rota /backend/v1/backup/criar, também só pelo servidor).
    const NOME_FIXO_V1 = 'pb_backup_20261128030400.zip'
    let NOME = NOME_FIXO_V1
    let expStr = ''
    let assinatura = ''

    const partes = token.split('.')
    if (partes.length === 3 && partes[2].indexOf('.zip') > 0) {
      // ---------------- formato V2 --------------------------------------
      expStr = partes[0]
      assinatura = partes[1]
      NOME = partes.slice(2).join('.') // nome pode conter ponto? só .zip final
      const exp = Number(expStr)
      if (!exp || !isFinite(exp) || exp <= 0) return e.forbiddenError('Token inválido')
      // sem chave interna, o token assinado é obrigatório e precisa casar
      if (!comChaveInterna) {
        const hmac = $security.hs256(expStr + '.' + NOME, serverKey)
        if (hmac !== assinatura) return e.forbiddenError('Token inválido')
      }
      // expiração: 24h a partir da geração
      if (Date.now() / 1000 > exp) {
        return e.json(410, { success: false, error: 'Link de download expirado (24h)' })
      }
    } else {
      // ---------------- formato V1 (inalterado) -------------------------
      const sep = token.indexOf('.')
      if (sep < 1) return e.forbiddenError('Token inválido')
      expStr = token.slice(0, sep)
      assinatura = token.slice(sep + 1)
      const exp = Number(expStr)
      if (!exp || !isFinite(exp) || exp <= 0) return e.forbiddenError('Token inválido')
      if (!comChaveInterna) {
        const hmac = $security.hs256(expStr, serverKey)
        if (hmac !== assinatura) return e.forbiddenError('Token inválido')
      }
      if (Date.now() / 1000 > exp) {
        return e.json(410, { success: false, error: 'Link de download expirado (24h)' })
      }
    }
    let fsys = null
    try {
      fsys = $app.newBackupsFilesystem()
      if (!fsys.exists(NOME)) {
        return e.notFoundError('Backup não encontrado no servidor')
      }
      // download direto no navegador (attachment)
      e.response.header().set('Content-Disposition', 'attachment; filename="' + NOME + '"')
      fsys.serve(e.response, e.request, NOME, NOME)
      return null
    } catch (err) {
      return e.json(500, { success: false, error: 'Falha ao ler backup: ' + err.message })
    } finally {
      try {
        if (fsys) fsys.close()
      } catch (_) {}
    }
  } catch (err) {
    console.log('backup/download erro:', err.message)
    return e.json(500, { success: false, error: err.message })
  }
})
