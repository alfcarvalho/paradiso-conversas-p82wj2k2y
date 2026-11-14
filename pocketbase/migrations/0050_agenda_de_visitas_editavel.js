// Agenda de visitas EDITÁVEL pela secretaria.
//
// PEDIDO DO ALFREDO (14/11/2026): "a regra do horário é fixa, mas construa um
// caminho onde a funcionária do comercial consiga alterar se necessário,
// bloquear a agenda".
//
// Ou seja: a grade semanal vira DADO, não constante de código. A secretaria
// muda o horário de um dia e a página pública passa a mostrar o novo horário
// na próxima vez que alguém abrir — sem publicar versão nova, sem chamar
// programador.
//
// DUAS COLEÇÕES
// -------------
// visit_schedule  → a grade semanal: um registro por dia da semana (0=domingo
//                   a 6=sábado), com a lista de horários daquele dia.
//                   Sem registro para um dia = vale a grade padrão da escola.
//                   Lista VAZIA = dia fechado (foi assim que a secretaria
//                   fecha um dia inteiro da semana).
//
// visit_blocks    → bloqueios pontuais: uma data (e opcionalmente uma hora)
//                   em que NÃO há visita. Feriado, reunião de professores,
//                   formação, obra. `hour` vazio bloqueia o dia inteiro.
//                   Bloqueio não apaga a grade: ao passar da data, o horário
//                   volta sozinho.
//
// POR QUE BLOQUEIO É SEPARADO DA GRADE
// ------------------------------------
// Se bloqueio fosse "apagar horário da grade", a secretaria teria de lembrar
// de recolocar depois. Bloqueio por data é reversível e tem motivo registrado —
// dá para ver por que aquele dia não tinha visita.
//
// QUEM PODE EDITAR
// ----------------
// Qualquer pessoa do time da escola, pelo CRM (as regras exigem vínculo com o
// time). A tela fica na área de CRM, que a direção, a secretaria e a
// coordenação já acessam. Quem editou fica registrado em `updated_by` e no
// motivo do bloqueio, para não existir alteração anônima.

migrate(
  (app) => {
    const teamsId = app.findCollectionByNameOrId('teams').id

    // ------------------------------------------------------------------
    // 1. Grade semanal
    // ------------------------------------------------------------------
    if (!app.hasTable('visit_schedule')) {
      const grade = new Collection({
        name: 'visit_schedule',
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
            collectionId: teamsId,
            cascadeDelete: true,
          },
          // 0 = domingo … 6 = sábado (mesma convenção do JavaScript, para não
          // precisar converter em lugar nenhum)
          { name: 'weekday', type: 'number', required: true, onlyInt: true, min: 0, max: 6 },
          // Lista de horários em JSON: '["08:15","09:15"]'. Texto e não `json`
          // evita diferença de tipo entre o runtime do hook e o painel.
          { name: 'hours', type: 'text' },
          { name: 'updated_by', type: 'relation', maxSelect: 1, collectionId: '_pb_users_auth_' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_visit_schedule_team_day ON visit_schedule (team, weekday)',
        ],
      })
      app.save(grade)
      console.log('0050: coleção visit_schedule criada')
    }

    // ------------------------------------------------------------------
    // 2. Bloqueios pontuais
    // ------------------------------------------------------------------
    if (!app.hasTable('visit_blocks')) {
      const blocks = new Collection({
        name: 'visit_blocks',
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
            collectionId: teamsId,
            cascadeDelete: true,
          },
          { name: 'date', type: 'date', required: true },
          // vazio = dia inteiro bloqueado
          { name: 'hour', type: 'text' },
          { name: 'reason', type: 'text', required: true },
          { name: 'created_by', type: 'relation', maxSelect: 1, collectionId: '_pb_users_auth_' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_visit_blocks_team_date ON visit_blocks (team, date)',
          'CREATE UNIQUE INDEX idx_visit_blocks_unico ON visit_blocks (team, date, hour)',
        ],
      })
      app.save(blocks)
      console.log('0050: coleção visit_blocks criada')
    }
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('visit_blocks'))
    } catch (_) {}
    try {
      app.delete(app.findCollectionByNameOrId('visit_schedule'))
    } catch (_) {}
  },
)
