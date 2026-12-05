// ============================================================================
// R4Q — CORREÇÃO DO 400 DA COLEÇÃO historico (Tarefa 4 da rodada).
// ============================================================================
// Causa provada em produção (05/12): a coleção historico foi criada na 0156
// SEM o autodate "created" — só tem "data" (onCreate). Toda consulta que
// referencia "created" (ex.: ?sort=-created, ou filtro created > '...')
// responde 400 "Something went wrong while processing your request.",
// MESMO numa listagem vazia. Listagens por "data" respondem 200.
//
// Correção: adicionar o campo autodate "created" (onCreate) à coleção.
// Aditiva e idempotente: não escreve em contatos, students nem enrollments;
// registros antigos ficam com created vazio (o rastro deles continua no
// campo "data"), e consultas com sort=-created passam a responder 200.
// ============================================================================
migrate(
  (app) => {
    let historico = null
    try {
      historico = app.findCollectionByNameOrId('historico')
    } catch (err) {
      console.log('[0160] coleção historico não encontrada — nada a fazer')
      return
    }
    // Idempotência: se o campo já existe, sai sem tocar em nada.
    if (historico.fields.getByName('created')) {
      console.log('[0160] historico já tem campo created — nada a fazer')
      return
    }
    try {
      historico.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
    } catch (errClasse) {
      // Fallback (padrão de objeto plano, o mesmo que funcionou na 0156)
      historico.fields.add({ name: 'created', type: 'autodate', onCreate: true, onUpdate: false })
      console.log('[0160] AutodateField indisponível, usado objeto plano: ' + errClasse.message)
    }
    app.save(historico)
    console.log(
      '[0160] historico: campo autodate created adicionado — sort=-created deixa de dar 400',
    )
  },
  (app) => {
    // Down: remove exatamente o que esta migration adicionou.
    try {
      const historico = app.findCollectionByNameOrId('historico')
      if (historico.fields.getByName('created')) {
        historico.fields.removeByName('created')
        app.save(historico)
      }
    } catch (_) {}
  },
)
