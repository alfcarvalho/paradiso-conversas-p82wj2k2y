// TEMPORÁRIO — coleção de diagnóstico da carga de matrículas. Remover no fim da tarefa.
migrate(
  (app) => {
    const coll = new Collection({
      name: 'diag_carga_tmp',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'fase', type: 'text', max: 20 },
        { name: 'http_status', type: 'number', onlyInt: true },
        { name: 'ok', type: 'bool' },
        { name: 'erro', type: 'text', max: 500 },
        { name: 'payload', type: 'json', maxSize: 200000 },
        {
          name: 'created',
          type: 'autodate',
          onCreate: true,
          onUpdate: false,
        },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
    })
    app.save(coll)
  },
  (app) => {
    const coll = app.findCollectionByNameOrId('diag_carga_tmp')
    app.delete(coll)
  },
)
