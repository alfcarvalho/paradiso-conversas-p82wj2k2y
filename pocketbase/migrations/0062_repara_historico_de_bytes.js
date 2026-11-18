// Repara o histórico das conversas ANTIGAS que a 0054 não pegou
// (relato de 18/11/2026: Família Voar, Kênia, Souto e Sebastiana com
// `message_count: 60` e bolhas repetidas no inbox do /whatsapp).
//
// FORMATO CORROMPIDO ENCONTRADO NO BANCO (verificado por db_query):
//   `messages_history` (campo json) começa com uma sequência CSV de CÓDIGOS DE
//   BYTE UTF-8 do JSON do histórico verdadeiro — ex.:
//     [105,108,121,34,44,34,116,101,120,116,34,58,34,79,108,195,161,...,
//      {"s...  ← e depois objetos de mensagem anexados por cima
//   É o defeito clássico de ler campo json com `JSON.parse(JSON.stringify(raw))`:
//   com bytes isso devolve o próprio array de números, a mensagem nova é
//   empurrada nele, o cron corta em 60 e grava de volta — o histórico verdadeiro
//   fica "achatado" em bytes no começo e os duplicados acumulam depois.
//
// O QUE ESTA MIGRATION FAZ, em cada conversa:
//   1. Interpreta o campo cru com parser tolerante: decodifica blocos de bytes
//      UTF-8 de volta para JSON e reintegra essas mensagens na ordem original,
//      junto com os objetos de mensagem que estavam anexados.
//   2. Descarta entrada sem texto (bolha vazia — o "tique").
//   3. Deduplica a mensagem de saída repetida do gatilho pós-visita
//      ("Oi! Aqui é a secretaria da escola…"), mantendo a 1ª ocorrência.
//      Mensagens da família NUNCA são descartadas.
//   4. Recalcula `message_count`, `last_message` e `last_message_at` com base
//      no histórico resultante.
//
// Idempotente: numa segunda execução nada muda (não há mais bytes nem
// duplicata). NÃO toca em `reengagement_sent_at`, no cron de automações e
// tampouco no encerramento do bot. Conversa irreparável não é apagada: o que
// for ilegível é descartado, a conversa fica com o que deu para recuperar.

migrate(
  (app) => {
    const MSG_POS_VISITA = 'Oi! Aqui é a secretaria da escola.'

    const decodificarBytes = (h) => {
      let s = ''
      for (let i = 0; i < h.length; i++) {
        const b = h[i]
        if (b < 0x80) s += String.fromCharCode(b)
        else if (b >= 0xc0 && b < 0xe0 && i + 1 < h.length) {
          s += String.fromCharCode(((b & 0x1f) << 6) | (h[i + 1] & 0x3f))
          i += 1
        } else if (b >= 0xe0 && b < 0xf0 && i + 2 < h.length) {
          s += String.fromCharCode(
            ((b & 0x0f) << 12) | ((h[i + 1] & 0x3f) << 6) | (h[i + 2] & 0x3f),
          )
          i += 2
        } else if (b >= 0xf0 && i + 3 < h.length) {
          const cp =
            ((b & 0x07) << 18) |
            ((h[i + 1] & 0x3f) << 12) |
            ((h[i + 2] & 0x3f) << 6) |
            (h[i + 3] & 0x3f)
          const c2 = cp - 0x10000
          s += String.fromCharCode(0xd800 + (c2 >> 10), 0xdc00 + (c2 & 0x3ff))
          i += 3
        } else i += 1
      }
      return s
    }

    // Absorve o valor (string, array de bytes, array misto ou objeto) e
    // devolve, em ordem, toda mensagem recuperável.
    const absorver = (valor, saida) => {
      if (valor === null || valor === undefined) return
      if (typeof valor === 'string') {
        try {
          absorver(JSON.parse(valor), saida)
        } catch (_) {}
        return
      }
      if (!Array.isArray(valor)) {
        if (typeof valor === 'object' && (valor.text || valor.sender)) saida.push(valor)
        return
      }
      let bloco = []
      const despejar = () => {
        if (!bloco.length) return
        const copia = bloco
        bloco = []
        try {
          absorver(JSON.parse(decodificarBytes(copia)), saida)
        } catch (_) {
          // bloco truncado/ilegível: descarta, sem quebrar a migration
        }
      }
      for (let i = 0; i < valor.length; i++) {
        const item = valor[i]
        if (typeof item === 'number') {
          bloco.push(item)
          continue
        }
        despejar()
        if (item && typeof item === 'object' && !Array.isArray(item)) saida.push(item)
        else if (typeof item === 'string') absorver(item, saida)
        else if (Array.isArray(item)) absorver(item, saida)
      }
      despejar()
    }

    const normalizar = (mensagens) => {
      const limpo = []
      const vistosSaida = {}
      for (let i = 0; i < mensagens.length; i++) {
        const m = mensagens[i]
        if (!m || typeof m !== 'object' || Array.isArray(m)) continue
        const texto = ('' + (m.text || '')).trim()
        if (!texto) continue // bolha vazia: o "tique"
        const quem = m.sender === 'family' || m.sender === 'bot' ? m.sender : 'human'
        // Deduplica SOMENTE a mensagem de saída do gatilho pós-visita; a
        // família nunca perde mensagem.
        if (quem !== 'family' && texto.indexOf(MSG_POS_VISITA) === 0) {
          if (vistosSaida[texto]) continue
          vistosSaida[texto] = true
        }
        limpo.push({ sender: quem, text: texto, timestamp: m.timestamp || '' })
      }
      return limpo
    }

    let reparadas = 0
    let historicoAntes = 0
    let historicoDepois = 0
    const nomes = []

    const conversas = app.findRecordsByFilter('whatsapp_conversations', 'id != ""', '', 5000, 0)
    for (let i = 0; i < conversas.length; i++) {
      const conv = conversas[i]
      let bruto = null
      try {
        bruto = conv.get('messages_history')
      } catch (_) {
        continue
      }
      if (!bruto) continue

      const cru = Array.isArray(bruto)
        ? bruto.length
        : typeof bruto === 'string'
          ? (() => {
              try {
                const p = JSON.parse(bruto)
                return Array.isArray(p) ? p.length : 1
              } catch (_) {
                return 1
              }
            })()
          : 1

      // Já está em formato sadio de objetos? Nada a reparar (idempotência).
      const jaSadio =
        Array.isArray(bruto) &&
        cru > 0 &&
        bruto.every((m) => m && typeof m === 'object' && !Array.isArray(m))

      const mensagens = []
      try {
        absorver(bruto, mensagens)
      } catch (errParse) {
        console.log('0062: erro ao interpretar conversa ' + conv.id + ': ' + errParse.message)
        continue
      }
      const limpo = normalizar(mensagens)

      // Marca de conversa corrompida: campo json entregue como bytes, ou
      // message_count inflado (> 60 é impossível de escrito sadio, o teto do
      // motor é 60).
      const contagem = conv.getInt('message_count')
      const precisa = !jaSadio || cru !== limpo.length || limpo.length !== contagem || contagem > 60

      if (!precisa) continue

      historicoAntes += cru
      historicoDepois += limpo.length
      reparadas++
      if (nomes.length < 20) {
        nomes.push((conv.getString('family_name') || conv.id) + ': ' + cru + '→' + limpo.length)
      }

      let last = ''
      let lastAt = ''
      for (let m = limpo.length - 1; m >= 0; m--) {
        if (limpo[m].text) {
          last = limpo[m].text
          lastAt = limpo[m].timestamp || ''
          break
        }
      }

      try {
        conv.set('messages_history', limpo.length > 0 ? limpo : [])
        conv.set('message_count', limpo.length)
        if (last) {
          conv.set('last_message', last.slice(0, 500))
          if (lastAt) {
            try {
              const d = new Date(lastAt)
              if (!isNaN(d.getTime())) conv.set('last_message_at', d.toISOString())
            } catch (_) {}
          }
        }
        app.save(conv)
      } catch (errSave) {
        console.log('0062: falha ao salvar conversa ' + conv.id + ': ' + errSave.message)
      }
    }

    console.log('0062: ' + reparadas + ' conversa(s) reparada(s); ' + nomes.join(' | '))
    console.log('0062: entradas de histórico ' + historicoAntes + ' → ' + historicoDepois)
  },
  (app) => {
    // Nada a desfazer: as bolhas eram lixo de um bug. Idempotente.
    console.log('0062: down — nada a desfazer (limpeza é permanente)')
  },
)
