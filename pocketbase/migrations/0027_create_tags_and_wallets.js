// Etiquetas e Carteiras de contatos — espelha o modelo do RD Station Conversas.
//
//  - tags:     etiqueta com nome, descrição e cor (paleta fixa)
//  - wallets:  carteira com responsável, funcionários, código e expediente
//  - deals:    ganha `tags` (várias) e `wallet` (uma), como no RD
//
// A contagem de "Clientes" é denormalizada em clients_count e recalculada pelo
// endpoint /backend/v1/contacts/recount.

const PALETA = {
  laranja: '#F97316',
  vermelho: '#EF4444',
  amarelo: '#EAB308',
  verde: '#22C55E',
  azul_claro: '#38BDF8',
  azul: '#2563EB',
  roxo: '#8B5CF6',
  rosa: '#EC4899',
  cinza: '#64748B',
}

// Etiquetas reais (nome exato como está na base da escola)
const ETIQUETAS = [
  ['leads', PALETA.roxo],
  ['pais matriculados', PALETA.roxo],
  ['mães', PALETA.rosa],
  ['pais', PALETA.azul],
  ['responsáveis financeiros', PALETA.verde],
  ['visitas realizadas', PALETA.amarelo],
  ['agendamentos', PALETA.amarelo],
  ['em negociação', PALETA.laranja],
  ['aguardando retorno', PALETA.amarelo],
  ['aguardando documentação', PALETA.amarelo],
  ['pais pex', PALETA.cinza],
  ['bolsistas', PALETA.cinza],
  ['regular', PALETA.azul],
  ['estendido', PALETA.azul],
  ['semi-integral', PALETA.azul],
  ['integral', PALETA.azul],
  ['vespertino', PALETA.azul],
  ['infantil 1 (matutino)', PALETA.azul_claro],
  ['infantil 2-a (matutino)', PALETA.azul_claro],
  ['infantil 2-b (vespertino)', PALETA.azul_claro],
  ['infantil 2-c (vespertino)', PALETA.azul_claro],
  ['infantil 3-a (matutino)', PALETA.azul_claro],
  ['infantil 3-b (matutino)', PALETA.azul_claro],
  ['infantil 3-c (vespertino)', PALETA.azul_claro],
  ['infantil 4-a (matutino)', PALETA.azul_claro],
  ['infantil 4-b (matutino)', PALETA.azul_claro],
  ['infantil 4-c (vespertino)', PALETA.azul_claro],
  ['infantil 5 (matutino)', PALETA.azul_claro],
  ['infantil 5 (vespertino)', PALETA.azul_claro],
  ['1º ano (matutino)', PALETA.azul_claro],
  ['1º ano (vespertino)', PALETA.azul_claro],
  ['2º ano (matutino)', PALETA.azul_claro],
  ['família fundadora a', PALETA.laranja],
  ['família fundadora b', PALETA.laranja],
  ['família fundadora c', PALETA.laranja],
  ['colaboradores', PALETA.vermelho],
  ['direção', PALETA.vermelho],
  ['curriculos', PALETA.rosa],
  ['tutorias', PALETA.rosa],
  ['colônia de férias', PALETA.azul],
  ['ballet', PALETA.roxo],
  ['fornecedores', PALETA.cinza],
  ['matrículas 2026', PALETA.verde],
]

const CARTEIRAS = [
  { name: 'Pais matriculados', responsible: 'ESCOLA PARADISO', code: '1' },
  { name: 'LEADS', responsible: 'ESCOLA PARADISO', code: '2' },
  { name: 'MATRÍCULAS 2026', responsible: 'Ranny', code: '3' },
  { name: 'Fornecedores', responsible: 'ESCOLA PARADISO', code: '4' },
  { name: 'Currículos', responsible: 'ESCOLA PARADISO', code: '5' },
  { name: 'Colaboradores', responsible: 'Ranny', code: '6' },
  { name: 'Ballet', responsible: 'ESCOLA PARADISO', code: '7' },
]

migrate(
  (app) => {
    const teamsId = app.findCollectionByNameOrId('teams').id

    if (!app.hasTable('tags')) {
      const tags = new Collection({
        name: 'tags',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'team',
            type: 'relation',
            required: true,
            collectionId: teamsId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'name', type: 'text', required: true },
          { name: 'description', type: 'text' },
          { name: 'color', type: 'text' },
          { name: 'created_by_name', type: 'text' },
          { name: 'updated_by_name', type: 'text' },
          { name: 'clients_count', type: 'number', onlyInt: true, min: 0 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_tags_team_name ON tags (team, name)'],
      })
      app.save(tags)
    }

    if (!app.hasTable('wallets')) {
      const wallets = new Collection({
        name: 'wallets',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'team',
            type: 'relation',
            required: true,
            collectionId: teamsId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'name', type: 'text', required: true },
          { name: 'responsible', type: 'text' },
          { name: 'employees', type: 'text' },
          { name: 'code', type: 'text' },
          { name: 'business_hours', type: 'json', maxSize: 20000 },
          { name: 'waiting_queue', type: 'number', onlyInt: true, min: 0 },
          { name: 'clients_count', type: 'number', onlyInt: true, min: 0 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_wallets_team_name ON wallets (team, name)'],
      })
      app.save(wallets)
    }

    const deals = app.findCollectionByNameOrId('deals')
    const tagsId = app.findCollectionByNameOrId('tags').id
    const walletsId = app.findCollectionByNameOrId('wallets').id

    if (!deals.fields.getByName('tags')) {
      deals.fields.add(
        new RelationField({
          name: 'tags',
          collectionId: tagsId,
          maxSelect: 50,
          cascadeDelete: false,
        }),
      )
    }

    if (!deals.fields.getByName('wallet')) {
      deals.fields.add(
        new RelationField({
          name: 'wallet',
          collectionId: walletsId,
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
    }

    deals.indexes = [...(deals.indexes || []), 'CREATE INDEX idx_deals_wallet ON deals (wallet)']
    app.save(deals)

    let teamId = ''
    try {
      const t = app.findRecordsByFilter('teams', '', '', 1, 0)
      if (t.length > 0) teamId = t[0].id
    } catch (_) {}
    if (!teamId) return

    for (let i = 0; i < ETIQUETAS.length; i++) {
      const nome = ETIQUETAS[i][0]
      const cor = ETIQUETAS[i][1]
      try {
        const existe = app.findRecordsByFilter('tags', 'team = {:t} && name = {:n}', '', 1, 0, {
          t: teamId,
          n: nome,
        })
        if (existe.length > 0) continue
        const rec = new Record(app.findCollectionByNameOrId('tags'))
        rec.set('team', teamId)
        rec.set('name', nome)
        rec.set('color', cor)
        rec.set('created_by_name', 'Importação RD Station')
        rec.set('updated_by_name', 'Importação RD Station')
        rec.set('clients_count', 0)
        app.save(rec)
      } catch (e) {
        console.log('seed tag falhou: ' + nome + ' — ' + e.message)
      }
    }

    for (let i = 0; i < CARTEIRAS.length; i++) {
      const w = CARTEIRAS[i]
      try {
        const existe = app.findRecordsByFilter('wallets', 'team = {:t} && name = {:n}', '', 1, 0, {
          t: teamId,
          n: w.name,
        })
        if (existe.length > 0) continue
        const rec = new Record(app.findCollectionByNameOrId('wallets'))
        rec.set('team', teamId)
        rec.set('name', w.name)
        rec.set('responsible', w.responsible)
        rec.set('code', w.code)
        rec.set('employees', '')
        rec.set('waiting_queue', 0)
        rec.set('clients_count', 0)
        rec.set('business_hours', {
          segunda: { enabled: true, open: '00:00', close: '23:59', all_day: true },
          terca: { enabled: true, open: '00:00', close: '23:59', all_day: true },
          quarta: { enabled: true, open: '00:00', close: '23:59', all_day: true },
          quinta: { enabled: true, open: '00:00', close: '23:59', all_day: true },
          sexta: { enabled: true, open: '00:00', close: '23:59', all_day: true },
          sabado: { enabled: false, open: '00:00', close: '23:59', all_day: false },
          domingo: { enabled: false, open: '00:00', close: '23:59', all_day: false },
        })
        app.save(rec)
      } catch (e) {
        console.log('seed carteira falhou: ' + w.name + ' — ' + e.message)
      }
    }

    console.log(
      '0027: ' + ETIQUETAS.length + ' etiquetas e ' + CARTEIRAS.length + ' carteiras garantidas',
    )
  },
  (app) => {
    try {
      const deals = app.findCollectionByNameOrId('deals')
      if (deals.fields.getByName('tags')) deals.fields.removeByName('tags')
      if (deals.fields.getByName('wallet')) deals.fields.removeByName('wallet')
      app.save(deals)
    } catch (_) {}

    try {
      app.delete(app.findCollectionByNameOrId('wallets'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('tags'))
    } catch (_) {}
  },
)
