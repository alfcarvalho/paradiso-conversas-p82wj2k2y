// Desconto de irmãos no CRM — campos que guardam o cálculo por criança.
//
// A REGRA (manual homologado da escola, 08/09/2026, na base consolidada):
//
//   O desconto é PROGRESSIVO POR IDADE — o filho MAIS VELHO recebe o maior
//   percentual, porque a lógica da escola é a de que o irmão novo é o motivo
//   da matrícula. A tabela:
//
//     1 filho .......................... 0%
//     2 filhos .... 1º (mais velho) 10% | 2º  0%
//     3 filhos .... 1º 20% | 2º 10% | 3º  0%
//     4 filhos .... 1º 30% | 2º 20% | 3º 10% | 4º 0%
//     5 ou mais ... 1º 40% | 2º 30% | 3º 20% | 4º 10% | 5º 0%
//
//   Regras que acompanham e que NÃO podem ser ignoradas no cálculo:
//     - os percentuais SOMAM sobre o valor de tabela cheio (fundadora + irmão),
//       nunca em cascata ("desconto sobre desconto");
//     - os 5% de pontualidade incidem sobre a base JÁ reduzida;
//     - alimentação NÃO recebe desconto de irmão nem de fundadora;
//     - se restar apenas um filho ativo, o desconto de irmãos é EXTINTO.
//
// O CRM não cobra nada: ele mostra o percentual para a secretaria não fazer
// essa conta de cabeça no meio da conversa — e errar.

migrate(
  (app) => {
    const dc = app.findCollectionByNameOrId('deal_children')

    if (!dc.fields.getByName('sibling_position')) {
      // 1 = mais velho.
      dc.fields.add(new NumberField({ name: 'sibling_position', required: false, onlyInt: true }))
    }

    if (!dc.fields.getByName('sibling_discount_percent')) {
      dc.fields.add(
        new NumberField({
          name: 'sibling_discount_percent',
          required: false,
          onlyInt: true,
          min: 0,
          max: 80,
        }),
      )
    }

    app.save(dc)
    console.log('0047: deal_children ganhou sibling_position e sibling_discount_percent')

    // No negócio, o resumo: quantas crianças e qual o maior percentual.
    // Guardar aqui evita a tela recalcular a escada a cada abertura.
    const deals = app.findCollectionByNameOrId('deals')
    if (!deals.fields.getByName('sibling_children_count')) {
      deals.fields.add(
        new NumberField({ name: 'sibling_children_count', required: false, onlyInt: true, min: 0 }),
      )
    }
    if (!deals.fields.getByName('sibling_discount_max_percent')) {
      deals.fields.add(
        new NumberField({
          name: 'sibling_discount_max_percent',
          required: false,
          onlyInt: true,
          min: 0,
          max: 80,
        }),
      )
    }
    app.save(deals)
    console.log('0047: deals ganhou sibling_children_count e sibling_discount_max_percent')
  },
  (app) => {
    try {
      const dc = app.findCollectionByNameOrId('deal_children')
      if (dc.fields.getByName('sibling_position')) dc.fields.removeByName('sibling_position')
      if (dc.fields.getByName('sibling_discount_percent'))
        dc.fields.removeByName('sibling_discount_percent')
      app.save(dc)
    } catch (_) {}

    try {
      const deals = app.findCollectionByNameOrId('deals')
      if (deals.fields.getByName('sibling_children_count'))
        deals.fields.removeByName('sibling_children_count')
      if (deals.fields.getByName('sibling_discount_max_percent'))
        deals.fields.removeByName('sibling_discount_max_percent')
      app.save(deals)
    } catch (_) {}
  },
)
