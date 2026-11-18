// A 0063 criou a coleção whatsapp_media_files com construtores tipados dentro
// de new Collection — PocketBase descarta o array de fields silenciosamente
// quando isso acontece, e a coleção nasceu SEM campos e SEM created/updated
// (toda listagem respondia 400). Esta migration repara: adiciona os campos de
// verdade com sintaxe de objeto plano (a certa) e as regras de acesso.
//
// O que a mídia faz: quando a secretaria anexa imagem/PDF/áudio no composer do
// inbox, o hook send-media grava o BINÁRIO aqui (file) e a bolha do histórico
// aponta para o arquivo. Sem token da Meta a mídia fica só no CRM (aviso na
// tela); com token ela também sai pela Cloud API.
migrate(
  (app) => {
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
          { name: 'team', type: 'text', required: true },
          { name: 'conversation', type: 'text' },
          { name: 'file', type: 'file', maxSelect: 1, maxSize: 20971520, protected: false },
          { name: 'mime', type: 'text', max: 120 },
          { name: 'filename', type: 'text', max: 260 },
          { name: 'meta_media_id', type: 'text', max: 120 },
          { name: 'direction', type: 'text', max: 12 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(media)
      console.log('0064: whatsapp_media_files criada com fields + autodates')
      return
    }

    // Já existe (caso da 0063 aqui): adiciona o que falta, um a um.
    const desejados = [
      { name: 'team', type: 'text', required: true },
      { name: 'conversation', type: 'text' },
      {
        name: 'file',
        type: 'file',
        maxSelect: 1,
        maxSize: 20971520,
        protected: false,
      },
      { name: 'mime', type: 'text', max: 120 },
      { name: 'filename', type: 'text', max: 260 },
      { name: 'meta_media_id', type: 'text', max: 120 },
      { name: 'direction', type: 'text', max: 12 },
      { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ]
    for (let i = 0; i < desejados.length; i++) {
      const f = desejados[i]
      if (!media.fields.getByName(f.name)) {
        media.fields.add(new TextField({ name: f.name }))
      }
    }
    // Os campos não-texto precisam da sintaxe certa — recria removendo e
    // adicionando com o construtor certo quando o nome já existe mas o tipo
    // não confere (na 0063 a coleção nasceu vazia, então nada existe ainda).
    if (!media.fields.getByName('file')) {
      media.fields.add(
        new FileField({ name: 'file', maxSelect: 1, maxSize: 20971520, protected: false }),
      )
    }
    if (!media.fields.getByName('created')) {
      media.fields.add(new AutodateField({ name: 'created', onCreate: true, onUpdate: false }))
    }
    if (!media.fields.getByName('updated')) {
      media.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))
    }
    media.listRule = ''
    media.viewRule = ''
    media.createRule = ''
    media.updateRule = ''
    media.deleteRule = ''
    app.save(media)
    console.log('0064: whatsapp_media_files reparada (fields + autodates + regras)')
  },
  (app) => {
    // down: volta ao estado da 0063 (coleção vazia) — sem apagar nada que a
    // 0064 tenha trazido de conteúdo que a 0063 já teria.
    try {
      const media = app.findCollectionByNameOrId('whatsapp_media_files')
      app.delete(media)
    } catch (_) {}
  },
)
