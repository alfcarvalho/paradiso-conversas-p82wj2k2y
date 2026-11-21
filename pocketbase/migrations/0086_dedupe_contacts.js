/// <reference path="../pb_data/types.d.ts" />

// 0086 — DEDUPE de `contacts`: 1 registro por team + chave de telefone (últimos
// 8 dígitos).
//
// A migração de reparo 0085 rodou duas vezes no ambiente e DUPLICOU registros:
// cada telefone passou a ter 2 contatos (mesmo team, mesmos phones, mesmo
// canonical_name, ids diferentes). Provas: 1vssga15v063w3d ("Alfredo Assis de
// Carvalho", 81727328) e o do 82053058 ("Lourença") existem em pares.
//
// REGRA: agrupa por team + chave de 8 dígitos; mantém 1 registro — o MAIS RICO:
//   1. tem `deal` preenchido (+10) ou algum irmão do grupo tem (herda);
//   2. `source_refs` mais longos (+1 por ref);
//   3. `canonical_name` não-genérico (+5);
//   desempate final: registro mais antigo (created vazio = mais antigo — a 0084
//   migrou os autodates, mas registros antigos podem não ter data).
//
// ANTES DE EXCLUIR, consolida no sobrevivente:
//   - phones: união de todas as chaves do grupo (sem duplicar);
//   - source_refs: união dos arrays;
//   - deal: herda do irmão se o sobrevivente não tem;
//   - canonical_name: herda do irmão se o sobrevivente está vazio/genérico
//     (nunca rebaixa um nome real).
//
// Nenhuma coleção referencia `contacts` por relation (verificado no esquema
// vivo) — deals são ligados ao contato só pelo TELEFONE, então consolidar os
// phones no sobrevivente mantém o casamento do inbox e do webhook intactos.
//
// IDEMPOTENTE: na segunda execução nenhum grupo tem >1 registro — nada muda.
//
// ARMADILHA DO PROJETO: campo json (phones/source_refs) chega como BYTES
// (array de números) — ler SEM decodificar UTF-8 produz chave que não casa.
// Mesma leitura da 0085/webhook. Não toca em automations_enabled, crons,
// agente, tags, deals nem no motor do bot.

migrate(
  (app) => {
    let temContatos = true
    try {
      app.findCollectionByNameOrId('contacts')
    } catch (_) {
      temContatos = false
    }
    if (!temContatos) {
      console.log('0086: coleção contacts não existe — nada a deduplicar')
      return
    }

    // ------------------------------------------------------------------
    // HELPERS (mesmos da 0085)
    // ------------------------------------------------------------------
    const chave = (telefone) => {
      const d = String(telefone || '').replace(/\D/g, '')
      return d.length >= 8 ? d.slice(-8) : d
    }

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

    const ehGenerico = (n) =>
      !n || /^Contato \+/i.test(n) || /^Lead WhatsApp/i.test(n) || /^Família /.test(n)

    const RE_EMOJI = new RegExp(
      '[\\u203C-\\u3299\\u{1F000}-\\u{1FAFF}\\u{FE00}-\\u{FE0F}\\u{1F1E6}-\\u{1F1FF}]|\\u200D',
      'gu',
    )
    const limparNome = (s) =>
      String(s || '')
        .replace(RE_EMOJI, '')
        .replace(/\s{2,}/g, ' ')
        .trim()

    /** created como timestamp para desempate; vazio = 0 (mais antigo). */
    const tsCreated = (rec) => {
      try {
        const s = String(rec.getDateTime('created') || '')
        if (!s) return 0
        const t = Date.parse(s.endsWith('Z') ? s : s.replace(' ', 'T') + 'Z')
        return isNaN(t) ? 0 : t
      } catch (_) {
        return 0
      }
    }

    // ------------------------------------------------------------------
    // AGRUPAMENTO por team + chave de 8 dígitos
    // ------------------------------------------------------------------
    // Nesta JSVM não existe app.count — a contagem é o length da varredura.
    const totalAntes = app.findRecordsByFilter('contacts', '', '', 0, 0).length
    const todos = app.findRecordsByFilter('contacts', '', '', 0, 0)

    /** mapa "team|chave" → [registros] */
    const grupos = {}
    for (let i = 0; i < todos.length; i++) {
      const rec = todos[i]
      try {
        const phones = lerJson(rec.get('phones')) || []
        const teamId = rec.getString('team')
        const vistas = {}
        for (let p = 0; p < phones.length; p++) {
          const k = chave(phones[p])
          if (k && !vistas[k]) vistas[k] = true
        }
        const chaves = Object.keys(vistas)
        // contato sem telefone nenhum: agrupa por id (não participa de dedupe)
        if (!chaves.length) continue
        for (let c = 0; c < chaves.length; c++) {
          const gk = teamId + '|' + chaves[c]
          if (!grupos[gk]) grupos[gk] = []
          if (grupos[gk].indexOf(rec) === -1) grupos[gk].push(rec)
        }
      } catch (e) {
        console.log('0086: falha lendo contato ' + rec.id + ': ' + e.message)
      }
    }

    // ------------------------------------------------------------------
    // DEDUPE
    // ------------------------------------------------------------------
    let excluidos = 0
    let consolidados = 0
    const exemplos = []

    for (const gk in grupos) {
      const grupo = grupos[gk]
      if (grupo.length <= 1) continue

      // Sobrevivente: mais rico, desempate pelo mais antigo.
      let melhor = null
      let melhorScore = -Infinity
      for (let i = 0; i < grupo.length; i++) {
        const r = grupo[i]
        let refs = 0
        try {
          refs = (lerJson(r.get('source_refs')) || []).length
        } catch (_) {}
        const temDeal = String(r.get('deal') || '') ? 1 : 0
        const nome = limparNome(r.getString('canonical_name'))
        const score =
          temDeal * 10 + refs + (nome && !ehGenerico(nome) ? 5 : 0) - tsCreated(r) / 1e15
        if (score > melhorScore) {
          melhorScore = score
          melhor = r
        }
      }
      if (!melhor) continue

      // Consolidação: união de phones/source_refs + herança de deal/nome.
      const chavesGrupo = {}
      let dealHerdo = ''
      let nomeHerdo = ''
      for (let i = 0; i < grupo.length; i++) {
        const r = grupo[i]
        if (r.id === melhor.id) continue
        try {
          const phones = lerJson(r.get('phones')) || []
          for (let p = 0; p < phones.length; p++) {
            const k = chave(phones[p])
            if (k) chavesGrupo[k] = true
          }
        } catch (_) {}
        if (!dealHerdo) {
          try {
            dealHerdo = String(r.get('deal') || '')
          } catch (_) {}
        }
        const nm = limparNome(r.getString('canonical_name'))
        if (!nomeHerdo && nm && !ehGenerico(nm)) nomeHerdo = nm
      }
      try {
        const phonesMinha = lerJson(melhor.get('phones')) || []
        for (let p = 0; p < phonesMinha.length; p++) {
          const k = chave(phonesMinha[p])
          if (k) chavesGrupo[k] = true
        }
      } catch (_) {}

      const mudou = { phones: false, refs: false, deal: false, nome: false }
      try {
        const novaLista = Object.keys(chavesGrupo)
        const antigaLista = (lerJson(melhor.get('phones')) || []).map(chave)
        if (novaLista.join(',') !== antigaLista.filter(Boolean).sort().join(',')) {
          melhor.set('phones', novaLista)
          mudou.phones = true
        }
      } catch (_) {}
      if (dealHerdo && !String(melhor.get('deal') || '')) {
        melhor.set('deal', dealHerdo)
        mudou.deal = true
      }
      const nomeMelhor = limparNome(melhor.getString('canonical_name'))
      if (nomeHerdo && (!nomeMelhor || ehGenerico(nomeMelhor))) {
        melhor.set('canonical_name', nomeHerdo)
        mudou.nome = true
      }
      // source_refs: união (herança dos excluídos)
      try {
        const uniao = {}
        const adicionar = (refs) => {
          for (let i = 0; i < refs.length; i++) {
            const r = refs[i]
            if (r && typeof r === 'object') uniao[JSON.stringify(r)] = r
          }
        }
        adicionar(lerJson(melhor.get('source_refs')) || [])
        for (let i = 0; i < grupo.length; i++) {
          if (grupo[i].id === melhor.id) continue
          adicionar(lerJson(grupo[i].get('source_refs')) || [])
        }
        const listaUniao = Object.keys(uniao).map((kk) => uniao[kk])
        if (listaUniao.length > (lerJson(melhor.get('source_refs')) || []).length) {
          melhor.set('source_refs', listaUniao)
          mudou.refs = true
        }
      } catch (_) {}

      if (mudou.phones || mudou.refs || mudou.deal || mudou.nome) {
        try {
          app.save(melhor)
          consolidados++
        } catch (e) {
          console.log('0086: falha consolidando ' + melhor.id + ': ' + e.message)
          continue // não exclui irmãos se a consolidação falhou
        }
      }

      // Exclusão dos duplicados (depois da consolidação)
      for (let i = 0; i < grupo.length; i++) {
        const r = grupo[i]
        if (r.id === melhor.id) continue
        try {
          app.delete(r)
          excluidos++
          if (exemplos.length < 8) {
            exemplos.push({
              grupo: gk,
              mantido: melhor.id,
              excluido: r.id,
              nome: nomeHerdo || limparNome(melhor.getString('canonical_name')) || '(vazio)',
            })
          }
        } catch (e) {
          console.log('0086: falha excluindo ' + r.id + ': ' + e.message)
        }
      }
    }

    const totalDepois = app.findRecordsByFilter('contacts', '', '', 0, 0).length
    console.log(
      '0086: dedupe contacts — antes: ' +
        totalAntes +
        ' | depois: ' +
        totalDepois +
        ' | excluídos: ' +
        excluidos +
        ' | consolidados: ' +
        consolidados,
    )
    for (let i = 0; i < exemplos.length; i++) {
      console.log(
        '0086: ' +
          exemplos[i].grupo +
          ' mantido=' +
          exemplos[i].mantido +
          ' excluído=' +
          exemplos[i].excluido +
          ' nome=' +
          exemplos[i].nome,
      )
    }
  },
  (app) => {
    // Dedupe de dados: reversão manual — os registros excluídos não são recriados.
  },
)
