// TEMPORÁRIO — liga a fase 'aplicar' do cron de diagnóstico da carga (diagnóstico efêmero).
migrate(
  (app) => {
    let cfg
    try {
      cfg = app.findFirstRecordByFilter('config_carga', "chave = 'FASE_CARGA'")
    } catch (err) {
      cfg = null
    }
    if (!cfg) {
      const coll = app.findCollectionByNameOrId('config_carga')
      cfg = new Record(coll)
      cfg.set('chave', 'FASE_CARGA')
    }
    cfg.set('valor', 'aplicar')
    app.save(cfg)
  },
  (app) => {},
)
