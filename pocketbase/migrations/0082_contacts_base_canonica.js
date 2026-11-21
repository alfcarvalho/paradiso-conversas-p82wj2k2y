/// <reference path="../pb_data/types.d.ts" />

// 0082 — Coleção canônica `contacts` (1 registro por pessoa) + população
// idempotente a partir do que já existe (decisão: comunicação é a função
// principal; nome + telefone são a base central; crianças NUNCA entram aqui —
// students segue base à parte, ligada ao responsável).
//
// O QUE CRIA
// ----------
// contacts:
//   canonical_name  (text)  — ÚNICO campo de nome da pessoa. Pode ficar vazio:
//                             contato sem nome (só número) é comum.
//   phones          (json)  — array de telefones normalizados (só dígitos);
//                             o PRIMEIRO é o principal. Sempre ≥ 1.
//   origin          (select: whatsapp/import/manual)
//   source_refs     (json)  — de onde veio cada pedaço: [{ type: 'conversa' |
//                             'deal' | 'students' | 'founding_families', id }]
//   deal            (relation → deals, opcional) — ponte para o CRM futuro.
//   team            (relation → teams, obrigatório)
// Regras de acesso: mesmo padrão do time (0071) — membros do time leem/escrevem.
//
// POPULAÇÃO (idempotente, roda para todos os times)
// --------------------------------------------------
// 1. Toda whatsapp_conversations vira contato — mesmo sem nome (só número).
// 2. Enriquecimento: número (últimos 8 dígitos, critério do inbox) casando com
//    deals → canonical_name = contact_name || title; com students (pai/mãe por
//    telefone) e founding_families onde casar → nome só preenche quando o atual
//    é vazio/genérico (nível de confiança: base CRM > students > fundadoras >
//    perfil do WhatsApp, que só preenche quando NÃO há nada).
// 3. NUNCA 2 contatos para o mesmo número: antes de criar, busca por telefone
//    com findRecordsByFilter (findRecordsByFilter + length — o padrão seguro
//    deste projeto; findFirstRecordByData é não-confiável nesta JSVM).
// 4. PocketBase devolve campos json como BYTES: todo json é decodificado
//    (UTF-8) antes de parsear.
//
// IDEMPOTENTE: roda de novo e não duplica nada; no-op em banco vazio.
// NÃO toca em automations_enabled, crons, agente, regras de tags ou deals.

migrate(
  (app) => {
    const temContatos = (() => {
      try {
        app.findCollectionByNameOrId('contacts')
        return true
      } catch (_) {
        return false
      }
    })()

    // ------------------------------------------------------------------
    // 1. COLEÇÃO
    // ------------------------------------------------------------------
    // Regra de acesso padrão do projeto (0071): membro do time acessa.
    const REGRA_TIME = 'team.team_members_via_team.user ?= @request.auth.id'

    let contactsCol = null
    if (!temContatos) {
      const teamsCol = app.findCollectionByNameOrId('teams')
      const dealsCol = app.findCollectionByNameOrId('deals')
      contactsCol = new Collection({
        name: 'contacts',
        type: 'base',
        listRule: REGRA_TIME,
        viewRule: REGRA_TIME,
        createRule: REGRA_TIME,
        updateRule: REGRA_TIME,
        deleteRule: REGRA_TIME,
        fields: [
          { name: 'canonical_name', type: 'text' },
          {
            name: 'phones',
            type: 'json',
            maxSize: 2000000,
          },
          {
            name: 'origin',
            type: 'select',
            values: ['whatsapp', 'import', 'manual'],
            maxSelect: 1,
          },
          { name: 'source_refs', type: 'json', maxSize: 2000000 },
          {
            name: 'deal',
            type: 'relation',
            collectionId: dealsCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'team',
            type: 'relation',
            collectionId: teamsCol.id,
            cascadeDelete: true,
            required: true,
            maxSelect: 1,
          },
        ],
      })
      app.save(contactsCol)
      console.log('0082: coleção contacts criada')
    } else {
      contactsCol = app.findCollectionByNameOrId('contacts')
      console.log('0082: coleção contacts já existe — seguindo para a população')
    }

    // ------------------------------------------------------------------
    // HELPERS
    // ------------------------------------------------------------------
    /** Últimos 8 dígitos — o mesmo critério de casamento do inbox. */
    const chave = (telefone) => {
      const d = String(telefone || '').replace(/\D/g, '')
      return d.length >= 8 ? d.slice(-8) : d
    }

    /** json do PocketBase pode virar BYTES: decodifica UTF-8 antes de parsear. */
    const lerJson = (valor) => {
      if (valor === null || valor === undefined) return null
      let txt = valor
      try {
        if (valor instanceof ArrayBuffer) txt = new TextDecoder('utf-8').decode(valor)
        else if (typeof valor === 'string') txt = valor
        else return valor
      } catch (_) {
        return null
      }
      if (typeof txt !== 'string' || !txt) return null
      try {
        return JSON.parse(txt)
      } catch (_) {
        return null
      }
    }

    const NIVEIS = { nada: 0, whatsapp: 1, fundadoras: 2, students: 3, deal: 4 }
    const nivelDo = (nome) => {
      const n = String(nome || '').trim()
      if (!n) return NIVEIS.nada
      if (/^Contato \+/i.test(n)) return NIVEIS.whatsapp
      if (/^Lead WhatsApp/i.test(n)) return NIVEIS.deal // genérico, mas veio do CRM
      return NIVEIS.deal
    }

    /** Índice: chave de 8 dígitos → contato (não duplica por número). */
    const indicePorChave = {}
    const carregarIndice = () => {
      const todos = app.findRecordsByFilter('contacts', '', '', 0, 0)
      for (let i = 0; i < todos.length; i++) {
        const c = todos[i]
        const phones = lerJson(c.get('phones')) || []
        for (let p = 0; p < phones.length; p++) {
          const k = chave(phones[p])
          if (k && !indicePorChave[k]) indicePorChave[k] = c
        }
      }
    }
    carregarIndice()

    /** Busca (ou cria) o contato do time para a chave de telefone. */
    const contatoDe = (teamId, telefone, opts) => {
      const k = chave(telefone)
      if (!k) return null
      if (indicePorChave[k]) return indicePorChave[k]
      // Double-check no banco (pode ter sido criado fora deste índice).
      try {
        const todos = app.findRecordsByFilter('contacts', '', '', 0, 0)
        for (let i = 0; i < todos.length; i++) {
          const phones = lerJson(todos[i].get('phones')) || []
          for (let p = 0; p < phones.length; p++) {
            if (chave(phones[p]) === k) {
              indicePorChave[k] = todos[i]
              return todos[i]
            }
          }
        }
      } catch (_) {}
      const rec = new Record(contactsCol)
      rec.set('team', teamId)
      // Telefone normalizado: só dígitos (sem +55, sem pontuação) — o mesmo
      // formato que `chave` usa, para a busca por existência casar sempre.
      rec.set('phones', [k])
      rec.set('canonical_name', (opts && opts.nome) || '')
      rec.set('origin', (opts && opts.origin) || 'whatsapp')
      rec.set('source_refs', (opts && opts.refs) || [])
      try {
        app.save(rec)
      } catch (e) {
        console.log('0082: falha ao criar contato (' + k + '): ' + e.message)
        return null
      }
      indicePorChave[k] = rec
      return rec
    }

    const addRef = (rec, tipo, id) => {
      try {
        const refs = lerJson(rec.get('source_refs')) || []
        const jaTem = refs.some((r) => r && r.type === tipo && r.id === id)
        if (jaTem) return
        refs.push({ type: tipo, id: id })
        rec.set('source_refs', refs)
      } catch (_) {}
    }

    /** Grava o nome só se é MELHOR que o atual (nunca rebaixa um nome). */
    const melhorarNome = (rec, nome) => {
      try {
        const atual = String(rec.get('canonical_name') || '').trim()
        const novo = String(nome || '').trim()
        if (!novo) return
        if (nivelDo(novo) > nivelDo(atual)) rec.set('canonical_name', novo)
      } catch (_) {}
    }

    const salvarSeMudou = (rec) => {
      try {
        app.save(rec)
      } catch (e) {
        console.log('0082: falha ao salvar contato ' + rec.id + ': ' + e.message)
      }
    }

    // ------------------------------------------------------------------
    // 2. POPULAÇÃO
    // ------------------------------------------------------------------
    const times = app.findRecordsByFilter('teams', '', '', 500, 0)
    let criados = 0
    let enriquecidos = 0

    // Índices por time (lazy): deals, students e fundadoras do time.
    const dealsPorTeam = {}
    const studentsPorTeam = {}
    const fundadorasPorTeam = {}
    const carregarDeals = (teamId) => {
      if (dealsPorTeam[teamId]) return dealsPorTeam[teamId]
      const mapa = {}
      try {
        const deals = app.findRecordsByFilter('deals', 'team = {:t}', '', 0, 0, { t: teamId })
        for (let i = 0; i < deals.length; i++) {
          const deal = deals[i]
          const k = chave(deal.getString('contact_phone'))
          if (!k) continue
          // Melhor nome do deal: contact_name (pessoa) > mother_name >
          // father_name > child_name > title (família). Nunca "Lead WhatsApp…".
          const nomeDeal =
            [
              deal.getString('contact_name'),
              deal.getString('mother_name'),
              deal.getString('father_name'),
              deal.getString('child_name'),
              deal.getString('title'),
            ]
              .map((n) => String(n || '').trim())
              .filter((n) => n && !/^Lead WhatsApp/i.test(n))[0] || ''
          const atual = mapa[k]
          const ranking = (n) => (n ? 1 : 0) + (n && /^Família /i.test(n) ? 0.5 : 0)
          if (!atual) {
            mapa[k] = { nome: nomeDeal, dealId: deal.id }
          } else if (ranking(nomeDeal) > ranking(atual.nome)) {
            mapa[k] = { nome: nomeDeal, dealId: deal.id }
          }
        }
      } catch (e) {
        console.log('0082: deals de ' + teamId + ': ' + e.message)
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
          const nomePai = st[i].getString('father_name') || ''
          const nomeMae = st[i].getString('mother_name') || ''
          const telPai = chave(st[i].getString('father_phone'))
          const telMae = chave(st[i].getString('mother_phone'))
          if (telPai && nomePai && !mapa[telPai]) mapa[telPai] = nomePai
          if (telMae && nomeMae && !mapa[telMae]) mapa[telMae] = nomeMae
        }
      } catch (e) {
        console.log('0082: students de ' + teamId + ': ' + e.message)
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
          const nomeMae = ff[i].getString('mother_name') || ''
          const nomePai = ff[i].getString('father_name') || ''
          if (telMae && nomeMae && !mapa[telMae]) mapa[telMae] = nomeMae
          if (telPai && nomePai && !mapa[telPai]) mapa[telPai] = nomePai
        }
      } catch (e) {
        // founding_families pode não existir em outros times — sem problema.
      }
      fundadorasPorTeam[teamId] = mapa
      return mapa
    }

    for (let t = 0; t < times.length; t++) {
      const teamId = times[t].id

      // ---------- 2a. Conversas → contatos ----------
      let conversas = []
      try {
        conversas = app.findRecordsByFilter('whatsapp_conversations', 'team = {:t}', '', 0, 0, {
          t: teamId,
        })
      } catch (e) {
        console.log('0082: conversas de ' + teamId + ': ' + e.message)
      }
      for (let i = 0; i < conversas.length; i++) {
        const conv = conversas[i]
        const tel = conv.getString('phone_number')
        const k = chave(tel)
        if (!k) continue

        const dealInfo = carregarDeals(teamId)[k]
        const rec = contatoDe(teamId, tel, {
          // Perfil do WhatsApp (display_name genérico "Contato +55…") NUNCA
          // vira nome canônico quando há qualquer coisa melhor: aí entra vazio.
          nome: !/^Contato \+/i.test(conv.getString('display_name') || '')
            ? conv.getString('display_name')
            : '',
          origin: 'whatsapp',
          refs: [{ type: 'conversa', id: conv.id }],
        })
        if (!rec) continue
        if (rec.isNew()) criados++

        addRef(rec, 'conversa', conv.id)
        if (dealInfo) {
          addRef(rec, 'deal', dealInfo.dealId)
          if (dealInfo.nome) melhorarNome(rec, dealInfo.nome)
          try {
            if (!rec.get('deal')) rec.set('deal', dealInfo.dealId)
          } catch (_) {}
        }
        const nomeStudents = carregarStudents(teamId)[k]
        if (nomeStudents) {
          addRef(rec, 'students', teamId + ':students')
          melhorarNome(rec, nomeStudents)
        }
        const nomeFf = carregarFundadoras(teamId)[k]
        if (nomeFf) {
          addRef(rec, 'founding_families', teamId + ':ff')
          melhorarNome(rec, nomeFf)
        }
        salvarSeMudou(rec)
        enriquecidos++
      }

      // ---------- 2b. students/fundadoras SEM conversa → contatos ----------
      const stMapa = carregarStudents(teamId)
      const chavesSt = Object.keys(stMapa)
      for (let i = 0; i < chavesSt.length; i++) {
        const k = chavesSt[i]
        if (indicePorChave[k]) continue
        const rec = contatoDe(teamId, k, {
          nome: stMapa[k],
          origin: 'import',
          refs: [{ type: 'students', id: teamId + ':students' }],
        })
        if (rec && rec.isNew()) criados++
      }
      const ffMapa = carregarFundadoras(teamId)
      const chavesFf = Object.keys(ffMapa)
      for (let i = 0; i < chavesFf.length; i++) {
        const k = chavesFf[i]
        if (indicePorChave[k]) continue
        const rec = contatoDe(teamId, k, {
          nome: ffMapa[k],
          origin: 'import',
          refs: [{ type: 'founding_families', id: teamId + ':ff' }],
        })
        if (rec && rec.isNew()) criados++
      }
    }

    console.log(
      '0082: ' +
        criados +
        ' contatos criados, ' +
        enriquecidos +
        ' conversas casadas (idempotente)',
    )
  },
  (app) => {
    // A coleção permanece (reversível manualmente; nada é apagado aqui).
  },
)
