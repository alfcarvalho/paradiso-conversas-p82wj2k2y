routerAdd(
  'POST',
  '/backend/v1/knowledge/classify-document',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const textContent = (body.text_content || '').trim()
      const fileName = (body.file_name || 'documento').trim()
      const teamId = body.team_id || ''

      if (!textContent) {
        return e.badRequestError('text_content é obrigatório')
      }

      const prompt = `Você é um classificador inteligente e especialista pedagógico do sistema Nexo CRM Escolar.
Sua tarefa é analisar o conteúdo textual extraído do arquivo "${fileName}" e classificá-lo e distribuí-lo nas 7 seções oficiais da Base de Conhecimento Escolar:

As 7 seções são EXATAMENTE:
1. "about_school": Missão, valores, proposta pedagógica, diferenciais, confessionalidade, estrutura física, corpo docente, história da escola.
2. "practical_info": Horários de funcionamento/turnos (matutino, vespertino, integral), valores de mensalidades, taxas, alimentação, transporte, uniformes, descontos e formas de pagamento.
3. "enrollment_process": Passo a passo da admissão/matrícula e rematrícula, documentação obrigatória necessária, prazos, agendamento de entrevistas e visitas.
4. "annual_events": Calendário escolar, datas comemorativas, missas, feiras de ciências, eventos da família, reuniões pedagógicas e festas.
5. "faq": Perguntas e respostas frequentes para consulta rápida do Agente/famílias.
6. "message_templates": Modelos de mensagem para envio aos pais (saudações, confirmações de visita, pós-visita, lembretes de documentos, aniversários).
7. "handoff_rules": Regras de transbordo e encaminhamento para atendimento humano (ex: negociações financeiras, pedidos de bolsa, reclamações graves, emergências).

INSTRUÇÕES:
- Extraia e organize as partes relevantes do texto fornecido para cada uma das seções que tiverem dados correspondentes no documento.
- No campo "original_excerpt", inclua um resumo fiel do trecho original que motivou a classificação.
- No campo "extracted_content", elabore um texto pronto para ser salvo na seção correspondente da Base de Conhecimento. O conteúdo extraído deve estar em português natural e fluido, SEM caracteres de formatação markdown como ## ou ** a menos que sejam títulos de seção.
- Se houver perguntas e respostas explícitas, formate-as na seção "faq".
- Retorne APENAS um JSON válido estruturado como uma lista de objetos com as seguintes chaves para cada seção detectada:
[
  {
    "section": "about_school | practical_info | enrollment_process | annual_events | faq | message_templates | handoff_rules",
    "section_label": "Nome legível da seção em PT-BR",
    "original_excerpt": "Trecho ou resumo original...",
    "extracted_content": "Conteúdo extraído em Markdown formatado..."
  }
]

TEXTO EXTRAÍDO DO DOCUMENTO:
${textContent.length > 25000 ? textContent.substring(0, 25000) + '... [truncado]' : textContent}

Retorne ESTRITAMENTE o JSON array sem blocos de código adicionais além do JSON, sem comentários.`

      const aiReply = $ai.chat({
        model: 'smart',
        messages: [
          {
            role: 'system',
            content:
              'Você é um assistente especialista que responde apenas em formato JSON válido.',
          },
          { role: 'user', content: prompt },
        ],
      })

      const rawContent =
        aiReply.choices && aiReply.choices[0] && aiReply.choices[0].message
          ? aiReply.choices[0].message.content
          : '[]'

      let parsedSections = []
      try {
        let clean = rawContent.trim()
        if (clean.startsWith('```json')) {
          clean = clean
            .replace(/^```json/, '')
            .replace(/```$/, '')
            .trim()
        } else if (clean.startsWith('```')) {
          clean = clean.replace(/^```/, '').replace(/```$/, '').trim()
        }
        parsedSections = JSON.parse(clean)
      } catch (parseErr) {
        // Fallback default structure
        parsedSections = [
          {
            section: 'about_school',
            section_label: 'Sobre a Escola',
            original_excerpt: textContent.substring(0, 300),
            extracted_content: textContent,
          },
        ]
      }

      return e.json(200, {
        file_name: fileName,
        sections: parsedSections,
      })
    } catch (err) {
      console.log('Error in classify-document hook:', err.message)
      return e.json(500, {
        error: 'Erro ao classificar documento com IA',
        details: err.message,
      })
    }
  },
  $apis.requireAuth(),
)
