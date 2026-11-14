// Endereço do link de pré-matrícula, guardado no cadastro da escola.
//
// POR QUE UMA MIGRATION SEPARADA
// ------------------------------
// A 0044 já rodou antes (criou `public_slug`). Alterar o arquivo dela não faz o
// PocketBase reexecutar: migration aplicada não roda de novo. Então o campo novo
// vem aqui, e a 0044 continua sendo o que foi aplicado.
//
// PARA QUE SERVE
// --------------
// Depois da visita, o sistema manda para a família uma mensagem perguntando o
// que ela achou e oferecendo o link da pré-matrícula. Esse endereço fica aqui,
// no cadastro da escola, e não escrito no código:
//   - a escola troca o link sem depender de programação;
//   - a mensagem nunca sai com um link de outro ambiente (preview x produção).
//
// A rota de agendamento também devolve o valor, para a tela de confirmação poder
// mostrar o próximo passo certo.

migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId('teams')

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
      console.log('0045: teams ganhou pre_matricula_url')
    }

    // Preenche o endereço da escola real, se ainda estiver vazio.
    try {
      const times = app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        const t = times[i]
        if (t.getString('pre_matricula_url')) continue
        const slug = (t.getString('public_slug') || '').trim()
        if (!slug) continue
        t.set('pre_matricula_url', '/pre-matricula/' + slug)
        app.save(t)
        console.log(
          '0045: pre_matricula_url = /pre-matricula/' + slug + ' em ' + t.getString('name'),
        )
      }
    } catch (err) {
      console.log('0045: preenchimento falhou: ' + err.message)
    }
  },
  (app) => {
    // O campo pode ficar: sem ele a mensagem usa o caminho padrão do link.
  },
)
