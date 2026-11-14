// Preenche `last_activity_at` nos negócios que nunca tiveram atividade.
//
// POR QUE ISSO É NECESSÁRIO AGORA
//
// O cron de follow-up precisa achar negócio parado. A comparação que já
// funcionava em produção é `last_activity_at < 'data'`. O problema: negócio
// criado e nunca tocado tem o campo VAZIO, e comparação com vazio não é
// verdadeira — justamente o lead mais esquecido era o único ignorado.
//
// A primeira tentativa foi escrever no filtro uma condição de vazio
// (`last_activity_at = null`). Isso derrubou o cron com "invalid filter
// expression" às 13:00 — filtro inválido não dá erro visível, só faz o cron
// rodar e não fazer nada. Preferi não apostar na sintaxe.
//
// Solução firme: dar ao campo um valor verdadeiro desde o início. A primeira
// atividade de um negócio é a própria criação dele. Depois disso, cada
// interação atualiza o campo (o bot e a tela já fazem isso).
//
// O filtro do cron volta a ser a comparação simples que já funcionava.

migrate(
  (app) => {
    let corrigidos = 0
    try {
      // Só os que estão realmente vazios.
      const vazios = app.findRecordsByFilter('deals', "last_activity_at = ''", '', 5000, 0)
      for (let i = 0; i < vazios.length; i++) {
        const dl = vazios[i]
        const criado = dl.getString('created')
        if (criado) {
          dl.set('last_activity_at', criado)
          app.save(dl)
          corrigidos++
        }
      }
      console.log('0046: last_activity_at preenchido em ' + corrigidos + ' negócio(s)')
    } catch (err) {
      console.log('0046: falha ao preencher: ' + err.message)
      // Segunda tentativa, com a outra sintaxe de vazio do PocketBase.
      try {
        const todos = app.findRecordsByFilter('deals', '', '', 5000, 0)
        for (let i = 0; i < todos.length; i++) {
          if (!todos[i].getString('last_activity_at')) {
            const criado = todos[i].getString('created')
            if (criado) {
              todos[i].set('last_activity_at', criado)
              app.save(todos[i])
              corrigidos++
            }
          }
        }
        console.log('0046: (2ª tentativa) preenchido em ' + corrigidos + ' negócio(s)')
      } catch (err2) {
        console.log('0046: falhou também na 2ª tentativa: ' + err2.message)
      }
    }
  },
  () => {
    // Reverter apagaria a data de atividade — não é seguro e não é necessário.
  },
)
