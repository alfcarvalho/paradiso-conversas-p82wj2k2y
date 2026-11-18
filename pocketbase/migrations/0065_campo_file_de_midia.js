// 0064 adicionou os campos de whatsapp_media_files, mas o guard de tipos chegou
// tarde: o loop do "desejados" criou TUDO como TextField antes do FileField
// rodar — o campo file nasceu text e um FileField de mesmo nome é rejeitado.
// Esta migration dropa o campo file (a coleção está vazia, nada se perde) e o
// recria com o tipo certo, file maxSelect 1 / 20 MB.
migrate(
  (app) => {
    let media
    try {
      media = app.findCollectionByNameOrId('whatsapp_media_files')
    } catch (_) {
      console.log('0065: whatsapp_media_files não existe, nada a fazer')
      return
    }
    const f = media.fields.getByName('file')
    if (f && f.type === 'file') {
      console.log('0065: campo file já é do tipo file, nada a fazer')
      return
    }
    if (f) media.fields.removeByName('file')
    media.fields.add(
      new FileField({ name: 'file', maxSelect: 1, maxSize: 20971520, protected: false }),
    )
    app.save(media)
    console.log('0065: campo file recriado como FileField')
  },
  (app) => {
    // down: devolve o campo como text (estado que a 0064 deixou)
    try {
      const media = app.findCollectionByNameOrId('whatsapp_media_files')
      const f = media.fields.getByName('file')
      if (f && f.type === 'file') {
        media.fields.removeByName('file')
        media.fields.add(new TextField({ name: 'file' }))
        app.save(media)
      }
    } catch (_) {}
  },
)
