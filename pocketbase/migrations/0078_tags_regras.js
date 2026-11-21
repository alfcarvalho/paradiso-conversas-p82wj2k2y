/// <reference path="../pb_data/types.d.ts" />

// 0078 — Mecanismo de regras de tags automáticas.
//
// O QUE FAZ
// ---------
// 1. Cria a coleção `tags_regras` (toggle liga/desliga POR TIME por regra):
//    team (relation → teams), regra (chave da regra), ativa (bool).
//    `team` é RELATION (como em whatsapp_templates/0071) porque as regras de
//    acesso usam o "via" `team.team_members_via_team.user` — que só existe
//    sobre campo de relação. Leitura para membros do time; escrita só admin.
// 2. Semeia, para cada time, TODAS as chaves de regra como LIGADAS (só cria a
//    que ainda não existe — idempotente).
// 3. Cria as tags de turno que faltam no time: "Matutino" e "Vespertino"
//    ("Integral" já existe como "integral" importada do RD; o cálculo casa por
//    nome em minúsculas, então usa a existente).
//
// IDEMPOTENTE: no-op em banco vazio; nunca apaga nem renomeia tags (mesclagens
// são da 0076). NÃO toca em crons, agente, automations_enabled nem conversas.

migrate(
  (app) => {
    // ---------- 1. Coleção tags_regras ----------
    let regrasCol = null
    try {
      regrasCol = app.findCollectionByNameOrId('tags_regras')
    } catch (_) {
      const teamsId = app.findCollectionByNameOrId('teams').id
      regrasCol = new Collection({
        name: 'tags_regras',
        type: 'base',
        listRule: '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id',
        viewRule: '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id',
        createRule:
          '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id && team.team_members_via_team.role ?= "admin"',
        updateRule:
          '@request.auth.id != "" && team.team_members_via_team.user ?= @request.auth.id && team.team_members_via_team.role ?= "admin"',
        deleteRule: null,
        fields: [
          {
            name: 'team',
            type: 'relation',
            required: true,
            collectionId: teamsId,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'regra', type: 'text', required: true, max: 64 },
          { name: 'ativa', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_tags_regras_team_regra ON tags_regras (team, regra)'],
      })
      app.save(regrasCol)
    }

    const CHAVES = [
      'matriculada',
      'lead_novo',
      'ex_aluno',
      'rematricula',
      'anuncio',
      'indicacao',
      'turno_matutino',
      'turno_vespertino',
      'turno_integral',
      'turma',
    ]
    const NOMES_TURNO = [
      ['Matutino', '#0EA5E9'],
      ['Vespertino', '#F59E0B'],
    ]

    const times = app.findRecordsByFilter('teams', '', '', 500, 0)
    let regrasCriadas = 0
    let tagsCriadas = 0

    for (let i = 0; i < times.length; i++) {
      const teamId = times[i].id

      // ---------- 2. Regras do time (todas LIGADAS quando faltam) ----------
      const existentes = app.findRecordsByFilter('tags_regras', 'team = {:t}', '', 500, 0, {
        t: teamId,
      })
      const jaTem = new Set()
      for (let r = 0; r < existentes.length; r++) jaTem.add(existentes[r].getString('regra'))
      for (let c = 0; c < CHAVES.length; c++) {
        const chave = CHAVES[c]
        if (jaTem.has(chave)) continue
        const rec = new Record(regrasCol)
        rec.set('team', teamId)
        rec.set('regra', chave)
        rec.set('ativa', true)
        app.save(rec)
        regrasCriadas++
      }

      // ---------- 3. Tags de turno que faltam (case-insensitive) ----------
      const tagsDoTime = app.findRecordsByFilter('tags', 'team = {:t}', '', 500, 0, { t: teamId })
      const nomesLower = new Set()
      for (let t = 0; t < tagsDoTime.length; t++) {
        nomesLower.add((tagsDoTime[t].getString('name') || '').toLowerCase())
      }
      for (let n = 0; n < NOMES_TURNO.length; n++) {
        const nome = NOMES_TURNO[n][0]
        const cor = NOMES_TURNO[n][1]
        if (nomesLower.has(nome.toLowerCase())) continue
        const rec = new Record(app.findCollectionByNameOrId('tags'))
        rec.set('team', teamId)
        rec.set('name', nome)
        rec.set('color', cor)
        rec.set('created_by_name', 'Automática')
        rec.set('updated_by_name', 'Automática')
        rec.set('clients_count', 0)
        app.save(rec)
        tagsCriadas++
      }
    }

    console.log(
      '0078: ' + regrasCriadas + ' regras semeadas, ' + tagsCriadas + ' tags de turno criadas',
    )
  },
  (app) => {
    // Rollback: remove só a coleção criada (as seeds permanecem — inofensivas).
    try {
      const c = app.findCollectionByNameOrId('tags_regras')
      app.delete(c)
    } catch (_) {
      // coleção não existe: nada a desfazer
    }
  },
)
