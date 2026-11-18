// ARQUIVAMENTO DE NEGÓCIO — tirar do funil sem apagar.
//
// POR QUE
// -------
// Família que já é da escola não é lead: ela já é cliente. Mas 147 delas
// estavam no funil como "Contato Inicial", misturadas com quem a escola ainda
// está tentando conquistar (medido em 18/11/2026: 3.570 negócios abertos).
//
// O Alfredo pediu: "tirando do funil, com etiqueta, sem apagar nada".
//
// POR QUE UM CAMPO E NÃO A ETAPA "PERDIDO"
// ----------------------------------------
// O funil renderiza TODAS as colunas, inclusive as de encerramento. Mandar a
// família para "Perdido" NÃO a tiraria da tela — e ainda seria mentira: ela
// não foi perdida, ela é aluna. Arquivar é um estado próprio, verdadeiro, e
// reversível: basta desmarcar.
//
// O dado continua no banco, com histórico e etiqueta. Nada é apagado.

migrate(
  (app) => {
    const deals = app.findCollectionByNameOrId('deals')

    if (!deals.fields.getByName('archived')) {
      deals.fields.add(new BoolField({ name: 'archived', required: false }))
    }
    if (!deals.fields.getByName('archived_reason')) {
      deals.fields.add(new TextField({ name: 'archived_reason', required: false, max: 200 }))
    }
    if (!deals.fields.getByName('archived_at')) {
      deals.fields.add(new DateField({ name: 'archived_at', required: false }))
    }

    // Índice para a tela conseguir filtrar rápido o que está arquivado.
    const idx = 'CREATE INDEX idx_deals_archived ON deals (archived)'
    const atuais = deals.indexes || []
    if (atuais.indexOf(idx) === -1) deals.indexes = atuais.concat([idx])

    app.save(deals)
    console.log('0060: deals ganhou archived, archived_reason e archived_at')
  },
  (app) => {
    try {
      const deals = app.findCollectionByNameOrId('deals')
      if (deals.fields.getByName('archived')) deals.fields.removeByName('archived')
      if (deals.fields.getByName('archived_reason')) deals.fields.removeByName('archived_reason')
      if (deals.fields.getByName('archived_at')) deals.fields.removeByName('archived_at')
      app.save(deals)
    } catch (_) {}
  },
)
