/// <reference path="../pb_data/types.d.ts" />

/**
 * Aponta o WhatsApp do CRM para o numero real da escola.
 *
 * Numero: +55 61 3199-9680 (fixo)
 * Phone Number ID: 1486911287828970
 * Conta WhatsApp (WABA): verificado no WhatsApp Manager como "Escola Paradiso"
 *
 * O webhook de producao ja aponta para este Phone Number ID, entao basta
 * configurar o registro de whatsapp_settings do time real.
 */
migrate(
  (app) => {
    const TEAM_ID = '3oa9s5vp8qv4wsu'
    const PNID = '1486911287828970'
    const VERIFY = 'nexo_whatsapp_token_2026'

    const teams = app.findCollectionByNameOrId('teams')
    const settings = app.findCollectionByNameOrId('whatsapp_settings')

    let team
    try {
      team = app.findRecordById(teams, TEAM_ID)
    } catch (_) {
      // time real nao existe nesta base (ex.: banco restaurado)
      const found = app.findRecordsByFilter('teams', '', '', 1, 0)
      if (found.length === 0) return
      team = found[0]
    }

    let record
    try {
      record = app.findFirstRecordByData('whatsapp_settings', 'team', team.id)
    } catch (_) {
      record = new Record(settings)
      record.set('team', team.id)
    }

    record.set('phone_number_id', PNID)
    record.set('verify_token', VERIFY)
    record.set('business_account_id', '')
    record.set('is_active', true)
    app.save(record)
  },
  (app) => {
    try {
      const record = app.findFirstRecordByData(
        'whatsapp_settings',
        'phone_number_id',
        '1486911287828970',
      )
      app.delete(record)
    } catch (_) {}
  },
)
