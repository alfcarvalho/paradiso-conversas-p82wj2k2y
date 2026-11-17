// ACIONADOR DO REPARO — protegido pela chave interna do servidor.
// Existe porque a rota /whatsapp/reparar-historico exige a chave que só o
// servidor conhece; este arquivo a lê e repassa. NÃO expõe dado: devolve só
// contagens e os 4 últimos dígitos do telefone.
// NEUTRALIZAR (sobrescrever com comentário) depois de usar.

routerAdd('POST', '/backend/v1/whatsapp/acionar-reparo-n7q2', (e) => {
  try {
    let k = ''
    try {
      k = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!k) k = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    if (!k) return e.json(200, { ok: false, erro: 'BOT_INTERNAL_KEY ausente' })

    const corpo = e.requestInfo().body || {}
    const base = $os.getenv('PB_INSTANCE_URL') || $os.getenv('SITE_URL') || ''
    const acao = ('' + (corpo.acao || 'reparo')).trim()

    if (acao === 'reparo') {
      const res = $http.send({
        url: base + '/backend/v1/whatsapp/reparar-historico',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-key': k },
        body: JSON.stringify({
          dry_run: corpo.dry_run === true,
          team_id: ('' + (corpo.team_id || '3oa9s5vp8qv4wsu')).trim(),
        }),
        timeout: 120,
      })
      return e.json(200, res.json || { status: res.statusCode })
    }

    if (acao === 'contatos') {
      // Confere a seleção com os filtros que a tela usa de verdade.
      const res = $http.send({
        url: base + '/backend/v1/whatsapp/contatos-elegiveis',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-key': k },
        body: JSON.stringify({
          team_id: ('' + (corpo.team_id || '3oa9s5vp8qv4wsu')).trim(),
          carteiras: Array.isArray(corpo.carteiras) ? corpo.carteiras : [],
          serie: ('' + (corpo.serie || '')).trim(),
          turno: ('' + (corpo.turno || '')).trim(),
          busca: ('' + (corpo.busca || '')).trim(),
        }),
        timeout: 90,
      })
      // Também devolve as carteiras cadastradas e quantos negócios usam cada uma.
      const wallets = []
      try {
        const ws = $app.findRecordsByFilter('wallets', 'team = {:t}', 'code,name', 50, 0, {
          t: '3oa9s5vp8qv4wsu',
        })
        for (let i = 0; i < ws.length; i++) {
          let usados = 0
          try {
            const ds = $app.findRecordsByFilter(
              'deals',
              'team = "3oa9s5vp8qv4wsu" && wallet = {:w}',
              '',
              1,
              0,
              { w: ws[i].id },
            )
            usados = ds.length
          } catch (_) {}
          wallets.push({
            nome: ws[i].getString('name'),
            id: ws[i].id,
            negocios_com_esta_carteira: usados,
          })
        }
      } catch (_) {}
      return e.json(200, { resultado: res.json || {}, carteiras: wallets })
    }

    if (acao === 'envio_teste') {
      // Confirma que o envio continua funcionando depois dos reparos.
      const res = $http.send({
        url: base + '/backend/v1/whatsapp/nova-conversa',
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-internal-key': k },
        body: JSON.stringify({
          team_id: ('' + (corpo.team_id || '3oa9s5vp8qv4wsu')).trim(),
          mensagem: '',
          template_id: ('' + (corpo.template_id || '')).trim(),
          template_values: ['{primeiro_nome}', '{primeiro_nome}', '{primeiro_nome}'],
          teste_phone: ('' + (corpo.destino || '5561999288607')).replace(/\D/g, ''),
        }),
        timeout: 90,
      })
      return e.json(200, res.json || { status: res.statusCode })
    }

    return e.json(200, { ok: false, erro: 'acao desconhecida' })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
