// ============================================================================
// NEUTRALIZADO (rodada de correção do download de backup — "V3 sem HMAC")
// ============================================================================
//
// MOTIVO: o token HMAC era assinado com PB_SUPERUSER_TOKEN e, quando o hook é
// re-publicado (novos deploys entre 0.0.597 e 0.0.598), os links emitidos
// deixavam de casar com o segredo em runtime → 403 "Token inválido", mesmo com
// o zip ainda no servidor. Correção definitiva: SEM HMAC. O download agora é
// feito pela rota GET /backend/v1/backup/baixar/{nome} (hook backup_lista_r26.js)
// com SESSÃO VÁLIDA de ADMIN do time e nome exato validado contra a listagem
// real de /api/backups. Ver backup_lista_r26.js.
//
// ----------------------------------------------------------------------------
// REGISTRO DO QUE ESTA ROTA FAZIA (100% comentado, sem rota ativa — 404)
// ----------------------------------------------------------------------------
// GET /backend/v1/backup/download/{token}
//
//   - {token} assinado, HMAC-SHA256 com PB_SUPERUSER_TOKEN como chave:
//       V1: {expTimestamp}.{assinatura_hex}            → sempre o arquivo fixo
//       V2: {exp}.{hmac(exp+'.'+nome)}.{nome}          → arquivo nomeado no token
//   - validade de 24h (410 Gone depois); sem expiração válida → 403 "Token inválido"
//   - aceitava também BOT_INTERNAL_KEY via header x-internal-key
//   - servia o zip de pb_data/backups via $app.newBackupsFilesystem().serve()
//
// routerAdd('GET', '/backend/v1/backup/download/{token}', (e) => {
//   ... valida PB_SUPERUSER_TOKEN ...
//   ... valida HMAC do token (V1 ou V2) ...
//   ... checa expiração (24h) → 410 ...
//   ... fsys = $app.newBackupsFilesystem(); fsys.exists(NOME);
//       Content-Disposition attachment; fsys.serve(e.response, e.request, NOME, NOME)
//   ... erros: 500 PB_SUPERUSER_TOKEN indisponível / falha ao ler
//              400 Token ausente · 403 Token inválido · 410 expirado
//              404 Backup não encontrado ...
// })
// ============================================================================
