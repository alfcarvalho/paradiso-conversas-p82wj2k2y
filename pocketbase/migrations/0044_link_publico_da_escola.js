// Link público da escola + campos usados pelo agendamento e pela pré-matrícula.
//
// POR QUE
// -------
// A família recebe dois links diferentes, e a escola precisa poder mudá-los sem
// tocar em código:
//
//   /visita/paradiso        → agendamento da visita (primeiro contato)
//   /pre-matricula/paradiso → pré-matrícula (depois da visita)
//
// `public_slug` é o apelido curto e estável da escola nos dois links. Com o id
// técnico do time (/visita/3oa9s5vp8qv4wsu) não dá para ditar no telefone nem
// imprimir num cartão.
//
// Este campo NÃO é credencial: só serve para a página saber qual escola
// apresentar. A gravação continua validada no backend.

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

    // O link da pré-matrícula é enviado por WhatsApp depois da visita. Fica no
    // cadastro da escola para o texto da mensagem não ter URL escrita no código.
    if (!teams.fields.getByName('pre_matricula_url')) {
      teams.fields.add(
        new TextField({
          name: 'pre_matricula_url',
          required: false,
          min: 0,
          max: 300,
        }),
      )
      app.save(teams)
      console.log('0044: teams ganhou pre_matricula_url')
    }

    // Índice único: dois times com o mesmo link público quebrariam as páginas.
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
    // Os campos podem ficar: sem eles o link público cai para o id do time.
  },
)
