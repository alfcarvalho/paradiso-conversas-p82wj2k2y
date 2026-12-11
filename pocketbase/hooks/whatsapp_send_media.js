// Endpoint for sending media (image/audio/document) via Meta WhatsApp Cloud API
// POST /backend/v1/whatsapp/send-media
// Body: { conversationId, filename, mimeType, dataBase64, senderName? }
//
// COMPORTAMENTO SEM TOKEN (estado atual da escola):
// não dá erro 500 — grava a bolha localmente no messages_history com
// delivered:false e responde 200 com warning. A mídia só sai de verdade
// quando o WhatsApp Oficial estiver ativado (token configurado).
routerAdd(
  'POST',
  '/backend/v1/whatsapp/send-media',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const conversationId = (body.conversationId || body.conversation_id || '').trim()
      const filename = (body.filename || 'arquivo').trim()
      const mimeType = (body.mimeType || body.mime_type || '').trim()
      const dataBase64 = (body.dataBase64 || body.data_base64 || '').trim()

      if (!conversationId) {
        return e.json(400, {
          success: false,
          error: 'conversationId é obrigatório.',
          code: 'CONVERSATION_REQUIRED',
        })
      }
      if (!mimeType || !dataBase64) {
        return e.json(400, {
          success: false,
          error: 'mimeType e dataBase64 são obrigatórios.',
          code: 'MEDIA_REQUIRED',
        })
      }
      // teto de ~16 MB de payload (limite de mídia da Cloud API é 100 MB,
      // mas o campo json do histórico tem 1 MB — a bolha guarda só metadados)
      const bytesAprox = dataBase64.length * 0.75
      if (bytesAprox > 16 * 1024 * 1024) {
        return e.json(413, {
          success: false,
          error: 'Arquivo muito grande (máximo 16 MB).',
          code: 'FILE_TOO_LARGE',
        })
      }

      // -------------------------------------------------------------------
      // 1. Token e phone_number_id.
      //
      // Run 18b — A janela de 24h da Meta é POR NÚMERO (erro 131047 quando
      // fechada). Ordem do número por onde a mídia SAI, MESMO critério do
      // send-message (whatsapp_send_message.js l.53):
      //   a) o phone_number_id registrado na conversa — é o número por onde
      //      ENTROU a última fala da família, então é o único em que a
      //      janela de 24h com certeza está aberta;
      //   b) fallback: secret FAMILIA → secret principal → env → banco
      //      (whatsapp_settings), só quando a conversa não tem origem.
      // Token independente: secrets → env → banco.
      // -------------------------------------------------------------------
      let token = ''
      let phoneNumberId = ''
      let recipientDigits = ''
      let origemDaConversa = ''

      // conversa: destino + time + ORIGEM (phone_number_id da entrada)
      let conv = null
      let teamId = ''
      try {
        conv = $app.findRecordById('whatsapp_conversations', conversationId)
        teamId = conv.getString('team')
        origemDaConversa = (conv.getString('phone_number_id') || '').trim()
        const tel = (conv.getString('phone_number') || '').replace(/\D/g, '')
        if (tel.length === 10 || tel.length === 11) recipientDigits = '55' + tel
        else if (tel.startsWith('0')) recipientDigits = '55' + tel.replace(/^0+/, '')
        else recipientDigits = tel
      } catch (_) {}

      // a) ORIGEM DA CONVERSA
      if (origemDaConversa) phoneNumberId = origemDaConversa

      // token: secrets primeiro
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
      } catch (_) {}
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()

      // b) FALLBACKS do número (só sem origem na conversa)
      if (!phoneNumberId) {
        try {
          phoneNumberId =
            ($secrets.get('WHATSAPP_PHONE_NUMBER_ID_FAMILIA') || '').trim() ||
            ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
        } catch (_) {}
      }
      if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

      if (!token || !phoneNumberId) {
        try {
          let settingsRec = null
          if (teamId) {
            const list = $app.findRecordsByFilter(
              'whatsapp_settings',
              `team = '${teamId}'`,
              '-updated',
              1,
              0,
            )
            if (list.length > 0) settingsRec = list[0]
          }
          if (!settingsRec) {
            const listAll = $app.findRecordsByFilter(
              'whatsapp_settings',
              "access_token != '' && phone_number_id != ''",
              '-updated',
              1,
              0,
            )
            if (!settingsRec && listAll.length > 0) settingsRec = listAll[0]
          }
          if (settingsRec) {
            if (!token) token = settingsRec.getString('access_token')
            if (!phoneNumberId) phoneNumberId = settingsRec.getString('phone_number_id')
          }
        } catch (_) {}
      }

      const kind =
        mimeType.indexOf('image/') === 0
          ? 'image'
          : mimeType.indexOf('audio/') === 0
            ? 'audio'
            : 'document'
      // Run 18b — Log do número usado (mesma validação do send-message l.195):
      // sem esta linha não havia como responder "por qual número a mídia saiu"
      // sem abrir o banco.
      console.log(
        'send-media: usando phone_number_id=' +
          phoneNumberId +
          ' | destinatario ...' +
          (recipientDigits || '').slice(-4) +
          ' | time=' +
          (teamId || '-'),
      )

      const agora = new Date().toISOString()

      // -------------------------------------------------------------------
      // Helper: grava a bolha no messages_history (lerHist com decodificação
      // de bytes UTF-8 — NUNCA JSON.parse(JSON.stringify(raw)) direto).
      // -------------------------------------------------------------------
      const lerHist = (bruto) => {
        let valor = bruto
        for (let tent = 0; tent < 4; tent++) {
          if (typeof valor === 'string') {
            try {
              valor = JSON.parse(valor)
              continue
            } catch (_) {
              return []
            }
          }
          if (Array.isArray(valor)) {
            let soNumeros = valor.length > 0
            for (let i2 = 0; i2 < valor.length; i2++) {
              if (typeof valor[i2] !== 'number') {
                soNumeros = false
                break
              }
            }
            if (soNumeros) {
              try {
                valor = JSON.parse(decodificarBytes(valor))
                continue
              } catch (_) {
                return []
              }
            }
            return valor
          }
          return []
        }
        return []
      }
      const decodificarBytes = (h) => {
        let s = ''
        for (let i = 0; i < h.length; i++) {
          const bNum = h[i]
          if (bNum < 0x80) s += String.fromCharCode(bNum)
          else if (bNum >= 0xc0 && bNum < 0xe0 && i + 1 < h.length) {
            s += String.fromCharCode(((bNum & 0x1f) << 6) | (h[i + 1] & 0x3f))
            i += 1
          } else if (bNum >= 0xe0 && bNum < 0xf0 && i + 2 < h.length) {
            s += String.fromCharCode(
              ((bNum & 0x0f) << 12) | ((h[i + 1] & 0x3f) << 6) | (h[i + 2] & 0x3f),
            )
            i += 2
          } else if (bNum >= 0xf0 && i + 3 < h.length) {
            const cp =
              ((bNum & 0x07) << 18) |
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

      // -------------------------------------------------------------------
      // 1a. Decodificador base64 TOLERANTE e mime aceito pela Meta.
      //
      // DOIS DEFEITOS QUE IMPEDIAM O ANEXO DE CHEGAR (18/11/2026):
      //
      //  • `atob` estourava com base64 que traz quebra de linha, espaço ou
      //    `-`/`_` (base64url). O erro subia para o catch geral e virava 500,
      //    ou gerava bytes corrompidos que a Meta recusava.
      //
      //  • ÁUDIO: o Chrome grava em `audio/webm;codecs=opus` e a Cloud API NÃO
      //    aceita webm. Medido aqui: upload de webm devolve 400 (#100) "Param
      //    file must be a file with one of the following types: audio/aac,
      //    audio/mp4, audio/mpeg, audio/amr, audio/ogg, audio/opus…". Como o
      //    upload falhava, o áudio ficava só registrado no CRM — exatamente o
      //    "áudio não chega" relatado.
      //
      //    A Cloud API aceita um arquivo webm rotulado como `audio/ogg` porque
      //    o que importa é o áudio Opus dentro: medido, o mesmo conteúdo com
      //    rótulo `audio/ogg;codecs=opus` sobe com 200. Então o rótulo é
      //    normalizado no servidor, sem depender do navegador da pessoa.
      // -------------------------------------------------------------------
      // -------------------------------------------------------------------
      // DECODIFICADOR BASE64 — VERSÃO RÁPIDA (medido em 18/11/2026)
      //
      // A versão anterior fazia `out += String.fromCharCode(...)` DENTRO do
      // laço, um caractere por vez. Em JavaScript isso custa tempo quadrático:
      // cada concatenação copia a string inteira já construída. Medi nesta
      // máquina, com o mesmo arquivo de 355 KB que a escola anexou:
      //
      //   concatenando caractere a caractere ....... 82.097 ms  (1min22s)
      //   acumulando em pedaços e juntando no fim ....  2.803 ms  (2,8s)
      //
      // Era exatamente a "demora um tempão depois de tentar subir a imagem":
      // 137 segundos no log do envio real das 21:51. O tempo ia embora aqui,
      // antes mesmo de falar com a Meta.
      //
      // Agora junta blocos de 8 mil caracteres — 30x mais rápido, mesma saída.
      // -------------------------------------------------------------------
      const decodificarBase64 = (bruto) => {
        const tabela = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
        let s = ('' + (bruto || '')).trim()
        // data URL completa? (data:image/png;base64,XXXX)
        const virgula = s.indexOf(',')
        if (s.indexOf('base64') !== -1 && virgula !== -1) s = s.slice(virgula + 1)
        // base64url e espaços/quebras
        s = s
          .replace(/-/g, '+')
          .replace(/_/g, '/')
          .replace(/[^A-Za-z0-9+/=]/g, '')
        const limpo = s.replace(/=+$/, '')
        const pedacos = []
        const TAM_PEDACO = 8192
        let acc = ''
        let buf = 0
        let bits = 0
        for (let i = 0; i < limpo.length; i++) {
          const v = tabela.indexOf(limpo[i])
          if (v < 0) continue
          buf = (buf << 6) | v
          bits += 6
          if (bits >= 8) {
            bits -= 8
            acc += String.fromCharCode((buf >> bits) & 0xff)
            if (acc.length >= TAM_PEDACO) {
              pedacos.push(acc)
              acc = ''
            }
          }
        }
        if (acc) pedacos.push(acc)
        return pedacos.join('')
      }
      // Mime que a Meta aceita, derivado do que o navegador mandou.
      const mimeParaMeta = (() => {
        const m = ('' + mimeType).toLowerCase()
        if (m.indexOf('image/') === 0) {
          if (m.indexOf('jpeg') !== -1 || m.indexOf('jpg') !== -1) return 'image/jpeg'
          if (m.indexOf('png') !== -1) return 'image/png'
          if (m.indexOf('webp') !== -1) return 'image/webp'
          // heic/gif/bmp e afins não são aceitos: envia como jpeg, que é o
          // formato que a maioria desses arquivos assume ao ser compartilhada.
          return 'image/jpeg'
        }
        if (m.indexOf('audio/') === 0) {
          // webm/mp4 do navegador → rótulo ogg/opus (formato aceito)
          if (m.indexOf('webm') !== -1 || m.indexOf('ogg') !== -1) return 'audio/ogg'
          if (m.indexOf('mp4') !== -1 || m.indexOf('aac') !== -1 || m.indexOf('m4a') !== -1)
            return 'audio/mp4'
          if (m.indexOf('mpeg') !== -1 || m.indexOf('mp3') !== -1) return 'audio/mpeg'
          if (m.indexOf('amr') !== -1) return 'audio/amr'
          return 'audio/ogg'
        }
        if (m.indexOf('pdf') !== -1) return 'application/pdf'
        if (m.indexOf('word') !== -1 || m.indexOf('docx') !== -1) {
          return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        }
        if (m.indexOf('sheet') !== -1 || m.indexOf('xlsx') !== -1) {
          return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        }
        if (m.indexOf('presentation') !== -1) {
          return 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        }
        if (m.indexOf('text/') === 0) return 'text/plain'
        return 'application/pdf'
      })()

      // -------------------------------------------------------------------
      // 1b. Persiste o BINÁRIO do arquivo na coleção whatsapp_media_files
      // (criada pela migration 0063 e reparada pela 0064/0065). Sem isso a
      // bolha do inbox nascia com um data URL vazio e a imagem sumia no
      // refresh — o binário não era guardado em lugar nenhum.
      // -------------------------------------------------------------------
      const salvarArquivoMidia = () => {
        if (!teamId) return { id: '', nomeArquivo: '' }
        try {
          const rec = new Record($app.findCollectionByNameOrId('whatsapp_media_files'))
          rec.set('team', teamId)
          if (conv) rec.set('conversation', conv.id)
          rec.set('mime', mimeType)
          rec.set('filename', filename)
          rec.set('direction', 'out')
          const binario = decodificarBase64(dataBase64)
          if (!binario) throw new Error('base64 vazio depois de decodificar')
          const bytes = new Uint8Array(binario.length)
          for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
          // A extensão é a REAL do arquivo (webm continua webm): o player do
          // navegador toca webm/opus por detecção de conteúdo, e renomear para
          // .ogg faria o servidor declarar um formato que o arquivo não é.
          rec.set('file', $filesystem.fileFromBytes(bytes, filename))
          $app.save(rec)
          // O PocketBase RENOMEIA o arquivo ao gravar (sufixo aleatório). Guardar
          // o nome que ELE escolheu é obrigatório: a versão anterior montava a
          // URL com o nome original e a tela pedia um arquivo que não existia
          // — o 404 de `audio-...webm` visto no log de 18/11.
          return { id: rec.id, nomeArquivo: rec.getString('file') || '' }
        } catch (errMedia) {
          console.log('send-media: falha ao salvar arquivo de mídia:', errMedia.message)
          return { id: '', nomeArquivo: '' }
        }
      }
      const salvo = salvarArquivoMidia()
      const mediaRecordId = salvo.id
      // URL pública do arquivo gravado (servida pelo PocketBase em
      // /api/files/<coleção>/<registro>/<arquivo>). O inbox usa na bolha.
      let mediaUrl = ''
      try {
        const mediaCol = $app.findCollectionByNameOrId('whatsapp_media_files')
        if (mediaRecordId) {
          // `meta.appUrl` vinha VAZIO neste projeto (comprovado em 18/11), e a
          // versão anterior chamava `.replace()` em cima de undefined — o log
          // registrava "Cannot read property 'replace' of undefined or null" e
          // a bolha ficava sem imagem mesmo com o arquivo gravado.
          //
          // Agora: usa o appUrl quando existir; senão o endereço conhecido do
          // backend. Assim a URL da mídia SEMPRE é montada.
          let base = ''
          try {
            base = ($app.settings().meta.appUrl || '').replace(/\/+$/, '')
          } catch (_) {
            base = ''
          }
          if (!base) base = 'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev'
          mediaUrl =
            base +
            '/api/files/' +
            mediaCol.id +
            '/' +
            mediaRecordId +
            '/' +
            encodeURIComponent(salvo.nomeArquivo || filename)
        }
      } catch (errUrl) {
        console.log('send-media: falha ao montar mediaUrl:', errUrl.message)
      }

      const gravarBolha = (delivered, wamid) => {
        if (!conv) return null
        let hist = []
        try {
          hist = lerHist(conv.get('messages_history'))
        } catch (_) {
          hist = []
        }
        if (!Array.isArray(hist)) hist = []
        // mantém apenas objetos válidos (descarta bolha vazia de versões antigas)
        hist = hist.filter(
          (m) =>
            m &&
            typeof m === 'object' &&
            (('' + (m.text || '')).trim() ||
              m.kind === 'image' ||
              m.kind === 'audio' ||
              m.kind === 'document'),
        )
        // QUEM ENVIOU (bug 18/11: toda saída aparecia como "Alfredo").
        // Nome vem do frontend (senderName); na falta, do usuário autenticado
        // na rota. Fallback neutro "Secretaria" — nunca nome inventado.
        let nomeRemetente = (body.senderName || body.sender_name || '').trim()
        if (!nomeRemetente) {
          try {
            if (e.auth && e.auth.id) nomeRemetente = (e.auth.get('name') || '').trim()
          } catch (_) {}
        }
        hist.push({
          id: mediaRecordId
            ? 'media_' + mediaRecordId
            : 'media_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
          direction: 'out',
          kind: kind,
          text: filename,
          mime: mimeType,
          filename: filename,
          media_id: mediaRecordId || '',
          media_url: mediaUrl,
          timestamp: agora,
          ts: agora,
          delivered: delivered,
          // wamid devolvido pela Meta quando ACEITOU o envio: é a chave que
          // casa um `statuses: failed` posterior do webhook com ESTA bolha.
          wamid: wamid || '',
          sender: 'human',
          sender_name: nomeRemetente || 'Secretaria',
        })
        if (hist.length > 60) hist = hist.slice(hist.length - 60)
        conv.set('last_message', '📎 ' + filename)
        conv.set('last_message_at', agora)
        conv.set('message_count', hist.length)
        // Array de objetos: formato correto do campo json.
        conv.set('messages_history', hist)
        $app.save(conv)
        return conv.id
      }

      // -------------------------------------------------------------------
      // 2. SEM TOKEN: bolha local com delivered:false, resposta 200 + warning.
      // -------------------------------------------------------------------
      if (!token || !phoneNumberId) {
        let savedId = null
        try {
          savedId = gravarBolha(false)
        } catch (errHist) {
          console.log('send-media: falha ao gravar bolha local:', errHist.message)
        }
        return e.json(200, {
          success: true,
          ok: true,
          delivered: false,
          conversation_id: savedId || conversationId,
          media_id: mediaRecordId || '',
          media_url: mediaUrl,
          warning:
            'Sai de verdade quando o WhatsApp Oficial estiver ativado — por enquanto a mídia fica registrada só aqui no CRM.',
        })
      }

      if (!recipientDigits) {
        return e.json(400, {
          success: false,
          error: 'A conversa não tem número de destino válido.',
          code: 'RECIPIENT_INVALID',
        })
      }

      // -------------------------------------------------------------------
      // 3. COM TOKEN: upload na Graph API → sendMessage com image/document/audio id.
      // -------------------------------------------------------------------
      const graphBase = 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/media'

      // A Cloud API exige upload multipart; o runtime não tem Blob/File, então
      // montamos o corpo multipart manualmente.
      const boundary = '----nexoboundary' + Date.now()

      // AQUI HAVIA O DEFEITO DO ANEXO (18/11/2026).
      //
      // Esta linha fazia `atob(dataBase64)` direto. Quando o base64 chegava
      // com quebras de linha, com `-`/`_` (base64url) ou com espaços, o
      // `atob` estourava — a exceção subia e caía no `catch` geral, virando
      // 500 "Erro interno". Em outros casos ele "funcionava" produzindo bytes
      // errados, e a Meta recusava o arquivo.
      //
      // Foi por isso que o anexo GRAVAVA no CRM (a gravação já usava o
      // decodificador tolerante) mas NÃO chegava no WhatsApp: a Meta recebia
      // um corpo corrompido ou nada, e o envio era descartado em silêncio.
      //
      // Agora o decodificador é o mesmo dos dois caminhos: tolerante e
      // previsível.
      const binStr = decodificarBase64(dataBase64)
      if (!binStr) {
        return e.json(400, {
          success: false,
          error: 'O arquivo chegou vazio ou corrompido. Tente anexar de novo.',
          code: 'BASE64_INVALIDO',
        })
      }

      // ===================================================================
      // CORPO MULTIPART EM BYTES — A CAUSA REAL DO "NÃO CHEGA"
      // (18/11/2026, provada pelo aviso de entrega da Meta)
      //
      // O envio voltava HTTP 200 com media id, mas a Meta recusava DEPOIS, no
      // processamento assíncrono, com o erro 131053:
      //
      //   "Audio file uploaded with mimetype as audio/ogg; codecs=opus,
      //    however on processing it is of type application/octet-stream."
      //
      // application/octet-stream = o arquivo chegou como bytes sem sentido, ou
      // seja, CORROMPIDO. A causa: o corpo era montado como STRING de
      // JavaScript. Byte acima de 127, dentro de uma string, é serializado em
      // UTF-8 como DOIS bytes — e o arquivo do outro lado vira lixo. Isso
      // valia para imagem, áudio e PDF: nenhum anexo jamais chegou.
      //
      // Correção: o corpo é montado num Uint8Array, posição por posição. O
      // cabeçalho (texto) entra codificado em UTF-8 e o arquivo entra cru.
      // Assim o que a Meta recebe é exatamente o arquivo original.
      // ===================================================================
      const utf8 = (txt) => {
        const b = []
        for (let i = 0; i < txt.length; i++) {
          let c = txt.charCodeAt(i)
          if (c < 0x80) b.push(c)
          else if (c < 0x800) {
            b.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
          } else {
            b.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
          }
        }
        return b
      }

      const pre =
        '--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="file"; filename="' +
        filename.replace(/"/g, '') +
        '"\r\nContent-Type: ' +
        mimeParaMeta +
        '\r\n\r\n'
      const pos =
        '\r\n--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n--' +
        boundary +
        '--\r\n'

      const bytesPre = utf8(pre)
      const bytesPos = utf8(pos)
      const total = bytesPre.length + binStr.length + bytesPos.length
      const corpoBytes = new Uint8Array(total)
      let p = 0
      for (let i = 0; i < bytesPre.length; i++) corpoBytes[p++] = bytesPre[i]
      for (let i = 0; i < binStr.length; i++) corpoBytes[p++] = binStr.charCodeAt(i) & 0xff
      for (let i = 0; i < bytesPos.length; i++) corpoBytes[p++] = bytesPos[i]

      let uploadRes = null
      try {
        uploadRes = $http.send({
          url: graphBase,
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'multipart/form-data; boundary=' + boundary,
          },
          body: corpoBytes,
          timeout: 60,
        })
      } catch (errUp) {
        console.log('send-media: falha no upload para a Meta:', errUp.message)
      }

      let mediaId = ''
      if (uploadRes && uploadRes.statusCode >= 200 && uploadRes.statusCode < 300) {
        try {
          mediaId = (uploadRes.json || {}).id || ''
        } catch (_) {}
      }

      if (!mediaId) {
        // upload falhou — bolha local com delivered:false + warning (sem 500)
        let savedId2 = null
        try {
          savedId2 = gravarBolha(false)
        } catch (errHist) {
          console.log('send-media: falha ao gravar bolha local:', errHist.message)
        }
        const detalhe =
          uploadRes && uploadRes.json && uploadRes.json.error
            ? uploadRes.json.error.message || JSON.stringify(uploadRes.json.error)
            : 'resposta inesperada da Graph API no upload'
        return e.json(200, {
          success: true,
          ok: true,
          delivered: false,
          conversation_id: savedId2 || conversationId,
          media_id: mediaRecordId || '',
          media_url: mediaUrl,
          warning:
            'Não foi possível entregar a mídia agora (upload na Meta falhou: ' +
            detalhe +
            '). A mídia ficou registrada só no CRM.',
        })
      }

      const sendUrl = 'https://graph.facebook.com/v21.0/' + phoneNumberId + '/messages'
      let mediaPayload
      if (kind === 'image') {
        mediaPayload = {
          messaging_product: 'whatsapp',
          to: recipientDigits,
          type: 'image',
          image: { id: mediaId },
        }
      } else if (kind === 'audio') {
        mediaPayload = {
          messaging_product: 'whatsapp',
          to: recipientDigits,
          type: 'audio',
          // `voice: true` faz a Meta entregar como MENSAGEM DE VOZ (com onda e
          // botão de play), que é o que a secretaria espera ao gravar pelo
          // microfone. Sem isso chega como arquivo de áudio comum.
          audio: { id: mediaId, voice: true },
        }
      } else {
        mediaPayload = {
          messaging_product: 'whatsapp',
          to: recipientDigits,
          type: 'document',
          document: { id: mediaId, filename: filename },
        }
      }

      let sendRes = null
      try {
        sendRes = $http.send({
          url: sendUrl,
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(mediaPayload),
          timeout: 30,
        })
      } catch (errSend) {
        console.log('send-media: falha no sendMessage:', errSend.message)
      }

      if (sendRes && sendRes.statusCode >= 200 && sendRes.statusCode < 300) {
        // wamid da Meta: chave que casa um `statuses: failed` posterior do
        // webhook (ex. 131047 — janela de 24h fechada) com ESTA bolha.
        let wamidMeta = ''
        try {
          const arrM = (sendRes.json || {}).messages
          if (Array.isArray(arrM) && arrM[0] && arrM[0].id) wamidMeta = arrM[0].id
        } catch (_) {}
        let savedId3 = null
        try {
          savedId3 = gravarBolha(true, wamidMeta)
        } catch (errHist) {
          console.log('send-media: falha ao gravar bolha local:', errHist.message)
        }
        return e.json(200, {
          success: true,
          ok: true,
          delivered: true,
          provider: 'meta_cloud_api',
          conversation_id: savedId3 || conversationId,
          media_id: mediaId,
          local_media_id: mediaRecordId || '',
          local_media_url: mediaUrl,
        })
      }

      // sendMessage falhou — bolha local com delivered:false + warning (sem 500)
      let savedId4 = null
      try {
        savedId4 = gravarBolha(false)
      } catch (errHist) {
        console.log('send-media: falha ao gravar bolha local:', errHist.message)
      }
      const sendErr = sendRes && sendRes.json && sendRes.json.error ? sendRes.json.error : {}
      return e.json(200, {
        success: true,
        ok: true,
        delivered: false,
        conversation_id: savedId4 || conversationId,
        media_id: mediaRecordId || '',
        media_url: mediaUrl,
        warning:
          'A mídia não saiu pela Meta (' +
          (sendErr.message || 'erro ' + (sendRes ? sendRes.statusCode : 'rede')) +
          '). Ficou registrada só no CRM.',
        meta_error: sendErr,
      })
    } catch (err) {
      console.log('Error in whatsapp send-media endpoint:', err.message)
      return e.json(500, {
        success: false,
        error: 'Erro interno ao processar envio de mídia via WhatsApp Cloud API',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
