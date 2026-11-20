// whatsapp_ai_review — POST /backend/v1/whatsapp/ai-review
//
// Revisão de documentos da base de conhecimento pelo próprio provedor de IA
// que o motor do agente já usa ($ai.chat, model 'fast' — mesmo motor de
// whatsapp_simulate_incoming.js). Recebe { texto, titulo? } e devolve
// { sugestoes: [{ tipo, titulo, detalhe }] } — SÓ sugestões: o operador
// decide aplicar. Não edita registros.
//
// Erros do provedor viram 503 com mensagem amigável (a tela mostra direto).

routerAdd(
  'POST',
  '/backend/v1/whatsapp/ai-review',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const texto = String(body.texto || '').trim()
      const titulo = String(body.titulo || '').trim()

      if (!texto) {
        return e.badRequestError('Informe o texto do documento para revisão.')
      }
      if (texto.length > 40000) {
        return e.badRequestError(
          'O documento é muito longo (máximo de 40.000 caracteres). Divida em documentos menores e revise cada parte.',
        )
      }

      const system =
        'Você é um auditor de bases de conhecimento de um chatbot de atendimento de uma escola particular brasileira. ' +
        'Recebe o texto de um documento da base e aponta problemas. Responda SEMPRE apenas com um JSON válido, sem cercas de código e sem texto fora do JSON, no formato: ' +
        '{"sugestoes":[{"tipo":"desatualizado|contradicao|tom|claridade","titulo":"...","detalhe":"..."}]}. ' +
        'Procure por: (1) valores, datas, prazos ou procedimentos que pareçam desatualizados (ex.: anos anteriores ao ano letivo corrente, prazos vencidos); ' +
        '(2) instruções ou valores que se contradigam dentro do próprio texto; ' +
        '(3) tom inadequado para WhatsApp de secretaria escolar (muito longo, formal demais, promessas indevidas); ' +
        '(4) trechos confusos ou ambíguos que confundiriam o atendente virtual. ' +
        'Seja específico: cite o trecho problemático no campo "titulo" e explique no campo "detalhe". ' +
        'No máximo 8 sugestões. Se não encontrar problemas, devolva a lista vazia.'

      const user =
        (titulo ? 'Documento: ' + titulo + '\n' : '') +
        'Texto do documento a revisar:\n---\n' +
        texto +
        '\n---'

      let raw = ''
      try {
        const aiReply = $ai.chat({
          model: 'fast',
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        })
        raw =
          (aiReply &&
            aiReply.choices &&
            aiReply.choices[0] &&
            aiReply.choices[0].message &&
            aiReply.choices[0].message.content) ||
          ''
      } catch (errAi) {
        console.log('ai-review: provedor de IA falhou:', errAi.message)
        return e.json(503, {
          error:
            'O serviço de revisão por IA não respondeu agora. Tente novamente em alguns instantes — seu texto não foi alterado.',
        })
      }

      if (!raw.trim()) {
        return e.json(503, {
          error:
            'A IA não retornou análise. Tente novamente em alguns instantes — seu texto não foi alterado.',
        })
      }

      // O modelo pode cercar o JSON em ```json ... ``` — limpa antes de parsear.
      let limpo = raw.trim()
      limpo = limpo
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```\s*$/, '')
        .trim()

      let parseado = null
      try {
        parseado = JSON.parse(limpo)
      } catch (errParse) {
        // Fallback: tenta extrair o primeiro objeto {...} da resposta
        const ini = limpo.indexOf('{')
        const fim = limpo.lastIndexOf('}')
        if (ini !== -1 && fim > ini) {
          try {
            parseado = JSON.parse(limpo.substring(ini, fim + 1))
          } catch (_) {}
        }
      }

      let sugestoes = []
      if (parseado && Array.isArray(parseado.sugestoes)) {
        for (let i = 0; i < parseado.sugestoes.length && i < 8; i++) {
          const s = parseado.sugestoes[i] || {}
          if (!s.titulo && !s.detalhe) continue
          sugestoes.push({
            tipo: String(s.tipo || 'claridade'),
            titulo: String(s.titulo || ''),
            detalhe: String(s.detalhe || ''),
          })
        }
      } else if (typeof parseado === 'string' && parseado.trim()) {
        // O modelo respondeu texto corrido: embute como uma sugestão única de tom
        sugestoes = [{ tipo: 'claridade', titulo: 'Observação da IA', detalhe: parseado.trim() }]
      }

      return e.json(200, { sugestoes: sugestoes })
    } catch (err) {
      console.log('ai-review: erro inesperado:', err.message)
      return e.json(500, {
        error: 'Não foi possível concluir a revisão. Tente novamente em alguns instantes.',
      })
    }
  },
  $apis.requireAuth(),
)
