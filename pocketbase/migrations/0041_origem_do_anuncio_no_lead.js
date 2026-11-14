// Origem do anúncio Click-to-WhatsApp no lead.
//
// O PROBLEMA (14/11): a Meta manda, em toda mensagem que veio de anúncio, um
// bloco `referral` com qual anúncio trouxe a pessoa (`source_id`, `headline`,
// `source_url`, `ctwa_clid`). O webhook ignorava o bloco e o motor gravava
// `origin = 'outro'` fixo. Resultado: todo lead de anúncio entrava como
// "Outro", não dava para dizer quantos leads um anúncio trouxe, nem comparar
// anúncio A com B. E sem guardar o `ctwa_clid`, nenhuma conversão pode ser
// devolvida à Meta — o Gerenciador otimiza sem saber o que virou matrícula.
//
// DECISÃO DO ALFREDO (14/11): criar a origem `anuncio_meta` separada de
// `redes_sociais`, porque tráfego pago e Instagram orgânico se medem
// diferente e misturar os dois inutiliza a conta de mídia.
//
// Guardo também o `ctwa_clid`. Ele não faz nada sozinho — é o pré-requisito
// para ligar a Conversions API depois. Guardar agora evita perder o histórico
// que já passou.

migrate(
  (app) => {
    const deals = app.findCollectionByNameOrId('deals')

    // 1. Nova origem no select existente.
    const origin = deals.fields.getByName('origin')
    if (origin) {
      const valores = origin.values || []
      if (valores.indexOf('anuncio_meta') === -1) {
        origin.values = valores.concat(['anuncio_meta'])
        app.save(deals)
        console.log('0041: deals.origin passou a aceitar "anuncio_meta"')
      }
    }

    // 2. Campos que descrevem o anúncio de origem.
    if (!deals.fields.getByName('ad_id')) {
      deals.fields.add(new TextField({ name: 'ad_id', required: false }))
    }
    if (!deals.fields.getByName('ad_headline')) {
      deals.fields.add(new TextField({ name: 'ad_headline', required: false }))
    }
    if (!deals.fields.getByName('ad_source_url')) {
      deals.fields.add(new TextField({ name: 'ad_source_url', required: false }))
    }
    if (!deals.fields.getByName('ctwa_clid')) {
      deals.fields.add(new TextField({ name: 'ctwa_clid', required: false }))
    }
    app.save(deals)
    console.log('0041: deals ganhou ad_id, ad_headline, ad_source_url e ctwa_clid')

    // 3. Mesmos campos na conversa, para o anúncio ficar visível mesmo antes
    //    de existir negócio (lead ainda não criado).
    const conv = app.findCollectionByNameOrId('whatsapp_conversations')
    if (!conv.fields.getByName('ad_id')) {
      conv.fields.add(new TextField({ name: 'ad_id', required: false }))
    }
    if (!conv.fields.getByName('ad_headline')) {
      conv.fields.add(new TextField({ name: 'ad_headline', required: false }))
    }
    if (!conv.fields.getByName('ctwa_clid')) {
      conv.fields.add(new TextField({ name: 'ctwa_clid', required: false }))
    }
    app.save(conv)
    console.log('0041: whatsapp_conversations ganhou ad_id, ad_headline e ctwa_clid')

    // 4. Índice para responder "quantos leads o anúncio X trouxe".
    try {
      const indices = deals.indexes || []
      const jaTem = indices.some((i) => String(i).indexOf('idx_deals_ad_id') !== -1)
      if (!jaTem) {
        deals.indexes = indices.concat(['CREATE INDEX idx_deals_ad_id ON deals (ad_id)'])
        app.save(deals)
      }
    } catch (errIdx) {
      console.log('0041: índice ad_id falhou: ' + errIdx.message)
    }
  },
  (app) => {
    // Para trás: os campos podem ficar (não atrapalham), mas a origem nova
    // precisa sair do select, senão o banco fica com um valor que não existe
    // em nenhuma tela. Não apago dado de lead: só a opção.
    try {
      const deals = app.findCollectionByNameOrId('deals')
      const origin = deals.fields.getByName('origin')
      if (origin) {
        origin.values = (origin.values || []).filter((v) => v !== 'anuncio_meta')
        app.save(deals)
      }
    } catch (_) {}
  },
)
