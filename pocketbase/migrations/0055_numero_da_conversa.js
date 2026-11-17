// Dois números de WhatsApp na mesma escola — cada conversa sabe por qual chegou.
//
// POR QUE
// -------
// A escola tem dois números oficiais:
//   • CELULAR  61 9888-0026 — é o número que a FAMÍLIA vê. Responde família,
//     manda aviso de visita, follow-up de pós-visita.
//   • FIXO     61 3199-9680 — é o número de CAMPANHA. Dispara para quem está
//     fora da escola (lista comprada, base histórica, anúncio).
//
// Até aqui, `WHATSAPP_PHONE_NUMBER_ID` era uma credencial única no servidor e
// TODO envio saía por ela. Não havia como a resposta de uma família sair pelo
// número em que ela escreveu: uma família que mandasse mensagem para o celular
// seria respondida pelo fixo. A Meta permite isso (tudo é a mesma conta
// WhatsApp), mas a família recebe resposta de um número em que nunca falou —
// e o WhatsApp mostra dois contatos diferentes para a mesma escola.
//
// O QUE ESTA MIGRATION FAZ
// ------------------------
// Guarda em cada conversa o `phone_number_id` que a recebeu, para que a
// resposta saia SEMPRE pelo mesmo número. O webhook já conhece esse valor em
// `value.metadata.phone_number_id` e passa a gravá-lo.
//
// As conversas existentes foram todas recebidas pelo fixo — ele era o único
// número conectado até 17/11/2026 —, então o preenchimento retroativo usa o
// fixo. Isso não inventa dado: reflete o que aconteceu de fato.

migrate(
  (app) => {
    const convs = app.findCollectionByNameOrId('whatsapp_conversations')

    if (!convs.fields.getByName('phone_number_id')) {
      convs.fields.add(new TextField({ name: 'phone_number_id', required: false, max: 40 }))
    }

    app.save(convs)
    console.log('0055: whatsapp_conversations ganhou phone_number_id')

    // Preenchimento retroativo: até 17/11 só o fixo recebia.
    const FIXO = '1486911287828970'
    let atualizadas = 0
    try {
      const todas = app.findRecordsByFilter(
        'whatsapp_conversations',
        "phone_number_id = ''",
        '',
        2000,
        0,
      )
      for (let i = 0; i < todas.length; i++) {
        todas[i].set('phone_number_id', FIXO)
        app.save(todas[i])
        atualizadas++
      }
    } catch (err) {
      // Coleção vazia ou filtro sem resultado não pode derrubar a migration.
      console.log('0055: nada a preencher — ' + err.message)
    }
    console.log('0055: ' + atualizadas + ' conversa(s) marcada(s) como recebida(s) no fixo')

    // ------------------------------------------------------------------
    // TRAVA DE DUPLICIDADE DO WEBHOOK
    //
    // A Meta reenvia o mesmo evento até 7 dias quando o endpoint não responde
    // 200, e avisa na documentação que os reenvios GERAM DUPLICATA. Como o
    // webhook ficou recusando tudo entre 14/11 e 17/11, a fila acumulada está
    // sendo entregue agora: sem esta trava, cada família receberia a mesma
    // resposta duas ou três vezes, e cada mensagem custa dinheiro.
    //
    // A chave é o id da mensagem da Meta (`wamid...`), que é estável entre
    // reenvios. Índice único: a segunda tentativa falha na gravação e o
    // webhook a descarta sem processar.
    // ------------------------------------------------------------------
    try {
      app.findCollectionByNameOrId('whatsapp_webhook_seen')
      console.log('0055: whatsapp_webhook_seen já existe')
    } catch (_) {
      const seen = new Collection({
        name: 'whatsapp_webhook_seen',
        type: 'base',
        // Nenhuma regra: só o servidor escreve e lê. Sem API pública.
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
      })
      seen.fields.add(new TextField({ name: 'msg_id', required: true, max: 200 }))
      seen.fields.add(new TextField({ name: 'team', required: false, max: 40 }))
      seen.fields.add(new TextField({ name: 'tipo', required: false, max: 30 }))
      seen.indexes = ['CREATE UNIQUE INDEX idx_webhook_seen_msg ON whatsapp_webhook_seen (msg_id)']
      app.save(seen)
      console.log('0055: criada whatsapp_webhook_seen (índice único em msg_id)')
    }
  },
  (app) => {
    try {
      const convs = app.findCollectionByNameOrId('whatsapp_conversations')
      if (convs.fields.getByName('phone_number_id')) convs.fields.removeByName('phone_number_id')
      app.save(convs)
    } catch (_) {}
  },
)
