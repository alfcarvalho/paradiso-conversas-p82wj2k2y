// Setor responsável na conversa + várias crianças por família.
//
// DUAS NECESSIDADES REAIS DA ESCOLA (13/11):
//
// 1. TRANSFERIR ENTRE SETORES. A secretaria precisa passar a conversa para o
//    FINANCEIRO (boleto, parcela, negociação) — e o financeiro devolver para a
//    secretaria. Antes a conversa só sabia o texto de `handoff_reason`; não
//    havia campo dizendo de quem é a conversa agora, então a fila do setor não
//    existia e ninguém sabia o que era seu.
//
// 2. VÁRIAS CRIANÇAS NA MESMA FAMÍLIA. O cadastro só guardava UMA criança
//    (deals.child_name/child_dob/grade/shift). Casal com 2, 3, 4 ou 5 filhos
//    obrigava a criar cadastros repetidos para o mesmo telefone — e aí o
//    desconto de irmãos (que é progressivo, do mais velho para o mais novo)
//    não tinha como ser calculado. A coleção `deal_children` resolve, com o
//    limite de 5 fiscalizado na tela.

migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 1. Setor e responsável na conversa
    // ------------------------------------------------------------------
    const conv = app.findCollectionByNameOrId('whatsapp_conversations')

    if (!conv.fields.getByName('assigned_sector')) {
      conv.fields.add(
        new SelectField({
          name: 'assigned_sector',
          required: false,
          maxSelect: 1,
          values: ['secretaria', 'financeiro', 'coordenacao', 'direcao'],
        }),
      )
    }

    if (!conv.fields.getByName('assigned_to')) {
      conv.fields.add(
        new RelationField({
          name: 'assigned_to',
          required: false,
          maxSelect: 1,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
        }),
      )
    }

    app.save(conv)
    console.log('0037: conversa ganhou assigned_sector e assigned_to')

    // ------------------------------------------------------------------
    // 2. Crianças da família (até 5 por casal)
    // ------------------------------------------------------------------
    if (!app.hasTable('deal_children')) {
      const col = new Collection({
        name: 'deal_children',
        type: 'base',
        listRule: '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id',
        viewRule: '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id',
        createRule: '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id',
        updateRule: '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id',
        deleteRule: '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id',
        fields: [
          {
            name: 'team',
            type: 'relation',
            required: true,
            maxSelect: 1,
            collectionId: app.findCollectionByNameOrId('teams').id,
            cascadeDelete: true,
          },
          {
            name: 'deal',
            type: 'relation',
            required: true,
            maxSelect: 1,
            collectionId: app.findCollectionByNameOrId('deals').id,
            cascadeDelete: true,
          },
          { name: 'full_name', type: 'text', required: true },
          { name: 'grade', type: 'text' },
          { name: 'shift', type: 'text' },
          { name: 'birth_date', type: 'date' },
          { name: 'notes', type: 'text' },
          { name: 'position', type: 'number', onlyInt: true, min: 1, max: 5 },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_deal_children_deal ON deal_children (deal)',
          'CREATE INDEX idx_deal_children_team ON deal_children (team)',
        ],
      })
      app.save(col)
      console.log('0037: coleção deal_children criada')
    }
  },
  (app) => {
    try {
      const conv = app.findCollectionByNameOrId('whatsapp_conversations')
      if (conv.fields.getByName('assigned_sector')) conv.fields.removeByName('assigned_sector')
      if (conv.fields.getByName('assigned_to')) conv.fields.removeByName('assigned_to')
      app.save(conv)
    } catch (_) {}

    try {
      app.delete(app.findCollectionByNameOrId('deal_children'))
    } catch (_) {}
  },
)
