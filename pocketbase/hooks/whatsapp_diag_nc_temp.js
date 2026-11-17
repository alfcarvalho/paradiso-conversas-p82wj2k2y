// DIAGNÓSTICO TEMPORÁRIO — leitura apenas. Exige a chave interna do servidor.
// Responde por que a seleção de carteira/série/turno volta vazia e o que há
// gravado na conversa que aparece com vários tiques.
// NEUTRALIZAR depois (sobrescrever com comentário, sem routerAdd).

routerAdd('POST', '/backend/v1/whatsapp/diag-nc-n7q2', (e) => {
  try {
    let k = ''
    try {
      k = ($secrets.get('BOT_INTERNAL_KEY') || '').trim()
    } catch (_) {}
    if (!k) k = ($os.getenv('BOT_INTERNAL_KEY') || '').trim()
    if (!k) return e.json(200, { ok: false, erro: 'BOT_INTERNAL_KEY ausente' })
    const cab = e.requestInfo().headers || {}
    const recebida = cab['x_internal_key'] || cab['x-internal-key'] || ''
    if (recebida !== k) return e.unauthorizedError('Não autorizado')

    const teamId = '3oa9s5vp8qv4wsu'

    // --- 1. Carteiras ----------------------------------------------------
    const carteiras = []
    try {
      const ws = $app.findRecordsByFilter('wallets', 'team = {:t}', 'code,name', 100, 0, {
        t: teamId,
      })
      for (let i = 0; i < ws.length; i++) {
        carteiras.push({
          id: ws[i].id,
          name: ws[i].getString('name'),
          code: ws[i].getString('code') || '',
        })
      }
    } catch (errW) {
      carteiras.push({ erro: errW.message })
    }

    // --- 2. Negócios: quantos têm telefone, série, turno e carteira ------
    let deals = []
    try {
      deals = $app.findRecordsByFilter('deals', 'team = {:t}', '-updated', 5000, 0, { t: teamId })
    } catch (errD) {
      return e.json(200, { ok: false, erro: 'deals: ' + errD.message, carteiras: carteiras })
    }

    let comTelefone = 0
    let comSerie = 0
    let comTurno = 0
    let comCarteira = 0
    const grades = {}
    const shifts = {}
    const walletsUsadas = {}
    let exemplo = null

    for (let i = 0; i < deals.length; i++) {
      const d = deals[i]
      const tel = d.getString('contact_phone') || ''
      if (tel.replace(/\D/g, '').length >= 10) comTelefone++
      const g = d.getString('grade') || ''
      if (g) {
        comSerie++
        grades[g] = (grades[g] || 0) + 1
      }
      const sh = d.getString('shift') || ''
      if (sh) {
        comTurno++
        shifts[sh] = (shifts[sh] || 0) + 1
      }
      const w = d.getString('wallet') || ''
      if (w) {
        comCarteira++
        walletsUsadas[w] = (walletsUsadas[w] || 0) + 1
      }
      if (!exemplo && tel) {
        exemplo = {
          title: d.getString('title'),
          contact_name: d.getString('contact_name') || '',
          contact_phone: tel,
          grade: g,
          shift: sh,
          wallet: w,
        }
      }
    }

    // --- 3. Alunos também têm telefone dos pais? -------------------------
    let alunos = { total: 0, com_fone: 0, series: {}, turnos: {} }
    try {
      const st = $app.findRecordsByFilter('students', 'team = {:t}', '-updated', 3000, 0, {
        t: teamId,
      })
      alunos.total = st.length
      for (let i = 0; i < st.length; i++) {
        const r = st[i]
        const fone = (r.getString('mother_phone') || '') + (r.getString('father_phone') || '')
        if (fone.replace(/\D/g, '').length >= 10) alunos.com_fone++
        const g = r.getString('grade') || ''
        if (g) alunos.series[g] = (alunos.series[g] || 0) + 1
        const sh = r.getString('shift') || ''
        if (sh) alunos.turnos[sh] = (alunos.turnos[sh] || 0) + 1
      }
    } catch (_) {}

    // --- 4. Conversas recentes: quem gravou o quê ------------------------
    const conversas = []
    try {
      const cs = $app.findRecordsByFilter(
        'whatsapp_conversations',
        'team = {:t}',
        '-updated',
        12,
        0,
        {
          t: teamId,
        },
      )
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i]
        let hist = []
        try {
          const raw = c.get('messages_history')
          if (raw)
            hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        const porRemetente = { family: 0, bot: 0, human: 0, vazio: 0 }
        const amostra = []
        for (let h = 0; h < hist.length; h++) {
          const m = hist[h] || {}
          const txt = ('' + (m.text || '')).trim()
          if (!txt) porRemetente.vazio++
          else if (m.sender === 'family') porRemetente.family++
          else if (m.sender === 'bot') porRemetente.bot++
          else porRemetente.human++
          if (amostra.length < 5) amostra.push({ s: m.sender, n: txt.length, t: txt.slice(0, 40) })
        }
        conversas.push({
          id: c.id,
          telefone: '****' + (c.getString('phone_number') || '').slice(-4),
          nome: c.getString('family_name') || '',
          status: c.getString('status'),
          mensagens: hist.length,
          por_remetente: porRemetente,
          updated: c.getString('updated'),
          amostra: amostra,
        })
      }
    } catch (_) {}

    return e.json(200, {
      ok: true,
      carteiras_cadastradas: carteiras,
      negocios: {
        total: deals.length,
        com_telefone: comTelefone,
        com_serie: comSerie,
        com_turno: comTurno,
        com_carteira: comCarteira,
        series: grades,
        turnos: shifts,
        carteiras_usadas: walletsUsadas,
        exemplo: exemplo,
      },
      alunos: alunos,
      conversas: conversas,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
