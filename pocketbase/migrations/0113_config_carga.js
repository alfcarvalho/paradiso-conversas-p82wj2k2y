// TEMPORÁRIO — coleção de configuração da carga de matrículas (chave/valor).
// Usada pelo hook recarga_matriculas_sheets.js como fallback de $os.getenv.
migrate(
  (app) => {
    const coll = new Collection({
      name: 'config_carga',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'chave', type: 'text', required: true, max: 100 },
        { name: 'valor', type: 'text', max: 500 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
    })
    app.save(coll)
    const rec = new Record(coll)
    rec.set('chave', 'RECARGA_SHEETS_ID')
    rec.set('valor', '1kQ38_Le_lZ8F9fPtF6BA5g--vuprmPIDplpdVva67tc')
    app.save(rec)
    const rec2 = new Record(coll)
    rec2.set('chave', 'RECARGA_SHEETS_TAB')
    rec2.set('valor', 'Matrícula')
    app.save(rec2)
  },
  (app) => {
    const coll = app.findCollectionByNameOrId('config_carga')
    app.delete(coll)
  },
)
