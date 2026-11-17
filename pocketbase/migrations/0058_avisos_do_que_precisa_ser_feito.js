// O QUE CADA SETOR PRECISA FAZER — avisos acionáveis no sino do sistema.
//
// CONTEXTO
//
// Em 17/11/2026 corrigi no sistema duas coisas que estavam erradas há tempo:
// a base de conhecimento informava horário de visita que não existe, e o
// prompt do bot mandava "confirmar com a secretaria" (promessa de retorno que
// ninguém cumpria). Corrigir a máquina, porém, não resolve o que já está
// parado na mão de gente: família esperando resposta, conversa quente parada
// na primeira etapa, lead sem responsável.
//
// Esta migration põe no sino de cada pessoa a lista do que ELA precisa fazer,
// com link direto para a tela onde se resolve. Não é relatório: cada linha é
// uma tarefa com verbo no começo.
//
// POR QUE SEPARAR POR PAPEL
//
// Aviso igual para todo mundo vira aviso ignorado. O que a secretaria resolve
// (responder família, dar dono à conversa) é diferente do que só a direção
// decide (senha da automação, desconto, ligar/desligar envio automático).
// Cada um recebe só o que pode executar.
//
// IDEMPOTENTE: procura o mesmo título antes de criar. Rodar de novo não
// duplica; quem já leu não recebe de novo.

migrate(
  (app) => {
    const TEAM = '3oa9s5vp8qv4wsu'

    // ------------------------------------------------------------------
    // 1. Aviso da correção (todos) — o que mudou e por quê
    // ------------------------------------------------------------------
    const TITULO_CORRECAO = 'Corrigido: a base de conhecimento informava horário de visita errado'

    const MSG_CORRECAO =
      'A resposta "horários de visita de segunda a sexta, das 8h às 11h e das 14h às 17h, ' +
      'além de sábados pela manhã" NÃO existia na prática e saiu da base. ' +
      'O bot agora manda a família para a página de agendamento, que mostra só o horário realmente livre. ' +
      'Se você já confirmou um horário desses com alguma família, confirme de novo pela Agenda de visitas antes da visita acontecer — ' +
      'o risco é a família aparecer num horário sem vaga ou num sábado com a escola fechada.'

    // ------------------------------------------------------------------
    // 2. Aviso operacional (secretaria e coordenação) — o que fazer
    // ------------------------------------------------------------------
    const TITULO_OPERACAO = 'Sua fila de hoje: responder, dar dono e não deixar esfriar'

    const MSG_OPERACAO =
      'Três coisas que dependem de gente, não do sistema:\n\n' +
      '1. RESPONDA QUEM ESTÁ ESPERANDO. Abra Central de Conversas e olhe as conversas em que a última mensagem é da família. ' +
      'Enquanto a bola estiver com a gente, a família está esperando.\n\n' +
      '2. DÊ DONO À CONVERSA. Toda conversa que saiu do bot e ficou com humano precisa de responsável. ' +
      'Sem dono, ninguém responde e a família some. Coloque seu nome.\n\n' +
      '3. NÃO PROMETA RETORNO SEM DATA. O bot deixou de fazer isso; a equipe também precisa parar. ' +
      'Se você não sabe o valor, diga o que sabe, combine a visita e resolva o ponto ali — ' +
      '"vou verificar e te aviso" é o que mais faz família desistir.'

    // ------------------------------------------------------------------
    // 3. Aviso da direção (admin) — o que só o dono decide
    // ------------------------------------------------------------------
    const TITULO_DIRECAO = 'Quatro decisões travadas esperando você'

    const MSG_DIRECAO =
      '1. ACESSO DA AUTOMAÇÃO. A senha do CRM mudou em 15/11 e as rotinas automáticas ' +
      '(fila de follow-up, higienização do funil, conversão do WhatsApp) estão paradas desde 14/11. ' +
      'Enquanto isso não volta, eu não consigo ler as conversas nem medir se o atendimento melhorou. ' +
      'Peça: uma conta de automação, não a sua senha pessoal.\n\n' +
      '2. ENVIO AUTOMÁTICO DE FOLLOW-UP. Voltou a ficar ligado em 16/11 e mandou mensagens hoje para lead vivo. ' +
      'Está filtrado (não toca na base histórica) e há teto por hora, mas ligar e desligar é decisão sua. ' +
      'Confirme se fica ligado.\n\n' +
      '3. AS 6 FAMÍLIAS SEM VALOR. Doze alunos ativos estão sem mensalidade lançada, cerca de R$ 25 mil/mês ' +
      'fora da receita. Preciso saber se são bolsistas antes de tratar como receita.\n\n' +
      '4. RECONQUISTA POR PREÇO. Nove alunos saíram em 2026 por valor. É a maior lista de retorno que a escola tem ' +
      'e a única que a escola controla — mas condição comercial é decisão sua, não do bot.'

    // ------------------------------------------------------------------
    // 4. Gravação, por papel
    // ------------------------------------------------------------------
    try {
      const notif = app.findCollectionByNameOrId('notifications')

      let vinculos = []
      try {
        vinculos = app.findRecordsByFilter(
          'team_members',
          'team = {:t} && status = "active"',
          '',
          200,
          0,
          { t: TEAM },
        )
      } catch (errV) {
        console.log('0058: falha ao listar vínculos: ' + errV.message)
      }

      if (!vinculos.length) {
        console.log('0058: nenhum vínculo ativo encontrado no time ' + TEAM)
      }

      const jaTem = (userId, titulo) => {
        try {
          const achados = app.findRecordsByFilter(
            'notifications',
            'user = {:u}',
            '-created',
            300,
            0,
            { u: userId },
          )
          for (let i = 0; i < achados.length; i++) {
            if (achados[i].getString('title') === titulo) return true
          }
        } catch (_) {}
        return false
      }

      const criar = (userId, titulo, mensagem, link) => {
        if (!userId) return
        if (jaTem(userId, titulo)) return
        const n = new Record(notif)
        n.set('user', userId)
        n.set('title', titulo)
        n.set('message', mensagem)
        n.set('link', link)
        n.set('read', false)
        app.save(n)
        console.log('0058: aviso "' + titulo.slice(0, 40) + '..." → ' + userId)
      }

      for (let i = 0; i < vinculos.length; i++) {
        const v = vinculos[i]
        const userId = v.getString('user')
        const papel = v.getString('role')
        if (!userId) continue

        // Todos recebem a correção da base — é informação que muda o que
        // cada um fala para a família.
        criar(userId, TITULO_CORRECAO, MSG_CORRECAO, '/configuracoes')

        // Quem atende recebe a fila. Coordenação também, porque supervisiona
        // o atendimento.
        if (papel === 'secretaria' || papel === 'coordenador' || papel === 'admin') {
          criar(userId, TITULO_OPERACAO, MSG_OPERACAO, '/whatsapp')
        }

        // Só a direção decide preço, acesso e envio automático.
        if (papel === 'admin') {
          criar(userId, TITULO_DIRECAO, MSG_DIRECAO, '/funil')
        }
      }
    } catch (err) {
      console.log('0058: falha ao criar avisos: ' + err.message)
    }
  },
  (app) => {
    // Apagar aviso que alguém talvez já tenha lido não é trabalho de rollback.
  },
)
