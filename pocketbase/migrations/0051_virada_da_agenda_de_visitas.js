// DIA DA VIRADA — a agenda de visitas passa a valer de verdade.
//
// PEDIDO DO ALFREDO (14/11/2026): "pode enviar o link da página para as
// famílias, vamos fazer a transição. Todos podem acessar os horários de
// agendamento das visitas da escola. Deve aparecer um aviso para a secretaria,
// direção e para o comercial."
//
// O QUE ESTA MIGRATION FAZ
// ------------------------
// 1. Desliga o modo de teste (`visit_test_mode = false`). A partir daqui a
//    página GRAVA no CRM e ENVIA WhatsApp de confirmação. Era o único passo
//    que faltava: a chave foi feita justamente para ser desligada sem publicar
//    versão nova, e agora é a hora.
//
// 2. Cria um aviso no sino para CADA pessoa do time — secretaria, direção e
//    comercial. O aviso não é enfeite: é onde a equipe fica sabendo que existe
//    um link novo, que a agenda é editável e que a visita cai no funil sozinha.
//    Sem isso o bot passa a mandar link que a secretaria nunca viu.
//
// POR QUE AVISO INDIVIDUAL E NÃO UM "PARA TODOS"
// ----------------------------------------------
// A coleção `notifications` é por usuário (a regra de leitura é
// `user = @request.auth.id`). Um registro "geral" não apareceria para
// ninguém. Então é um registro por vínculo ativo do time.
//
// O aviso é idempotente: se a migration rodar duas vezes (restauração,
// replicação), não duplica — procura o mesmo título antes de criar.

migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 1. Desliga o modo de teste
    // ------------------------------------------------------------------
    try {
      const times = app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        const t = times[i]
        const slug = (t.getString('public_slug') || '').trim()
        if (!slug) continue
        if (t.getBool('visit_test_mode') === true) {
          t.set('visit_test_mode', false)
          app.save(t)
          console.log('0051: modo teste DESLIGADO em ' + t.getString('name'))
        }
      }
    } catch (err) {
      console.log('0051: falha ao desligar modo teste: ' + err.message)
    }

    // ------------------------------------------------------------------
    // 2. Aviso para a equipe
    // ------------------------------------------------------------------
    try {
      const notif = app.findCollectionByNameOrId('notifications')
      const TITULO = 'Agenda de visitas no ar: leia antes do primeiro agendamento'

      const times = app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        const t = times[i]
        const slug = (t.getString('public_slug') || '').trim()
        if (!slug) continue

        const link = '/visita/' + slug
        const mensagem =
          'A família agora marca a visita sozinha pelo link. ' +
          'A agenda tem horários fixos e é você quem manda nela: a tela "Agenda de visitas" ' +
          '(menu CRM e Funil) deixa mudar horário, fechar um dia e bloquear feriado ou reunião. ' +
          'Quando alguém marca, a visita entra no funil como "Visita Agendada" e a família recebe ' +
          'confirmação, lembrete de véspera e aviso uma hora antes.'

        let vinculos = []
        try {
          vinculos = app.findRecordsByFilter(
            'team_members',
            'team = {:t} && status = "active"',
            '',
            100,
            0,
            { t: t.id },
          )
        } catch (_) {}

        for (let v = 0; v < vinculos.length; v++) {
          const userId = vinculos[v].getString('user')
          if (!userId) continue

          // idempotência: já existe este mesmo aviso para esta pessoa?
          let jaTem = false
          try {
            const achados = app.findRecordsByFilter(
              'notifications',
              'user = {:u}',
              '-created',
              200,
              0,
              { u: userId },
            )
            for (let n = 0; n < achados.length; n++) {
              if (achados[n].getString('title') === TITULO) {
                jaTem = true
                break
              }
            }
          } catch (_) {}
          if (jaTem) continue

          const n = new Record(notif)
          n.set('user', userId)
          n.set('title', TITULO)
          n.set('message', mensagem)
          n.set('link', link)
          n.set('read', false)
          app.save(n)
          console.log('0051: aviso criado para ' + userId + ' em ' + t.getString('name'))
        }
      }
    } catch (err) {
      console.log('0051: falha ao criar aviso: ' + err.message)
    }
  },
  (app) => {
    // Voltar o modo teste é possível e seguro: religa a validação sem gravar.
    // Os avisos já lidos não são removidos — apagar mensagem de gente não é
    // trabalho de rollback de schema.
    try {
      const times = app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        const t = times[i]
        const slug = (t.getString('public_slug') || '').trim()
        if (!slug) continue
        t.set('visit_test_mode', true)
        app.save(t)
      }
    } catch (_) {}
  },
)
