// Liga o envio automático de follow-up na escola real.
//
// O freio da migration 0043 deixou tudo desligado por segurança, porque a
// primeira execução com 2.500 negócios dispararia centenas de mensagens pagas.
// O Alfredo autorizou ligar com o teto sugerido de 20 por hora (14/11).
//
// Só liga no time que TEM WhatsApp configurado — é o time da escola de
// verdade. Time de teste fica desligado: não faz sentido gastar crédito da
// Meta mandando mensagem para cadastro de demonstração.

migrate(
  (app) => {
    let timesComWhatsapp = []
    try {
      const cfg = app.findRecordsByFilter('whatsapp_settings', "phone_number_id != ''", '', 50, 0)
      for (let i = 0; i < cfg.length; i++) {
        const tid = cfg[i].getString('team')
        if (tid && timesComWhatsapp.indexOf(tid) === -1) timesComWhatsapp.push(tid)
      }
    } catch (errCfg) {
      console.log('0044: não foi possível ler whatsapp_settings: ' + errCfg.message)
    }

    if (timesComWhatsapp.length === 0) {
      console.log('0044: nenhum time com WhatsApp configurado — nada foi ligado')
      return
    }

    for (let i = 0; i < timesComWhatsapp.length; i++) {
      try {
        const team = app.findRecordById('teams', timesComWhatsapp[i])
        team.set('followup_auto_send', true)
        if (!team.getInt('followup_auto_limit')) team.set('followup_auto_limit', 20)
        app.save(team)
        console.log(
          '0044: follow-up ligado no time ' +
            team.getString('name') +
            ' (teto ' +
            team.getInt('followup_auto_limit') +
            '/hora)',
        )
      } catch (errTeam) {
        console.log('0044: falha ao ligar no time ' + timesComWhatsapp[i] + ': ' + errTeam.message)
      }
    }
  },
  (app) => {
    // Para trás: volta a desligar. É mais seguro ficar mudo do que disparar.
    try {
      const times = app.findRecordsByFilter('teams', '', '', 200, 0)
      for (let i = 0; i < times.length; i++) {
        times[i].set('followup_auto_send', false)
        app.save(times[i])
      }
    } catch (_) {}
  },
)
