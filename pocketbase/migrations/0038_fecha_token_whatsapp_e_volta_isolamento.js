// Dois furos de segurança corrigidos (13/11).
//
// ---------------------------------------------------------------------------
// 1. TOKEN E APP SECRET DO WHATSAPP LEGÍVEIS POR QUALQUER MEMBRO DA ESCOLA
//
// Antes: `whatsapp_settings.access_token` e `.app_secret` guardavam o token da
// Meta em texto puro, e a regra de list/view era "qualquer membro do time".
// Ou seja: secretária, financeiro, atendente — e quem saísse da escola com o
// login ainda válido — conseguia ler o token pela API do PocketBase e enviar
// mensagem em nome da escola, ou derrubar o número.
//
// Depois:
//   - list/view = null (só superusuário). A tela de Configurações não lê esta
//     coleção direto: ela usa a rota /backend/v1/whatsapp/status, que roda
//     como $app e devolve só metadados (has_token, phone_number_id, status).
//     Esse caminho continua funcionando.
//   - access_token e app_secret são APAGADOS do banco quando o valor já existe
//     nos secrets do servidor (WHATSAPP_TOKEN / WHATSAPP_APP_SECRET), que é
//     onde ele deve viver. Se o secret não existir, o valor fica: apagar sem
//     ter o substituto derrubaria o WhatsApp da escola.
//
// ---------------------------------------------------------------------------
// 2. ISOLAMENTO ENTRE ESCOLAS EM `users` TINHA REGREDIDO
//
// A 0032 aplicou `team_members_via_team` em 33 coleções. A 0036 reescreveu as
// regras de `users` com `@request.auth.id != ""` no list/view: qualquer pessoa
// logada passava a listar nome, e-mail, papel e escola de TODAS as escolas.
//
// Depois: cada um vê a si mesmo e os colegas da própria escola (o mesmo
// caminho users → team_members → team → team_members → user da 0032), sem
// perder a gestão de senha que a 0036 trouxe — essa vive no hook
// users_reset_password, que roda como superusuário e confere o time na mão.
//
// Também fecha a auto-promoção: a regra de update anterior deixava o próprio
// usuário alterar `role` e `team` pelo API. Agora ele edita o perfil, mas não
// o próprio papel nem a própria escola (`:changed = false`).

migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 1. whatsapp_settings: credencial fora do alcance da API
    // ------------------------------------------------------------------
    const ws = app.findCollectionByNameOrId('whatsapp_settings')
    ws.listRule = null
    ws.viewRule = null
    // create/update/delete continuam como estão: a gravação passa pelo hook
    // whatsapp_save_settings, que roda como superusuário e checa o admin.
    app.save(ws)

    // Limpa o valor do banco quando já existe substituto nos secrets.
    let temTokenSecret = false
    let temSecretApp = false
    try {
      temTokenSecret = Boolean(($secrets.get('WHATSAPP_TOKEN') || '').trim())
    } catch (_) {}
    try {
      temSecretApp = Boolean(($secrets.get('WHATSAPP_APP_SECRET') || '').trim())
    } catch (_) {}

    if (temTokenSecret || temSecretApp) {
      const recs = app.findRecordsByFilter('whatsapp_settings', '', '', 100, 0)
      for (let i = 0; i < recs.length; i++) {
        const rec = recs[i]
        let mexeu = false
        if (temTokenSecret && rec.getString('access_token')) {
          rec.set('access_token', '')
          mexeu = true
        }
        if (temSecretApp && rec.getString('app_secret')) {
          rec.set('app_secret', '')
          mexeu = true
        }
        if (mexeu) app.save(rec)
      }
      console.log(
        '0038: token/app_secret do WhatsApp removidos do banco (vivem nos secrets do servidor)',
      )
    } else {
      console.log(
        '0038: nenhum secret WHATSAPP_TOKEN/WHATSAPP_APP_SECRET — valores do banco preservados. ' +
          'A coleção ficou fechada para a API de qualquer forma.',
      )
    }

    // ------------------------------------------------------------------
    // 2. users: isolamento por escola de volta + papel não autoeditável
    // ------------------------------------------------------------------
    const users = app.findCollectionByNameOrId('_pb_users_auth_')

    const colegas =
      '@request.auth.id != "" && (id = @request.auth.id || team_members_via_user.team.team_members_via_team.user ?= @request.auth.id)'

    users.listRule = colegas
    users.viewRule = colegas
    // Cadastro continua aberto (é o fluxo "criar conta" da tela de entrada).
    users.createRule = ''
    // Edita o próprio perfil, mas não o próprio papel nem a própria escola.
    users.updateRule =
      '@request.auth.id != "" && id = @request.auth.id && @request.body.role:changed = false && @request.body.team:changed = false'
    // Apagar conta é operação de superusuário, não do app.
    users.deleteRule = null

    app.save(users)

    console.log('0038: users voltou a isolar por escola e papel deixou de ser autoeditável')
  },
  (app) => {
    // Reverter reabriria os dois furos: as regras ficam. Só devolve o que é
    // seguro devolver — nada. Os valores apagados do token não voltam (por
    // desenho: eles estão nos secrets).
  },
)
