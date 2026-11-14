// Interruptor de teste do agendamento de visita.
//
// PEDIDO DO ALFREDO (14/11/2026): publicar a página para testar o calendário,
// MAS ainda não gravar no CRM nem mandar mensagem para as famílias.
//
// COMO FUNCIONA
// -------------
// Com `visit_test_mode = true` no cadastro da escola:
//   - a página de visita funciona inteira (incluindo a escolha de horário);
//   - o horário escolhido é CONFERIDO como se fosse gravar (ocupação, grade);
//   - nada é criado nem alterado no CRM;
//   - nenhuma mensagem de WhatsApp é enviada;
//   - a resposta devolve `modo_teste: true` e a página avisa quem testou.
//
// O interruptor é um campo da escola, e não uma constante no código, para poder
// ser desligado no dia da virada sem publicar versão nova.
//
// O MESMO CAMPO vale para a pré-matrícula: as duas páginas públicas seguem a
// mesma chave, para não existir uma gravando e outra não.

migrate(
  (app) => {
    const teams = app.findCollectionByNameOrId('teams')

    if (!teams.fields.getByName('visit_test_mode')) {
      teams.fields.add(new BoolField({ name: 'visit_test_mode', required: false }))
      app.save(teams)
      console.log('0046: teams ganhou visit_test_mode')
    }

    // Nasce LIGADO na escola real: a página foi publicada para teste, não para
    // receber família de verdade. Desligar é decisão explícita da direção.
    try {
      const times = app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        const t = times[i]
        const slug = (t.getString('public_slug') || '').trim()
        if (!slug) continue
        t.set('visit_test_mode', true)
        app.save(t)
        console.log('0046: visit_test_mode = true em ' + t.getString('name'))
      }
    } catch (err) {
      console.log('0046: preenchimento falhou: ' + err.message)
    }
  },
  (app) => {
    // O campo pode ficar: sem ele o sistema entende modo real.
  },
)
