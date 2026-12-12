// ============================================================================
// R44 · D15 — RETENÇÃO DE BACKUPS: MANTER OS 5 MAIS RECENTES (CONFIGURAÇÃO)
// ============================================================================
// PASSO 2 da rodada: a retenção NATIVA do PocketBase (settings de backups)
// passa a ser 5. Nada de hook novo, cron próprio ou $os.remove.
//
// Nesta versão do PocketBase (conferido no fonte core/settings_model.go),
// settings.backups tem exatamente três campos:
//   - cron         (string; vazio desliga o backup automático)
//   - cronMaxKeep  (int; mínimo 1; obrigatório quando há cron — é a
//     retenção POR QUANTIDADE, a única que existe: não há retenção por tempo)
//   - s3           (config de storage remoto — não tocada nesta rodada)
//
// O que esta migration faz (idempotente):
//   1. lê e LOGA os valores atuais de settings.backups (diagnóstico 1a);
//   2. garante backups.cronMaxKeep = 5;
//   3. se backups.cron estiver VAZIO, configura o cron diário '0 8 * * *'
//      (08:00 UTC = 05:00 Brasília) — sem cron não há backup automático e a
//      retenção nativa não teria quando agir (mandato expresso do usuário);
//   4. LOGA os valores finais (prova do 4d/4e).
//
// A exclusão do excedente ATUAL de zips é a migration 0168, que só apaga
// depois de conferir as seis salvaguardas da rodada.
// ============================================================================
migrate(
  (app) => {
    const TAG = '[R44-0167]'
    const s = app.settings()
    const antes = {
      cron: String(s.backups.cron || ''),
      cronMaxKeep: Number(s.backups.cronMaxKeep || 0),
      s3Enabled: !!(s.backups.s3 && s.backups.s3.enabled),
      s3Bucket: s.backups.s3 ? String(s.backups.s3.bucket || '') : '',
    }
    console.log(TAG + ' settings.backups ANTES: ' + JSON.stringify(antes))

    s.backups.cronMaxKeep = 5
    if (!antes.cron) {
      s.backups.cron = '0 8 * * *'
      console.log(
        TAG +
          " backups.cron estava VAZIO — configurado o cron diário '0 8 * * *' (08:00 UTC / 05:00 Brasília)",
      )
    } else {
      console.log(TAG + " backups.cron já existia ('" + antes.cron + "') — mantido sem alteração")
    }
    app.save(s)

    const depois = {
      cron: String(app.settings().backups.cron || ''),
      cronMaxKeep: Number(app.settings().backups.cronMaxKeep || 0),
      s3Enabled: !!(app.settings().backups.s3 && app.settings().backups.s3.enabled),
    }
    console.log(TAG + ' settings.backups DEPOIS: ' + JSON.stringify(depois))
    console.log(
      TAG +
        ' retenção nativa FINAL: cronMaxKeep=' +
        depois.cronMaxKeep +
        " · cron='" +
        depois.cron +
        "'",
    )
  },
  (app) => {
    // Down: devolve cronMaxKeep ao default de fábrica desta versão (3).
    // O cron não é revertido aqui porque o valor anterior só fica no log
    // [R44-0167] ("settings.backups ANTES").
    try {
      const s = app.settings()
      s.backups.cronMaxKeep = 3
      app.save(s)
      console.log('[R44-0167] down: cronMaxKeep devolvido a 3 (default da versão)')
    } catch (err) {
      console.log('[R44-0167] down falhou: ' + (err && err.message ? err.message : String(err)))
    }
  },
)
