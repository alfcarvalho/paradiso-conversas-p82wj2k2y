// 0071 — Coleção whatsapp_templates: respostas rápidas do inbox de WhatsApp.
//
// Criada sob demanda pelo Módulo 3 (parte 2): o composer do inbox lista os
// templates do time, o atalho "/" busca pelo campo `shortcut` e o modal
// "Gerenciar templates" mantém o CRUD. Idempotente: se a coleção já existe,
// a migration é no-op.
migrate(
  (app) => {
    if (app.hasTable('whatsapp_templates')) return
    const teamsId = app.findCollectionByNameOrId('teams').id
    const col = new Collection({
      name: 'whatsapp_templates',
      type: 'base',
      listRule: "@request.auth.id != '' && team.team_members_via_team.user ?= @request.auth.id",
      viewRule: "@request.auth.id != '' && team.team_members_via_team.user ?= @request.auth.id",
      createRule: "@request.auth.id != '' && team.team_members_via_team.user ?= @request.auth.id",
      updateRule: "@request.auth.id != '' && team.team_members_via_team.user ?= @request.auth.id",
      deleteRule: "@request.auth.id != '' && team.team_members_via_team.user ?= @request.auth.id",
      fields: [
        {
          name: 'team',
          type: 'relation',
          required: true,
          collectionId: teamsId,
          cascadeDelete: true,
          maxSelect: 1,
        },
        { name: 'title', type: 'text', required: true },
        { name: 'body', type: 'text', required: true },
        { name: 'shortcut', type: 'text' },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE INDEX idx_wtpl_team ON whatsapp_templates (team)'],
    })
    app.save(col)
  },
  (app) => {
    if (app.hasTable('whatsapp_templates')) {
      app.delete(app.findCollectionByNameOrId('whatsapp_templates'))
    }
  },
)
