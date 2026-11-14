// Status honesto no log de automação.
//
// O PROBLEMA (13/11): a tela de Automações tem um botão "testar". Ele gravava
// `status: 'enviado'` em `automations_log` SEM chamar a Meta — nenhuma mensagem
// saía do servidor. A direção abria o histórico, via "enviado" e acreditava
// que a família havia recebido. O log mentia.
//
// A correção do hook (automations_test_trigger.js) passou a enviar de verdade
// quando há credencial e contato, e a gravar 'falhou' com o motivo quando a
// Meta recusa. Falta um estado para o caso em que NÃO houve envio por escolha
// (sem credencial, sem telefone, ou teste de e-mail): 'simulado'.
//
// Este valor precisa existir no select, senão o hook não consegue gravar o
// estado honesto e volta a fingir sucesso.

migrate(
  (app) => {
    const log = app.findCollectionByNameOrId('automations_log')
    const campo = log.fields.getByName('status')
    if (!campo) return

    const valores = campo.values || []
    if (valores.indexOf('simulado') === -1) {
      // Mexe no campo existente e salva a coleção: re-adicionar o mesmo campo
      // com fields.add() duplicaria a definição e o save falharia.
      campo.values = valores.concat(['simulado'])
      app.save(log)
      console.log('0039: automations_log.status passou a aceitar "simulado"')
    }
  },
  (app) => {
    try {
      const log = app.findCollectionByNameOrId('automations_log')
      const campo = log.fields.getByName('status')
      if (!campo) return
      campo.values = (campo.values || []).filter((v) => v !== 'simulado')
      app.save(log)
    } catch (_) {}
  },
)
