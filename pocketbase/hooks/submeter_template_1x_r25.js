// ============================================================================
// ROTA 1x — Run 25/26, caso-teste P5: submeter o template boas_vindas_agendamento
// à Meta pela lógica real de submissão (mesma da rota /templates/meta/submeter).
//
// NEUTRALIZADA em 26/11/2026 (Run 26): executada com sucesso — a Meta aceitou a
// edição do template (meta_template_id 1772832630680748, resposta PENDING) e o
// status local ficou "pending" (em análise). Como as outras rotas 1x do
// projeto, o corpo abaixo foi transformado em só-comentário para a rota
// responder 404. NÃO REATIVAR.
//
// Corpo original (comentado):
//
// routerAdd(
//   'GET',
//   '/backend/v1/templates/meta/submeter-1x-r25',
//   (e) => {
//     const info = e.requestInfo()
//     const token = (info && info.query && info.query.token) || ''
//     if (token !== 'run25-templates-exec-614823') {
//       return e.json(403, { error: 'Não autorizado.' })
//     }
//     try {
//       const lista = $app.findRecordsByFilter(
//         'message_templates',
//         'meta_template_name = {:n} || name = {:n}',
//         '-created',
//         5,
//         0,
//         { n: 'boas_vindas_agendamento' },
//       )
//       if (lista.length === 0) {
//         return e.json(404, { ok: false, erro: 'template boas_vindas_agendamento não encontrado' })
//       }
//       const reg = lista[0]
//       const nomeMeta = (reg.getString('meta_template_name') || reg.getString('name') || '').trim()
//       const corpo = reg.getString('body') || ''
//       const rodape = reg.getString('footer') || ''
//       const cabecalho = reg.getString('header_text') || ''
//       const categoria = (reg.getString('meta_category') || 'UTILITY').toUpperCase()
//       const idioma = reg.getString('language') || 'pt_BR'
//       const metaTemplateId = (reg.getString('meta_template_id') || '').trim()
//
//       let token2 = ''
//       let pid = ''
//       try {
//         token2 = ($secrets.get('WHATSAPP_TOKEN') || '').trim()
//         pid = ($secrets.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
//       } catch (_) {}
//       if (!token2) token2 = ($os.getenv('WHATSAPP_TOKEN') || '').trim()
//       if (!pid) pid = ($os.getenv('WHATSAPP_PHONE_NUMBER_ID') || '').trim()
//       if (!token2) return e.json(400, { ok: false, erro: 'WHATSAPP_TOKEN ausente' })
//
//       let waba = ($os.getenv('WHATSAPP_BUSINESS_ACCOUNT_ID') || '').trim()
//       if (!waba) waba = '1435566525420708'
//
//       const componentes = []
//       if (cabecalho.trim())
//         componentes.push({ type: 'HEADER', format: 'TEXT', text: cabecalho.trim() })
//       const corpoMeta = { type: 'BODY', text: corpo }
//       const numeros = []
//       const reVars = /\{\{(\d+)\}\}/g
//       let m = reVars.exec(corpo)
//       while (m) {
//         const n = parseInt(m[1], 10)
//         if (numeros.indexOf(n) === -1) numeros.push(n)
//         m = reVars.exec(corpo)
//       }
//       numeros.sort((a, b) => a - b)
//       if (numeros.length > 0) {
//         const exemplos = []
//         for (let i = 1; i <= numeros[numeros.length - 1]; i++) exemplos.push('exemplo ' + i)
//         corpoMeta.example = { body_text: [exemplos] }
//       }
//       componentes.push(corpoMeta)
//       if (rodape.trim()) componentes.push({ type: 'FOOTER', text: rodape.trim() })
//
//       let urlMeta = ''
//       let payload = {}
//       let modo = 'criacao'
//       if (metaTemplateId) {
//         modo = 'edicao'
//         urlMeta = 'https://graph.facebook.com/v21.0/' + metaTemplateId
//         payload = { category: categoria, components: componentes }
//       } else {
//         modo = 'criacao'
//         urlMeta = 'https://graph.facebook.com/v21.0/' + waba + '/message_templates'
//         payload = { name: nomeMeta, language: idioma, category: categoria, components: componentes }
//       }
//
//       const res = $http.send({
//         url: urlMeta,
//         method: 'POST',
//         headers: {
//           Authorization: 'Bearer ' + token2,
//           'Content-Type': 'application/json',
//           Accept: 'application/json',
//         },
//         body: JSON.stringify(payload),
//         timeout: 25,
//       })
//       const jr = res.json || {}
//       const okEnvio = res.statusCode >= 200 && res.statusCode < 300
//       if (okEnvio) {
//         reg.set('status', 'pending')
//         reg.set('synced_at', new Date().toISOString())
//         try {
//           $app.save(reg)
//         } catch (errSave) {
//           return e.json(500, { ok: true, meta: 'aceito', erro_salvar_status: errSave.message })
//         }
//         return e.json(200, {
//           ok: true,
//           modo,
//           meta_template_id: metaTemplateId || jr.id || '',
//           status_meta: jr.status || 'PENDING',
//           status_crm_depois: reg.getString('status'),
//           componentes_enviados: componentes,
//         })
//       }
//       return e.json(200, {
//         ok: false,
//         modo,
//         status_http: res.statusCode,
//         erro: (jr.error && jr.error.message) || 'A Meta recusou a submissão',
//         codigo: (jr.error && jr.error.code) || 0,
//         subcodigo: (jr.error && jr.error.error_subcode) || 0,
//         detalhe: (jr.error && jr.error.error_user_msg) || '',
//       })
//     } catch (err) {
//       return e.json(500, { ok: false, erro: err.message })
//     }
//   },
// )
// ============================================================================
