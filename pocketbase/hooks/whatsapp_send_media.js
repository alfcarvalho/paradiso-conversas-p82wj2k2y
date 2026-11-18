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
      // 1. Token: secrets → env → coleção whatsapp_settings (mesmo padrão do
      //    send-message). A conversa informa o phone_number_id preferido.
      // -------------------------------------------------------------------
      let token = ''
      let phoneNumberId = ''
      let recipientDigits = ''
      try {
        token = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
        phoneNumberId = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
      } catch (_) {}
      if (!token) token = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
      if (!phoneNumberId) phoneNumberId = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()

      // conversa: destino + time (para fallback de settings)
      let conv = null
      let teamId = ''
      try {
        conv = $app.findRecordById('whatsapp_conversations', conversationId)
        teamId = conv.getString('team')
        const tel = (conv.getString('phone_number') || '').replace(/\D/g, '')
        if (tel.length === 10 || tel.length === 11) recipientDigits = '55' + tel
        else if (tel.startsWith('0')) recipientDigits = '55' + tel.replace(/^0+/, '')
        else recipientDigits = tel
      } catch (_) {}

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
      // 1b. Persiste o BINÁRIO do arquivo na coleção whatsapp_media_files
      // (criada pela migration 0063 e reparada pela 0064/0065). Sem isso a
      // bolha do inbox nascia com um data URL vazio e a imagem sumia no
      // refresh — o binário não era guardado em lugar nenhum.
      // -------------------------------------------------------------------
      const salvarArquivoMidia = () => {
        if (!teamId) return ''
        try {
          const rec = new Record($app.findCollectionByNameOrId('whatsapp_media_files'))
          rec.set('team', teamId)
          if (conv) rec.set('conversation', conv.id)
          rec.set('mime', mimeType)
          rec.set('filename', filename)
          rec.set('direction', 'out')
          // DECODIFICAÇÃO MANUAL: o runtime de hooks do PocketBase NÃO expõe
          // `atob`. A versão anterior chamava `atob(dataBase64)` aqui e
          // estourava sempre — o arquivo nunca era gravado e o anexo não saía.
          const tabelaB64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
          const limpo = ('' + dataBase64).replace(/[^A-Za-z0-9+/]/g, '')
          const bytes = []
          let buf = 0
          let bitsAcumulados = 0
          for (let idx = 0; idx < limpo.length; idx++) {
            const valor = tabelaB64.indexOf(limpo[idx])
            if (valor < 0) continue
            buf = (buf << 6) | valor
            bitsAcumulados += 6
            if (bitsAcumulados >= 8) {
              bitsAcumulados -= 8
              bytes.push((buf >> bitsAcumulados) & 0xff)
            }
          }
          if (!bytes.length) throw new Error('base64 vazio depois de decodificar')
          rec.set('file', $filesystem.fileFromBytes(new Uint8Array(bytes), filename))
          $app.save(rec)
          return rec.id
        } catch (errMedia) {
          console.log('send-media: falha ao salvar arquivo de mídia:', errMedia.message)
          return ''
        }
      }
      const mediaRecordId = salvarArquivoMidia()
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
            encodeURIComponent(filename)
        }
      } catch (errUrl) {
        console.log('send-media: falha ao montar mediaUrl:', errUrl.message)
      }

      const gravarBolha = (delivered) => {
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
          ts: agora,
          delivered: delivered,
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

      // A Cloud API exige upload multipart; goja não tem FormData — montamos o
      // corpo multipart manualmente.
      const boundary = '----nexoboundary' + Date.now()
      const binary = atob(dataBase64)
      const len = binary.length
      const bytes = new Uint8Array(len)
      for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i)
      // string binária segura para $http.send
      let binStr = ''
      for (let i = 0; i < len; i++) binStr += String.fromCharCode(bytes[i])

      const pre =
        '--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="file"; filename="' +
        filename.replace(/"/g, '') +
        '"\r\nContent-Type: ' +
        mimeType +
        '\r\n\r\n'
      const pos =
        '\r\n--' +
        boundary +
        '\r\nContent-Disposition: form-data; name="messaging_product"\r\n\r\nwhatsapp\r\n--' +
        boundary +
        '--\r\n'
      const multipartBody = pre + binStr + pos

      let uploadRes = null
      try {
        uploadRes = $http.send({
          url: graphBase,
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'multipart/form-data; boundary=' + boundary,
          },
          body: multipartBody,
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
          audio: { id: mediaId },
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
        let savedId3 = null
        try {
          savedId3 = gravarBolha(true)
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
