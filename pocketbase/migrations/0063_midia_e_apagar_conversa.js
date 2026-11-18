// MÍDIA NA CONVERSA + APAGAR CONVERSA SÓ DO NOSSO LADO.
//
// A escola quer mandar arquivo (imagem/PDF) e áudio para as famílias, receber
// áudio delas e apagar a conversa DO LADO DO CRM sem tocar no WhatsApp da
// família. Três movimentos:
//
//   1. whatsapp_conversations.deleted_at — soft delete. Nada é enviado à Meta;
//      a família continua vendo tudo no celular dela. Quando ela mandar nova
//      mensagem, o motor zera o campo e a conversa volta ao inbox.
//
//   2. Coleção whatsapp_media_files — guarda localmente a mídia que a
//      secretaria anexa no composer (imagem, PDF, áudio gravado) e a mídia que
//      chega da família (áudio baixado da Meta). A bolha do inbox aponta para
//      o arquivo. Sem o WhatsApp oficial ativo, a mídia fica só aqui (modo
//      simulador), com aviso claro na tela.

migrate(
  (app) => {
    const convs = app.findCollectionByNameOrId('whatsapp_conversations')
    if (!convs.fields.getByName('deleted_at')) {
      convs.fields.add(new DateField({ name: 'deleted_at', required: false }))
    }
    app.save(convs)

    let media
    try {
      media = app.findCollectionByNameOrId('whatsapp_media_files')
    } catch (_) {
      media = null
    }
    if (!media) {
      media = new Collection({
        name: 'whatsapp_media_files',
        type: 'base',
        listRule: '',
        viewRule: '',
        createRule: '',
        updateRule: '',
        deleteRule: '',
        fields: [
          new TextField({ name: 'team', required: true, max: 0 }),
          new TextField({ name: 'conversation', required: false, max: 0 }),
          new FileField({ name: 'file', required: false, maxSelect: 1, maxSize: 20971520 }),
          new TextField({ name: 'mime', required: false, max: 120 }),
          new TextField({ name: 'filename', required: false, max: 260 }),
          new TextField({ name: 'meta_media_id', required: false, max: 120 }),
          new TextField({ name: 'direction', required: false, max: 12 }),
        ],
      })
      app.save(media)
      console.log('0063: whatsapp_conversations.deleted_at + coleção whatsapp_media_files criadas')
    }
  },
  (app) => {
    try {
      const convs = app.findCollectionByNameOrId('whatsapp_conversations')
      if (convs.fields.getByName('deleted_at')) convs.fields.removeByName('deleted_at')
      app.save(convs)
    } catch (_) {}
    try {
      const media = app.findCollectionByNameOrId('whatsapp_media_files')
      app.delete(media)
    } catch (_) {}
  },
)
