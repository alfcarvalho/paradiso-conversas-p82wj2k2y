// A coleção `contacts` (0082/0083) foi criada SEM os campos autodate
// `created`/`updated` — obrigatórios em toda base collection (sem eles, qualquer
// sort/filter por `created` devolve HTTP 400, o que quebrava silenciosamente o
// casamento de nomes do inbox). Migration estrutural: adiciona os dois campos.
// Em coleção existente, usar findCollectionByNameOrId + fields.add — nunca
// `new Collection` (nome único).
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('contacts')
    if (!col.fields.getByName('created')) {
      col.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
    }
    if (!col.fields.getByName('updated')) {
      col.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))
    }
    app.save(col)
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contacts')
    if (col.fields.getByName('updated')) {
      col.fields.removeByName('updated')
    }
    if (col.fields.getByName('created')) {
      col.fields.removeByName('created')
    }
    app.save(col)
  },
)
