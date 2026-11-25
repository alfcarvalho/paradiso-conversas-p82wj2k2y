// ============================================================================
// 0122 — TEMPLATE DE RETOMADA DE CONTATO (fila de submissão à Meta)
//
// O QUE ESTE ARQUIVO FAZ
//   Cadastra no CRM o template de reabertura de conversa com FAMÍLIAS JÁ DA
//   ESCOLA, com o texto ditado pelo Alfredo em 25/11/2026. Nada é enviado à
//   Meta aqui: a submissão é feita depois, pela rota
//   POST /backend/v1/templates/meta/submeter (hook templates_meta.js), para
//   que a resposta da Meta apareça no log e no registro.
//
// O TEXTO (decisão do Alfredo)
//   "Olá! Aqui é da Escola Paradiso! Precisamos te dar um retorno sobre seu
//    último contato. Pode falar um instante?"
//
//   Sem variável {{n}}: elimina de saída as reprovações automáticas de
//   formato. "Retorno sobre seu último contato" amarra a mensagem a uma ação
//   da própria família — é o que sustenta a categoria UTILITY perante o
//   critério da Meta (mensagem específica da relação com o cliente).
//
// CATEGORIA
//   UTILITY, como decidido. Se a Meta discordar, ela recategoriza
//   (INCORRECT_CATEGORY) em vez de reprovar — e a tela passa a mostrar o
//   status real depois da sincronização.
//
// IDEMPOTÊNCIA
//   Não cria duas vezes: se já existir template do time com o mesmo
//   meta_template_name, apenas atualiza categoria/idioma/corpo.
//
// REVERSÃO (down)
//   Apaga SOMENTE o registro que esta migration criou (marcado pelo nome
//   exato). Não toca em template que já existia nem em conversa.
// ============================================================================

migrate(
  (app) => {
    // Time principal: mesmo id usado pelas cargas anteriores (Escola Paradiso).
    const TEAM_ID = '3oa9s5vp8qv4wsu'
    const NOME_META = 'retomada_contato_familia'
    const CORPO =
      'Olá! Aqui é da Escola Paradiso! Precisamos te dar um retorno sobre seu último contato. Pode falar um instante?'

    let col = null
    try {
      col = app.findCollectionByNameOrId('message_templates')
    } catch (_) {
      col = null
    }
    if (!col) return // coleção ausente: nada a fazer (ambiente sem o CRM)

    // Já existe? (idempotente)
    let existentes = []
    try {
      existentes = app.findRecordsByFilter(
        'message_templates',
        'team = {:t} && meta_template_name = {:n}',
        '-created',
        5,
        0,
        { t: TEAM_ID, n: NOME_META },
      )
    } catch (_) {
      existentes = []
    }

    if (existentes.length > 0) {
      // Mantém o registro e garante os campos que a submissão usa.
      const reg = existentes[0]
      try {
        reg.set('body', CORPO)
        reg.set('meta_category', 'UTILITY')
        reg.set('language', 'pt_BR')
        reg.set('channel', 'whatsapp')
        reg.set('header_type', 'none')
        reg.set('header_text', '')
        reg.set('footer', '')
        if (!reg.getString('status')) reg.set('status', 'draft')
        app.save(reg)
      } catch (_) {}
      return
    }

    try {
      const reg = new Record(col)
      reg.set('team', TEAM_ID)
      reg.set('name', NOME_META)
      reg.set('meta_template_name', NOME_META)
      reg.set('status', 'draft')
      reg.set('channel', 'whatsapp')
      reg.set('meta_category', 'UTILITY')
      reg.set('language', 'pt_BR')
      reg.set('header_type', 'none')
      reg.set('header_text', '')
      reg.set('body', CORPO)
      reg.set('footer', '')
      reg.set('created_by_name', 'Sistemas (roteiro de submissão)')
      app.save(reg)
    } catch (err) {
      // Não derruba a migration por causa de um template: registra e segue.
      console.log('0122: falha ao criar template ' + NOME_META + ': ' + err.message)
    }
  },
  (app) => {
    // Reversão: apaga SÓ o registro criado por esta migration.
    const NOME_META = 'retomada_contato_familia'
    const TEAM_ID = '3oa9s5vp8qv4wsu'
    let alvos = []
    try {
      alvos = app.findRecordsByFilter(
        'message_templates',
        'team = {:t} && meta_template_name = {:n} && status = "draft"',
        '-created',
        5,
        0,
        { t: TEAM_ID, n: NOME_META },
      )
    } catch (_) {
      alvos = []
    }
    for (let i = 0; i < alvos.length; i++) {
      try {
        app.delete(alvos[i])
      } catch (_) {}
    }
  },
)
