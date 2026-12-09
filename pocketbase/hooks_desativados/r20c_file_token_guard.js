// ============================================================================
// R20c · D16 — GUARDA DO BINÁRIO DE MÍDIA (whatsapp_media_files).
// ============================================================================
// PROVA FEITA EM 09/12/2026: a coleção whatsapp_media_files já tem
// listRule/viewRule = "@request.auth.id != ''" e create/update/delete = null
// (migrations 0163/0164), o campo file já está com protected = true (0165,
// reaplicado em 0166) — e MESMO ASSIM a rota nativa de arquivos responde
// 200 anônimo: GET /api/files/whatsapp_media_files/<rec>/<arquivo> sem
// ?token= devolveu a imagem (log de requisições, 17:39:04). Conclusão medida:
// nesta versão do PocketBase o protected do campo file NÃO tem efeito na
// rota /api/files/. Esta rodada fecha o binário na força: hook de download
// de arquivo que, quando a coleção for whatsapp_media_files, exige um token
// de arquivo válido (record.newFileToken() assinado e não expirado) OU uma
// sessão autenticada (o header Authorization carregado pelo middleware
// pbLoadAuthToken popula e.auth) OU superusuário. Sem nenhum dos três:
// 404. Coleções OUTRAS (logotipo em teams/pbc_…, base do agente etc.) passam
// direto — nada muda para elas.
// ============================================================================
// COMO O TOKEN É VALIDADO: o frontend (src/services/tokenArquivo.ts) chama
// POST /api/files/token (pb.files.getToken()) e anexa o valor em ?token=.
// Esse token é um JWT do tipo "file", emitido com o segredo do próprio
// registro de autenticação — o mesmo segredo que assina record.newFileToken()
// server-side. A validação nativa correta é $app.findAuthRecordByToken(token,
// "file"): devolve o registro de autenticação dono do token quando o JWT é
// válido e não está expirado, e lança erro caso contrário. Não é comparação
// de string: é a verificação de assinatura e validade do PocketBase.
//
// ESCOPO DO JSVM: o PocketBase executa cada callback num pool de VM separado,
// então constante ou função declarada fora do callback NÃO existe em tempo de
// execução (ReferenceError). Todo o código fica INLINE dentro do callback.
// ============================================================================

onFileDownloadRequest((e) => {
  // Só o binário de whatsapp_media_files é afetado. Demais coleções seguem
  // exatamente como hoje (logo da escola, arquivos da base do agente etc.).
  const nomeColecao = e.collection ? e.collection.name : ''
  if (nomeColecao !== 'whatsapp_media_files') {
    return e.next()
  }

  // 1) Sessão autenticada já basta (usuário logado no app, admin etc.).
  //    O token do header Authorization foi carregado no e.auth antes daqui.
  //    Superusuário também cai aqui (inspeção admin, scripts do técnico).
  if (e.auth && e.auth.id) {
    return e.next()
  }

  // 2) Sem sessão: exige TOKEN DE ARQUIVO válido em ?token= (é o que o
  //    frontend anexa em toda mídia exibida — tokenArquivo.ts). Um token de
  //    arquivo válido resolve para o registro de autenticação que o emitiu.
  //    Token inválido, expirado ou de outro tipo: erro → sem sessão → 404.
  const tokenUrl = e.request.url.query().get('token') || ''
  if (tokenUrl) {
    try {
      const dono = $app.findAuthRecordByToken(tokenUrl, 'file')
      if (dono && dono.id) {
        return e.next()
      }
    } catch (errToken) {
      // Cai no 404 abaixo — token ruim não abre o binário.
    }
  }

  // 3) Nada de sessão nem token: NEGADO. 404 em vez de 403 para não
  //    confirmar a existência do arquivo a quem sondar.
  console.log(
    '[R20c] mídia de whatsapp_media_files negada sem sessão/token: ' +
      nomeColecao +
      '/' +
      (e.record ? e.record.id : '?') +
      '/' +
      (e.servedName || ''),
  )
  return e.notFoundError('O arquivo solicitado não foi encontrado.', null)
})
