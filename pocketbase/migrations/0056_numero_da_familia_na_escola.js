// O segundo número precisa dizer a que escola pertence.
//
// O PROBLEMA (visto no log de produção em 17/11 15:52)
// ---------------------------------------------------
// O webhook resolvia o time assim: procura em `whatsapp_settings` um registro
// cujo `phone_number_id` seja igual ao número que recebeu a mensagem. Só existia
// um registro, com o FIXO. Resultado no log, repetido:
//
//   "Webhook WhatsApp: ignorando mensagem — nenhum time com
//    phone_number_id=\"1521074787745979\"."
//
// Ou seja: a família escrevia para o celular, a mensagem chegava, era
// reconhecida como legítima (assinatura válida) e DESCARTADA por não se saber
// de que escola era. O número novo nunca ia funcionar no CRM assim.
//
// POR QUE NÃO CRIAR UMA SEGUNDA LINHA EM `whatsapp_settings`
// ---------------------------------------------------------
// O índice único `idx_whatsapp_settings_team` garante um registro por escola —
// e isso é bom: token, verify_token e demais ajustes são da escola, não do
// número. Duplicar o registro duplicaria a configuração.
//
// A SOLUÇÃO: um campo ao lado do primeiro, na MESMA linha.
// `phone_number_id` continua sendo o número principal (fixo, de campanha) e o
// novo `phone_number_id_familia` guarda o celular. O webhook passa a aceitar os
// dois e a resposta sai pelo número em que a família escreveu.

migrate(
  (app) => {
    const ws = app.findCollectionByNameOrId('whatsapp_settings')

    if (!ws.fields.getByName('phone_number_id_familia')) {
      ws.fields.add(new TextField({ name: 'phone_number_id_familia', required: false, max: 40 }))
    }

    app.save(ws)
    console.log('0056: whatsapp_settings ganhou phone_number_id_familia')

    // Preenche com o celular que a escola acabou de registrar (61 9888-0026).
    // Sem isso o campo fica vazio e o número continua sendo descartado até
    // alguém abrir a tela de Configurações e digitar.
    const CELULAR = '1521074787745979'
    try {
      const todos = app.findRecordsByFilter('whatsapp_settings', '', '-updated', 20, 0)
      let marcados = 0
      for (let i = 0; i < todos.length; i++) {
        if (!todos[i].getString('phone_number_id_familia')) {
          todos[i].set('phone_number_id_familia', CELULAR)
          app.save(todos[i])
          marcados++
        }
      }
      console.log('0056: ' + marcados + ' escola(s) com o celular configurado')
    } catch (err) {
      console.log('0056: nada a preencher — ' + err.message)
    }
  },
  (app) => {
    try {
      const ws = app.findCollectionByNameOrId('whatsapp_settings')
      if (ws.fields.getByName('phone_number_id_familia')) {
        ws.fields.removeByName('phone_number_id_familia')
      }
      app.save(ws)
    } catch (_) {}
  },
)
