// SEGUNDO BOT: atendimento para família JÁ MATRICULADA.
//
// PEDIDO DO ALFREDO (18/11/2026)
// -----------------------------
// "família matriculada que escreve deve cair em outro bot, que pergunta como
// pode ajudar ou se deseja falar na secretaria. porque podemos configurar
// outras informações para esse bot, como Calendário 2027, informações da
// cantata. Os ingressos da cantata serão vendidos pela AgendaEdu."
//
// O PROBLEMA QUE ISSO RESOLVE
// ---------------------------
// O bot atual existe para transformar desconhecido em matrícula: ele apresenta
// a escola, oferece vídeo e convida para a visita. Quando quem escreve já é
// PAI DE ALUNO, esse roteiro é constrangedor — a escola tenta "vender" para
// quem já paga, e a dúvida real (calendário, cantata, boleto) fica sem
// resposta. Pior: o motor criava um negócio no funil, e medimos 147 famílias
// matriculadas em "Contato Inicial".
//
// O QUE ESTA MIGRATION CRIA
// -------------------------
//   1. `teams.familia_bot_enabled` — interruptor. Nasce DESLIGADO de
//      propósito: ligar muda o atendimento de centenas de famílias de uma vez,
//      e isso é decisão do Alfredo, não efeito colateral de um deploy.
//   2. Seção `familia_escola` na base de conhecimento — o conteúdo que só
//      este bot usa. Nasce com o que ele informou; o resto fica como pendência
//      explícita, para ninguém inventar data.
//
// NADA É APAGADO. Reverter só remove o campo; a seção fica (conteúdo escrito
// não deve sumir por causa de um rollback de código).

migrate(
  (app) => {
    const TEAM = '3oa9s5vp8qv4wsu'

    // ---------------------------------------------------------------- 1
    const teams = app.findCollectionByNameOrId('teams')
    if (!teams.fields.getByName('familia_bot_enabled')) {
      teams.fields.add(new BoolField({ name: 'familia_bot_enabled', required: false }))
    }
    if (!teams.fields.getByName('familia_secretaria_whatsapp')) {
      // Número (ou ramal) que o bot oferece quando a família quer falar com
      // uma pessoa. Vazio = o bot só diz que a secretaria responde por aqui.
      teams.fields.add(
        new TextField({ name: 'familia_secretaria_whatsapp', required: false, max: 30 }),
      )
    }
    app.save(teams)
    console.log('0061: teams ganhou familia_bot_enabled e familia_secretaria_whatsapp')

    // Garante que o interruptor existe e está DESLIGADO em todas as escolas.
    try {
      const todos = app.findRecordsByFilter('teams', '', '', 200, 0, {})
      for (let i = 0; i < todos.length; i++) {
        todos[i].set('familia_bot_enabled', false)
        app.save(todos[i])
      }
    } catch (errT) {
      console.log('0061: times: ' + errT.message)
    }

    // ---------------------------------------------------------------- 2
    // A seção nova precisa EXISTIR no select antes de ser gravada.
    //
    // `knowledge_base.section` é um select de valores fechados. Sem esta
    // linha, gravar `section = 'familia_escola'` estoura "Invalid value" — foi
    // o que fez o deploy falhar três vezes com 502 no upload da migration.
    const kbCol = app.findCollectionByNameOrId('knowledge_base')
    const campoSecao = kbCol.fields.getByName('section')
    if (campoSecao && campoSecao.values) {
      if (campoSecao.values.indexOf('familia_escola') === -1) {
        campoSecao.values = campoSecao.values.concat(['familia_escola'])
        app.save(kbCol)
        console.log('0061: select section ganhou a opcao familia_escola')
      }
    }

    // Seção de conhecimento EXCLUSIVA do bot de família matriculada.
    //
    // O motor carrega todas as seções da base, menos `handoff_rules`. Se esta
    // seção ficasse na base comum, o bot de CAPTAÇÃO passaria a falar de
    // cantata e calendário para quem ainda nem conhece a escola. Por isso o
    // motor do bot de captação passa a ignorar esta seção (ver o hook
    // whatsapp_simulate_incoming).
    let jaExiste = false
    try {
      const achou = app.findRecordsByFilter(
        'knowledge_base',
        'team = {:t} && section = "familia_escola"',
        '',
        5,
        0,
        { t: TEAM },
      )
      jaExiste = achou.length > 0
    } catch (errBusca) {
      console.log('0061: busca da seção: ' + errBusca.message)
    }

    if (!jaExiste) {
      const kb = app.findCollectionByNameOrId('knowledge_base')
      const rec = new Record(kb)
      rec.set('team', TEAM)
      rec.set('section', 'familia_escola')
      rec.set('title', 'Famílias já matriculadas (bot da família)')
      rec.set('order', 90)
      rec.set(
        'content',
        [
          'ATENDIMENTO PARA FAMÍLIA JÁ MATRICULADA',
          '',
          'Quem escreve aqui já é pai, mãe ou responsável por aluno com matrícula ativa.',
          'O tom é de escola falando com família da casa: acolhedor, direto, sem',
          'apresentação institucional e sem convite para visita (a família já conhece',
          'a escola).',
          '',
          'O QUE ESTE ATENDIMENTO FAZ',
          '- Cumprimenta pelo nome, se souber.',
          '- Pergunta em que pode ajudar.',
          '- Responde dúvidas sobre a rotina escolar com o que estiver nesta seção.',
          '- Oferece falar com a secretaria quando o assunto precisa de uma pessoa:',
          '  boleto, rematrícula, vaga de irmão, ocorrência do aluno, documento.',
          '',
          'CANTATA DA ESCOLA',
          '- Os ingressos da cantata são vendidos pela AgendaEdu.',
          '- A venda e o controle de ingressos NÃO são feitos por aqui.',
          '- Datas, horários e valor dos ingressos: consultar a secretaria.',
          '  NUNCA informar data, horário ou preço que não esteja escrito aqui.',
          '',
          'CALENDÁRIO 2027',
          '- O calendário escolar de 2027 é divulgado pela secretaria.',
          '- Enquanto as datas não estiverem cadastradas nesta seção, o correto é',
          '  dizer que a secretaria envia o calendário, e NUNCA inventar data de',
          '  início de aula, recesso ou férias.',
          '',
          'PENDÊNCIAS DE CONTEÚDO (preencher na tela de Base de Conhecimento)',
          '- Datas do calendário 2027.',
          '- Data, horário e local da cantata.',
          '- Valor e forma de compra dos ingressos na AgendaEdu.',
          '- Assuntos que devem ir direto para a secretaria.',
        ].join('\n'),
      )
      app.save(rec)
      console.log('0061: seção familia_escola criada na base de conhecimento')
    } else {
      console.log('0061: seção familia_escola já existia — conteúdo preservado')
    }
  },
  (app) => {
    // Reverter o código não deve apagar conteúdo escrito pela escola.
    // Só o interruptor sai.
    try {
      const teams = app.findCollectionByNameOrId('teams')
      if (teams.fields.getByName('familia_bot_enabled')) {
        teams.fields.removeByName('familia_bot_enabled')
      }
      app.save(teams)
    } catch (_) {}
  },
)
