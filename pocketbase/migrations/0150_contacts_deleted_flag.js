/// <reference path="../pb_data/types.d.ts" />
// ============================================================================
// Run 24 — flag de EXCLUSÃO LÓGICA em contacts.
//
// "Excluir contato" (FichaContato) NUNCA apaga o registro: grava `deleted`
// = true e o contato some das listas. Histórico e relações preservados.
// Idempotente: se o campo já existir, a migration é no-op.
// ============================================================================
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('contacts')
    if (col.fields.getByName('deleted')) return // já aplicado — no-op
    col.fields.add(new BoolField({ name: 'deleted' }))
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contacts')
    if (!col.fields.getByName('deleted')) return // nada a reverter
    col.fields.removeByName('deleted')
    app.save(col)
  },
)
