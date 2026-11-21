/// <reference path="../pb_data/types.d.ts" />

// 0085 — REPARO de canonical_name em `contacts`: prioridade de fontes correta.
//
// A migração 0082 escolheu o nome do deal pelo PRIMEIRO deal do número que tivesse
// qualquer nome — e leads automáticos do WhatsApp ("Família Carvalho", sem
// contact_name) ganhavam do deal histórico do RD Station que tinha o nome REAL
// da pessoa. Casos reais: 1vssga15v063w3d ficou "Carvalho" apesar do deal
// m4mc68b2jgv1uod ter contact_name="Alfredo Assis de Carvalho"; contato do
// 82053058 ficou "Melo" em vez de "Lourença" (deal RD nrc6sn29b9m6782).
//
// ORDEM DE PRIORIDADE (do melhor para o pior):
//   a. edição manual do usuário — NUNCA sobrescrita (fonte: contacts.edited_by_user);
//      como a flag não existe hoje, "manual" = o nome atual NÃO veio de perfil
//      genérico nem de título de lead automático (heurística do próprio nome).
//   b. deals.contact_name não vazio (entre deals do mesmo número: preferir o que
//      TEM contact_name; em empate, o do RD/histórico — notes contêm "RD Station")
//   c. mother_name/father_name de students (por telefone)
//   d. founding_families (mother_name/father_name)
//   e. nome do perfil do WhatsApp (display_name da conversa casada — vem de
//      contacts[0].profile.name / messages_history)
//   f. título do deal SEM o prefixo "Família " — último recurso
//   g. vazio
//
// Além da ordem: remove EMOJIS e variação selectors (Marcia👩‍👧‍👧 → Marcia,
// Sebastiana🤩 → Sebastiana) e nunca grava nome que contenha emoji.
//
// IDEMPOTENTE: aplicar de novo não muda nada (a escolha é determinística e só
// grava quando o resultado difere; e fonte mais fraca nunca derruba o nome atual).
//
// ATENÇÃO (armadilha deste projeto): o campo json (phones) chega à migração como
// BYTES (array de números) — ler SEM decodificar UTF-8 produz chave que não casa
// com nada e apaga nomes por engano. A leitura aqui decodifica (mesma regra do
// webhook). NÃO toca em automations_enabled, crons, agente, tags, deals nem no
// motor do bot.

migrate(
  (app) => {
    let temContatos = true
    try {
      app.findCollectionByNameOrId('contacts')
    } catch (_) {
      temContatos = false
    }
    if (!temContatos) {
      console.log('0085: coleção contacts não existe — nada a reparar')
      return
    }

    // ------------------------------------------------------------------
    // HELPERS
    // ------------------------------------------------------------------
    /** Últimos 8 dígitos — o mesmo critério de casamento do inbox/0082. */
    const chave = (telefone) => {
      const d = String(telefone || '').replace(/\D/g, '')
      return d.length >= 8 ? d.slice(-8) : d
    }

    /** json do PocketBase pode chegar como BYTES (array de números): decodifica
     * UTF-8 antes de parsear — mesma regra do webhook (lerHistConv). */
    const decodificarBytes = (bytes) => {
      let s = ''
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i]
        if (b < 0x80) s += String.fromCharCode(b)
        else if (b >= 0xc0 && b < 0xe0 && i + 1 < bytes.length) {
          s += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
          i += 1
        } else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) {
          s += String.fromCharCode(
            ((b & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f),
          )
          i += 2
        } else if (b >= 0xf0 && i + 3 < bytes.length) {
          const cp =
            ((b & 0x07) << 18) |
            ((bytes[i + 1] & 0x3f) << 12) |
            ((bytes[i + 2] & 0x3f) << 6) |
            (bytes[i + 3] & 0x3f)
          const c2 = cp - 0x10000
          s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
          i += 3
        } else i += 1
      }
      return s
    }
    const lerJson = (valor) => {
      if (valor === null || valor === undefined) return null
      if (typeof valor === 'string') {
        if (!valor) return null
        try {
          return JSON.parse(valor)
        } catch (_) {
          return null
        }
      }
      if (valor instanceof ArrayBuffer) {
        try {
          return JSON.parse(new TextDecoder('utf-8').decode(valor))
        } catch (_) {
          return null
        }
      }
      if (Array.isArray(valor)) {
        let soNumeros = valor.length > 0
        for (let i = 0; i < valor.length; i++) {
          if (typeof valor[i] !== 'number') {
            soNumeros = false
            break
          }
        }
        if (soNumeros) {
          try {
            return JSON.parse(decodificarBytes(valor))
          } catch (_) {
            return null
          }
        }
        return valor
      }
      return valor
    }

    // Emoji + variation selectors + ZWJ + skin tones + regional indicators.
    // Goja não tem flag /u estável em todas as builds — classes por intervalo.
    const RE_EMOJI = new RegExp(
      '[\\u203C-\\u3299\\u{1F000}-\\u{1FAFF}\\u{FE00}-\\u{FE0F}\\u{1F1E6}-\\u{1F1FF}]|\\u200D',
      'gu',
    )
    const temEmoji = (s) => RE_EMOJI.test(String(s || ''))
    const limparNome = (s) =>
      String(s || '')
        .replace(RE_EMOJI, '')
        // deixa um espaço onde o emoji separava duas palavras
        .replace(/\s{2,}/g, ' ')
        .trim()

    const ehGenerico = (n) =>
      !n ||
      /^Contato \+/i.test(n) ||
      /^Lead WhatsApp/i.test(n) ||
      /^Família /.test(n) || // título de deal/família = sobrenome só
      /^\d+$/.test(n) ||
      n.length <= 1

    /** Ranking de qualidade do nome ATUAL do contato (nunca rebaixa). */
    const NIVEL = {
      nada: 0,
      perfil: 1, // veio do perfil do WhatsApp (fonte fraca, pode subir)
      forte: 2, // veio de base (deal/students/fundadoras) — só manual sobe
    }
    const nivelDoAtual = (nome) => {
      const n = String(nome || '').trim()
      if (!n) return NIVEL.nada
      if (ehGenerico(n)) return NIVEL.nada
      // Heurística de "manual": nome completo do perfil do WhatsApp costuma ser
      // só primeiro nome ou apelido; nomes da base têm ≥ 2 tokens ou vírgula de
      // sobrenome. Perfil que já era um nome forte é tratado como forte.
      if (n.split(/\s+/).length >= 2) return NIVEL.forte
      return NIVEL.perfil
    }

    /** Escolhe o MELHOR nome entre os deals do número (prioridade b). */
    const melhorDeal = (dealsDoNumero) => {
      let melhor = null
      let melhorRank = -1
      for (let i = 0; i < dealsDoNumero.length; i++) {
        const d = dealsDoNumero[i]
        const contactName = String(d.getString('contact_name') || '').trim()
        const notes = String(d.getString('notes') || '')
        const veioRD = notes.indexOf('RD Station') !== -1
        const criadoAutomatico = notes.indexOf('criado automaticamente') !== -1
        // base: contact_name (1) > nada (0); desempate: RD/histórico (+1),
        // penalidade: lead automático (-1)
        const rank = (contactName ? 10 : 0) + (veioRD ? 1 : 0) - (criadoAutomatico ? 1 : 0)
        if (rank > melhorRank) {
          melhorRank = rank
          melhor = { nome: contactName, dealId: d.id, rank: rank }
        }
      }
      return melhor
    }

    // ------------------------------------------------------------------
    // ÍNDICES POR TIME
    // ------------------------------------------------------------------
    const times = app.findRecordsByFilter('teams', '', '', 500, 0)
    const dealsPorTeam = {}
    const studentsPorTeam = {}
    const fundadorasPorTeam = {}

    const carregarDeals = (teamId) => {
      if (dealsPorTeam[teamId]) return dealsPorTeam[teamId]
      const mapa = {}
      try {
        const deals = app.findRecordsByFilter('deals', 'team = {:t}', '', 0, 0, { t: teamId })
        for (let i = 0; i < deals.length; i++) {
          const d = deals[i]
          const k = chave(d.getString('contact_phone'))
          if (!k) continue
          if (!mapa[k]) mapa[k] = []
          mapa[k].push(d)
        }
      } catch (e) {
        console.log('0085: deals de ' + teamId + ': ' + e.message)
      }
      dealsPorTeam[teamId] = mapa
      return mapa
    }

    const carregarStudents = (teamId) => {
      if (studentsPorTeam[teamId]) return studentsPorTeam[teamId]
      const mapa = {}
      try {
        const st = app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, { t: teamId })
        for (let i = 0; i < st.length; i++) {
          const nomePai = limparNome(st[i].getString('father_name'))
          const nomeMae = limparNome(st[i].getString('mother_name'))
          const telPai = chave(st[i].getString('father_phone'))
          const telMae = chave(st[i].getString('mother_phone'))
          if (telPai && nomePai && !ehGenerico(nomePai) && !mapa[telPai]) mapa[telPai] = nomePai
          if (telMae && nomeMae && !ehGenerico(nomeMae) && !mapa[telMae]) mapa[telMae] = nomeMae
        }
      } catch (e) {
        console.log('0085: students de ' + teamId + ': ' + e.message)
      }
      studentsPorTeam[teamId] = mapa
      return mapa
    }

    const carregarFundadoras = (teamId) => {
      if (fundadorasPorTeam[teamId]) return fundadorasPorTeam[teamId]
      const mapa = {}
      try {
        const ff = app.findRecordsByFilter('founding_families', 'team = {:t}', '', 0, 0, {
          t: teamId,
        })
        for (let i = 0; i < ff.length; i++) {
          const telMae = chave(ff[i].getString('mother_phone'))
          const telPai = chave(ff[i].getString('father_phone'))
          const nomeMae = limparNome(ff[i].getString('mother_name'))
          const nomePai = limparNome(ff[i].getString('father_name'))
          if (telMae && nomeMae && !ehGenerico(nomeMae) && !mapa[telMae]) mapa[telMae] = nomeMae
          if (telPai && nomePai && !ehGenerico(nomePai) && !mapa[telPai]) mapa[telPai] = nomePai
        }
      } catch (_) {}
      fundadorasPorTeam[teamId] = mapa
      return mapa
    }

    /** Melhor nome derivado das fontes, na ordem (b)→(f). */
    const melhorNomeDasFontes = (teamId, k) => {
      // (b) deals.contact_name
      const dealsDoNumero = carregarDeals(teamId)[k] || []
      const deal = melhorDeal(dealsDoNumero)
      if (deal && deal.nome && !ehGenerico(deal.nome)) {
        return { nome: limparNome(deal.nome), nivel: NIVEL.forte, dealId: deal.dealId }
      }
      // (c) students (mãe/pai por telefone)
      const nomeSt = carregarStudents(teamId)[k]
      if (nomeSt) return { nome: nomeSt, nivel: NIVEL.forte, dealId: '' }
      // (d) founding_families
      const nomeFf = carregarFundadoras(teamId)[k]
      if (nomeFf) return { nome: nomeFf, nivel: NIVEL.forte, dealId: '' }
      // (e) perfil do WhatsApp — display_name da conversa casada (não genérico)
      let nomePerfil = ''
      try {
        const convs = app.findRecordsByFilter('whatsapp_conversations', 'team = {:t}', '', 0, 0, {
          t: teamId,
        })
        for (let i = 0; i < convs.length; i++) {
          if (chave(convs[i].getString('phone_number')) !== k) continue
          const dn = limparNome(convs[i].getString('display_name') || '')
          if (dn && !ehGenerico(dn)) {
            nomePerfil = dn
            break
          }
        }
      } catch (_) {}
      if (nomePerfil) return { nome: nomePerfil, nivel: NIVEL.perfil, dealId: '' }
      // (f) título do deal sem o prefixo "Família " — último recurso
      if (deal && deal.nome && /^Família /i.test(deal.nome)) {
        return {
          nome: limparNome(deal.nome.replace(/^Família /i, '')),
          nivel: NIVEL.perfil,
          dealId: deal.dealId,
        }
      }
      // (g) vazio
      return { nome: '', nivel: NIVEL.nada, dealId: '' }
    }

    // ------------------------------------------------------------------
    // REPARO
    // ------------------------------------------------------------------
    const todos = app.findRecordsByFilter('contacts', '', '', 0, 0)
    let mudados = 0
    const exemplos = []

    for (let i = 0; i < todos.length; i++) {
      const rec = todos[i]
      try {
        const phones = lerJson(rec.get('phones')) || []
        if (!phones.length) continue
        const k = chave(phones[0])
        const teamId = rec.getString('team')
        const nomeAtual = String(rec.get('canonical_name') || '').trim()
        const nivelAtual = nivelDoAtual(nomeAtual)
        const emojiAtual = temEmoji(nomeAtual)

        const escolha = melhorNomeDasFontes(teamId, k)
        let novoNome = escolha.nome

        // (a) edição manual: nome atual forte e fonte nova é só perfil → mantém.
        if (nivelAtual === NIVEL.forte && escolha.nivel === NIVEL.perfil) {
          novoNome = emojiAtual ? limparNome(nomeAtual) : nomeAtual
        }

        // fonte forte → fonte forte: só troca se o atual era genérico/emoji
        if (
          nivelAtual === NIVEL.forte &&
          escolha.nivel === NIVEL.forte &&
          novoNome &&
          novoNome !== nomeAtual
        ) {
          if (!ehGenerico(nomeAtual) && !emojiAtual) novoNome = nomeAtual
        }

        if (novoNome && temEmoji(novoNome)) novoNome = limparNome(novoNome)

        if (novoNome && ehGenerico(novoNome) && !ehGenerico(nomeAtual) && !emojiAtual) {
          novoNome = nomeAtual // nunca troca um nome real por um genérico
        }

        // GUARDA: nunca deixa VAZIO um nome que já existia (fonte fraca não
        // apaga) — sem isso, uma fonte ausente limparia nomes legítimos.
        if (!novoNome && nomeAtual && !ehGenerico(nomeAtual) && !emojiAtual) {
          novoNome = nomeAtual
        }

        if (novoNome === nomeAtual) {
          // idempotência natural
          continue
        }
        rec.set('canonical_name', novoNome)
        if (escolha.dealId) {
          try {
            if (!rec.get('deal')) rec.set('deal', escolha.dealId)
          } catch (_) {}
        }
        app.save(rec)
        mudados++
        if (exemplos.length < 8) {
          exemplos.push({
            id: rec.id,
            phones: phones.join(','),
            antes: nomeAtual || '(vazio)',
            depois: novoNome || '(vazio)',
          })
        }
      } catch (e) {
        console.log('0085: falha no contato ' + rec.id + ': ' + e.message)
      }
    }

    console.log('0085: ' + mudados + ' contatos corrigidos (idempotente)')
    for (let i = 0; i < exemplos.length; i++) {
      console.log(
        '0085: exemplo ' +
          exemplos[i].id +
          ' [' +
          exemplos[i].phones +
          '] ' +
          exemplos[i].antes +
          ' → ' +
          exemplos[i].depois,
      )
    }
  },
  (app) => {
    // Reparo de dados: reversão manual, nada é apagado aqui.
  },
)
