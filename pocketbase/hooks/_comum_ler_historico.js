// ============================================================================
// LEITOR ÚNICO DO HISTÓRICO DE CONVERSA
//
// PROBLEMA QUE ISSO RESOLVE (17/11/2026)
//
// O campo `messages_history` é json, e o PocketBase o entrega ao hook como
// BYTES — uma lista de números como [91,123,34,115,...]. Quatro hooks liam
// assim:
//
//     hist = typeof raw === 'string' ? JSON.parse(raw) : JSON.parse(JSON.stringify(raw))
//
// Com bytes, `JSON.stringify(raw)` devolve "91,123,34,..." — um array de
// NÚMEROS, não de mensagens. O hook empurrava a mensagem nova nesse array e
// gravava. Na próxima leitura o campo vinha maior: cada envio inflava a lista.
//
// Resultado na tela: centenas de bolhas vazias com tique; conversa com 1.024
// "mensagens" onde existiam 10. Foi o "monte de tique" que o Alfredo viu.
//
// COMO USAR
//
//   const hist = lerHistorico(conv.get('messages_history'))
//   hist.push({ sender: 'bot', text: texto, timestamp: agora })
//   conv.set('messages_history', hist)   // ARRAY DE OBJETOS, nunca string
//
// O retorno é sempre um array de objetos de mensagem, sem entrada vazia e sem
// repetição imediata.
//
// NOTA: as funções são declaradas dentro de cada handler que as usa. Hooks do
// PocketBase rodam em pool separado e NÃO enxergam função de nível de arquivo.
// Por isso este arquivo serve como referência: copie o bloco para dentro do
// callback, como já é feito nos outros hooks deste projeto.
// ============================================================================

// --- BLOCO PADRÃO (copiar para dentro do handler) ---------------------------
//
//   const decodificarBytesUtf8 = (h) => {
//     let s = ''
//     for (let i = 0; i < h.length; i++) {
//       const b = h[i]
//       if (b < 0x80) s += String.fromCharCode(b)
//       else if (b >= 0xc0 && b < 0xe0 && i + 1 < h.length) {
//         s += String.fromCharCode(((b & 0x1f) << 6) | (h[i + 1] & 0x3f))
//         i += 1
//       } else if (b >= 0xe0 && b < 0xf0 && i + 2 < h.length) {
//         s += String.fromCharCode(((b & 0x0f) << 12) | ((h[i + 1] & 0x3f) << 6) | (h[i + 2] & 0x3f))
//         i += 2
//       } else if (b >= 0xf0 && i + 3 < h.length) {
//         // 4 bytes: emoji. Sem este ramo o texto sai truncado.
//         const cp = ((b & 0x07) << 18) | ((h[i + 1] & 0x3f) << 12) | ((h[i + 2] & 0x3f) << 6) | (h[i + 3] & 0x3f)
//         const c = cp - 0x10000
//         s += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 0x3ff))
//         i += 3
//       } else i += 1
//     }
//     return s
//   }
//
//   const lerHistorico = (bruto) => {
//     const saida = []
//     const absorver = (valor) => {
//       if (valor === null || valor === undefined) return
//       if (typeof valor === 'string') {
//         try { absorver(JSON.parse(valor)) } catch (_) {}
//         return
//       }
//       if (!Array.isArray(valor)) {
//         if (typeof valor === 'object' && (valor.text || valor.sender)) saida.push(valor)
//         return
//       }
//       let bloco = []
//       const despejar = () => {
//         if (!bloco.length) return
//         const copia = bloco
//         bloco = []
//         try { absorver(JSON.parse(decodificarBytesUtf8(copia))) } catch (_) {}
//       }
//       for (let i = 0; i < valor.length; i++) {
//         const item = valor[i]
//         if (typeof item === 'number') { bloco.push(item); continue }
//         despejar()
//         if (item && typeof item === 'object' && !Array.isArray(item)) saida.push(item)
//         else if (typeof item === 'string') { try { absorver(JSON.parse(item)) } catch (_) {} }
//         else if (Array.isArray(item)) absorver(item)
//       }
//       despejar()
//     }
//     absorver(bruto)
//
//     const limpo = []
//     for (let i = 0; i < saida.length; i++) {
//       const m = saida[i]
//       if (!m || typeof m !== 'object') continue
//       const texto = ('' + (m.text || '')).trim()
//       if (!texto) continue
//       const remetente = m.sender === 'family' || m.sender === 'bot' ? m.sender : 'human'
//       const anterior = limpo.length ? limpo[limpo.length - 1] : null
//       if (anterior && anterior.text === texto && anterior.sender === remetente) continue
//       limpo.push({ sender: remetente, text: texto, timestamp: m.timestamp || '' })
//     }
//     return limpo
//   }
//
// --- FIM DO BLOCO -----------------------------------------------------------
