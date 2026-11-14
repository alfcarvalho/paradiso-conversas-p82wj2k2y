// Link público da escola + campo de origem do formulário.
//
// POR QUE
// -------
// O formulário de pré-matrícula é divulgado por link (WhatsApp, Instagram,
// site). Um endereço com o id técnico do time (/pre-matricula/3oa9s5vp8qv4wsu)
// não dá para ditar no telefone nem imprimir num cartão.
//
// `public_slug` é o apelido curto e estável da escola no link público:
//   /pre-matricula/paradiso
//
// Ele NÃO é credencial: só serve para a página saber qual escola apresentar.
// A gravação continua validada no backend (hook public_pre_matricula.js).
//
// Este campo também deixa a porta aberta para a escola ter mais de uma unidade
// no futuro, cada uma com seu link, sem mexer no código.

migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId('teams')

    if (!teams.fields.getByName('public_slug')) {
      teams.fields.add(
        new TextField({
          name: 'public_slug',
          required: false,
          min: 0,
          max: 60,
        }),
      )
      app.save(teams)
      console.log('0044: teams ganhou public_slug')
    }

    // Índice único: dois times com o mesmo link público quebrariam o formulário.
    try {
      const idx = teams.indexes || []
      const jaTem = idx.some((i) => String(i).indexOf('idx_teams_public_slug') !== -1)
      if (!jaTem) {
        teams.indexes = idx.concat([
          'CREATE UNIQUE INDEX idx_teams_public_slug ON teams (public_slug) WHERE public_slug != ""',
        ])
        app.save(teams)
        console.log('0044: índice único de public_slug criado')
      }
    } catch (errIdx) {
      console.log('0044: índice public_slug falhou: ' + errIdx.message)
    }

    // Preenche o apelido da escola real, se ainda estiver vazio.
    try {
      const times = app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        const t = times[i]
        if (t.getString('public_slug')) continue
        const nome = (t.getString('name') || '').toLowerCase()
        if (nome.indexOf('paradiso') === -1) continue
        t.set('public_slug', 'paradiso')
        app.save(t)
        console.log('0044: public_slug = paradiso em ' + t.getString('name'))
      }
    } catch (errSlug) {
      console.log('0044: preenchimento de public_slug falhou: ' + errSlug.message)
    }
  },
  (app) => {
    // O campo pode ficar: sem ele o link público cai para o id do time.
  },
)
