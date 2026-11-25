// ============================================================================
// REPARO 1x — BOLHAS DE MÍDIA RECEBIDA SEM ARQUIVO (Run 18b-2, 26/11/2026)
//
// ROTA PÚBLICA (padrão dos diagnósticos, sem auth): POST /backend/v1/whatsapp/reparar-media
//   Corpo { "executar": true } EXECUTA o reparo; sem isso, só RELATÓRIO seco
//   (contagens). Idempotente: quem já tem media_url tocável não é tocado.
//
// O DEFEITO
//   Bolhas antigas de mídia RECEBIDA foram gravadas só com a etiqueta de texto
//   ("Enviei uma imagem") sem media_url — mas o media_id da Meta está lá no
//   histórico (campo meta_media_id de whatsapp_media_files, e/ou no JSON de
//   messages_history). A mídia existe na Meta; só não foi baixada na época.
//
// O QUE A ROTA FAZ
//   1. Varre whatsapp_media_files direction='in' SEM file;
//   2. Para cada uma com meta_media_id, baixa com a MESMA rotina do motor
//      (whatsapp_webhook_post.js / whatsapp_simulate_incoming.js, replicada
//      abaixo — a JSVM não carrega módulos compartilhados):
//        GET /v21.0/{media_id}              → json.url
//        GET url (Authorization: Bearer)    → bytes
//        Uint8Array byte a byte (NUNCA string — goja recodifica UTF-8 e
//        corrompe todo byte >= 128) → $filesystem.fileFromBytes
//   3. Grava o file, monta media_url = appUrl + /api/files/<col>/<id>/<file>
//      e atualiza a BOLHA no messages_history da conversa (campo STRING JSON —
//      JSON.parse → acha a bolha pelo id da mídia → Object.assign →
//      JSON.stringify de volta; JAMAIS array direto);
//   4. Devolve JSON: o que corrigiu (conversas + bolhas), o que falhou e por quê.
//
// JANELA DA META: a URL de download de mídia expira; se a Meta não devolver
// mais a mídia, a rota reporta a falha e NÃO quebra — roda de novo à vontade.
// ============================================================================

const reparoMidiaHandler = (e) => {
  const info = e.requestInfo()
  const body = info.body || {}
  // Executa por body {"executar":true} (POST) ou por query ?executar=true (GET —
  // mesma variante dupla GET+POST já usada em reparar-origem/reparar-last-inbound).
  const executar =
    body.executar === true || ('' + ((info.query || {}).executar || '')).trim() === 'true'
  const rel = {
    ok: true,
    executar: executar,
    varridas: 0,
    sem_media_id: 0,
    corrigidas: 0,
    falhas: 0,
    bolhas_corrigidas: 0,
    conversas_corrigidas: [],
    detalhes_falhas: [],
  }

  // ------------------------------------------------------------------
  // Rotina Graph do motor (réplica fiel dos guardas de
  // whatsapp_simulate_incoming.js / whatsapp_webhook_post.js — JSVM não
  // compartilha módulos entre arquivos). Devolve {bytes, erro}.
  // ------------------------------------------------------------------
  const baixarMidia = (mediaId, token) => {
    try {
      const infoRes = $http.send({
        url: 'https://graph.facebook.com/v21.0/' + encodeURIComponent('' + mediaId),
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token },
        timeout: 30,
      })
      let urlDownload = ''
      try {
        urlDownload = '' + ((infoRes.json || {}).url || '')
      } catch (_) {}
      if (!urlDownload) {
        let motivo = 'Graph ' + infoRes.statusCode + ': sem url de download'
        try {
          const em = ((infoRes.json || {}).error || {}).message
          if (em) motivo = 'Graph ' + infoRes.statusCode + ': ' + em
        } catch (_) {}
        return { bytes: null, erro: motivo }
      }
      const binRes = $http.send({
        url: urlDownload,
        method: 'GET',
        headers: { Authorization: 'Bearer ' + token },
        timeout: 60,
      })
      if (binRes.statusCode >= 300) {
        return { bytes: null, erro: 'download binário: HTTP ' + binRes.statusCode }
      }
      // Uint8Array NATIVO byte a byte (0–255 preservado). Quando body chega
      // como ARRAY de bytes, '' + body virava a string "37,80,68,70,..." e
      // string JS via String.fromCharCode era recodificada em UTF-8 pelo goja
      // (PDF em branco, JPEG que não abre — comprovado 20/11).
      let bytes = null
      if (
        binRes.body &&
        typeof binRes.body === 'object' &&
        binRes.body.length !== undefined &&
        typeof binRes.body !== 'string'
      ) {
        const n = binRes.body.length | 0
        bytes = new Uint8Array(n)
        for (let i = 0; i < n; i++) bytes[i] = binRes.body[i] & 0xff
      } else if (typeof binRes.body === 'string') {
        const s = binRes.body
        bytes = new Uint8Array(s.length)
        for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff
      }
      if (!bytes || bytes.length === 0) return { bytes: null, erro: 'binário vazio' }
      return { bytes: bytes, erro: '' }
    } catch (errG) {
      return { bytes: null, erro: errG.message }
    }
  }

  // ------------------------------------------------------------
  // Token: secrets → env → coleção (mesmo padrão do motor).
  // ------------------------------------------------------------
  let tokenGeral = ''
  try {
    tokenGeral = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
  } catch (_) {}
  if (!tokenGeral) tokenGeral = ($os.getenv('WHATSAPP_TOKEN') || '').trim()

  // ------------------------------------------------------------------
  // 1) Varre registros de mídia direction='in' sem file e COM meta_media_id.
  //    (Filtro relacional com !='' em findRecordsByFilter LANÇA erro —
  //    por isso o "sem arquivo" é testado campo a campo, no laço.)
  // ------------------------------------------------------------------
  let registros = []
  try {
    registros = $app.findRecordsByFilter(
      'whatsapp_media_files',
      "direction = 'in'",
      '-created',
      500,
      0,
    )
  } catch (errQ) {
    return e.json(200, Object.assign(rel, { ok: false, erro: 'consulta mídias: ' + errQ.message }))
  }

  const colMidia = $app.findCollectionByNameOrId('whatsapp_media_files')
  const mapaConversas = {} // convId -> {rec, histString, arr, mudou, tocadas:{bolhaId: mediaUrl}}

  for (let r = 0; r < registros.length; r++) {
    const rec = registros[r]
    rel.varridas++
    const semArquivo = !(rec.getString('file') || '').trim()
    const metaId = (rec.getString('meta_media_id') || '').trim()
    if (!semArquivo) continue // idempotente: já tem arquivo
    if (!metaId) {
      rel.sem_media_id++
      continue
    }

    const convId = (rec.getString('conversation') || '').trim()
    const mime = (rec.getString('mime') || 'application/octet-stream').trim()
    const filename = (rec.getString('filename') || 'midia-reparada').trim()

    // Token deste registro: geral → access_token do time da conversa →
    // qualquer access_token vivo na coleção (padrão do motor).
    let token = tokenGeral
    if (!token && convId) {
      try {
        const convRec = $app.findRecordById('whatsapp_conversations', convId)
        const teamId = (convRec.getString('team') || '').trim()
        if (teamId) {
          const sts = $app.findRecordsByFilter(
            'whatsapp_settings',
            'team = {:t}',
            '-updated',
            1,
            0,
            { t: teamId },
          )
          if (sts.length > 0) token = (sts[0].getString('access_token') || '').trim()
        }
      } catch (_) {}
    }
    if (!token) {
      try {
        const sts = $app.findRecordsByFilter(
          'whatsapp_settings',
          "access_token != ''",
          '-updated',
          1,
          0,
        )
        if (sts.length > 0) token = (sts[0].getString('access_token') || '').trim()
      } catch (_) {}
    }
    if (!token) {
      rel.falhas++
      rel.detalhes_falhas.push({ id: rec.id, media_id: metaId, erro: 'sem token disponível' })
      continue
    }

    if (!executar) {
      // Modo relatório: conta, não altera nada.
      rel.corrigidas++ // seriam corrigidas
      continue
    }

    const dl = baixarMidia(metaId, token)
    if (!dl.bytes) {
      rel.falhas++
      rel.detalhes_falhas.push({ id: rec.id, media_id: metaId, erro: dl.erro })
      continue
    }

    try {
      rec.set('file', $filesystem.fileFromBytes(dl.bytes, filename))
      rec.set('mime', mime)
      $app.save(rec)
      rel.corrigidas++

      // URL pública da bolha (mesmo padrão do whatsapp_simulate_incoming.js):
      // appUrl das settings e, se vazio, o endereço do backend. Nome REAL
      // gravado (o PocketBase renomeia o arquivo com sufixo aleatório — usar
      // o nome original montava URL 404).
      let baseMidia = ''
      try {
        baseMidia = ($app.settings().meta.appUrl || '').replace(/\/+$/, '')
      } catch (_) {
        baseMidia = ''
      }
      if (!baseMidia) baseMidia = 'https://crm-de-vendas-comercial-5ac50.shrd02.internal.goskip.dev'
      const nomeGravado = (rec.getString('file') || '').trim() || filename
      const mediaUrl =
        baseMidia +
        '/api/files/' +
        colMidia.id +
        '/' +
        rec.id +
        '/' +
        encodeURIComponent(nomeGravado)

      if (convId && !mapaConversas[convId]) {
        try {
          const convRec = $app.findRecordById('whatsapp_conversations', convId)
          mapaConversas[convId] = {
            rec: convRec,
            arr: null,
            mudou: false,
            tocadas: {},
          }
        } catch (_) {
          mapaConversas[convId] = null
        }
      }
      if (convId && mapaConversas[convId]) {
        mapaConversas[convId].tocadas[rec.id] = mediaUrl
      }
    } catch (errS) {
      rel.falhas++
      rel.detalhes_falhas.push({
        id: rec.id,
        media_id: metaId,
        erro: 'gravar arquivo: ' + errS.message,
      })
    }
  }

  if (!executar) {
    return e.json(
      200,
      Object.assign(rel, {
        aviso: 'relatório seco — nada foi alterado; reenvie {"executar":true} para reparar',
      }),
    )
  }

  // ------------------------------------------------------------------
  // 2) Atualiza as BOLHAS em messages_history (STRING JSON — nunca array).
  //     Acha a bolha pelo id da mídia tocada (whatsapp_media_files id no
  //     campo media_id/meta_media_id da bolha, ou pela etiqueta de texto
  //     sem media_url) e aplica Object.assign (sem spread).
  // ------------------------------------------------------------------
  for (const convId in mapaConversas) {
    const alvo = mapaConversas[convId]
    if (!alvo || !alvo.rec) continue
    try {
      // LEITOR TOLERANTE (réplica de lerHistConv do whatsapp_webhook_post.js —
      // JSVM não compartilha módulos): messages_history pode chegar como
      // STRING, BYTES (array de números UTF-8) ou array de objetos.
      const histBruto = alvo.rec.get('messages_history')
      let valor = histBruto
      const decodificarBytes = (bytes) => {
        let s = ''
        for (let i = 0; i < bytes.length; i++) {
          const bNum = bytes[i]
          if (bNum < 0x80) s += String.fromCharCode(bNum)
          else if (bNum >= 0xc0 && bNum < 0xe0 && i + 1 < bytes.length) {
            s += String.fromCharCode(((bNum & 0x1f) << 6) | (bytes[i + 1] & 0x3f))
            i += 1
          } else if (bNum >= 0xe0 && bNum < 0xf0 && i + 2 < bytes.length) {
            s += String.fromCharCode(
              ((bNum & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f),
            )
            i += 2
          } else if (bNum >= 0xf0 && i + 3 < bytes.length) {
            const cp =
              ((bNum & 0x07) << 18) |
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
      let arr = null
      for (let tent = 0; tent < 4; tent++) {
        if (typeof valor === 'string') {
          try {
            valor = JSON.parse(valor)
            continue
          } catch (_) {
            arr = null
            break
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
              arr = null
              break
            }
          }
          arr = valor
          break
        }
        arr = null
        break
      }
      if (!arr || typeof arr.length !== 'number') continue
      let mudou = false
      for (let i = 0; i < arr.length; i++) {
        const m = arr[i]
        if (!m || typeof m !== 'object') continue
        const mid = ('' + (m.media_id || m.meta_media_id || '')).trim()
        if (mid && alvo.tocadas[mid] && !(m.media_url || '').trim()) {
          arr[i] = Object.assign({}, m, { media_url: alvo.tocadas[mid] })
          mudou = true
          rel.bolhas_corrigidas++
        }
      }
      if (mudou) {
        alvo.rec.set('messages_history', JSON.stringify(arr))
        $app.save(alvo.rec)
        rel.conversas_corrigidas.push({
          conversa: convId,
          bolhas: Object.keys(alvo.tocadas).length,
        })
      }
    } catch (errH) {
      rel.detalhes_falhas.push({ conversa: convId, erro: 'histórico: ' + errH.message })
      rel.falhas++
    }
  }

  return e.json(200, rel)
}

routerAdd('POST', '/backend/v1/whatsapp/reparar-media', reparoMidiaHandler)
routerAdd('GET', '/backend/v1/whatsapp/reparar-media', reparoMidiaHandler)
