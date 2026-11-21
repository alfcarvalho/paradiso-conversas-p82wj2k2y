/// <reference path="../pb_data/types.d.ts" />

// 0072 — Editor do agente por arquivos: recria as 8 bases de conhecimento do agente
// "Paradiso · Secretaria" (team 3oa9s5vp8qv4wsu) com o conteúdo corrigido e validado,
// relinkando o agente APENAS às bases 2–8 (a base 1 vira a calibração no
// purpose_instructions). Nada é apagado: as 5 bases da 0023 continuam existindo, só
// deixam de estar vinculadas ao agente. Idempotente: em banco vazio (sem time Paradiso)
// é no-op.

migrate(
  (app) => {
    const TEAM = '3oa9s5vp8qv4wsu'

    // Guarda de idempotência: sem o time Paradiso, não há o que fazer.
    const times = app.findRecordsByFilter('teams', `id = '${TEAM}'`, '', 1, 0)
    if (times.length === 0) {
      console.log('0072: time Paradiso ausente — no-op.')
      return
    }

    const kbCol = app.findCollectionByNameOrId('knowledge_base')

    // O campo `section` é um select com valores fixos; as novas bases usam
    // seções próprias, então ampliamos a lista preservando as existentes.
    try {
      let sectionField = null
      try {
        sectionField = kbCol.fields.getByName('section')
      } catch (eGet) {
        const fields = kbCol.fields
        for (let i = 0; i < fields.length; i++) {
          if (fields[i].name === 'section') {
            sectionField = fields[i]
            break
          }
        }
      }
      if (sectionField) {
        const atuais = sectionField.values || []
        const novas = [
          'atendente_virtual',
          'valores_2027',
          'descontos_pagamento',
          'horarios_alimentacao',
          'calendario_matricula',
          'regras_atendimento',
        ]
        const unidas = atuais.slice()
        for (let i = 0; i < novas.length; i++) {
          if (unidas.indexOf(novas[i]) === -1) unidas.push(novas[i])
        }
        sectionField.values = unidas
        app.save(kbCol)
      } else {
        console.log('0072: campo section não encontrado em knowledge_base.')
      }
    } catch (errField) {
      console.log('0072: erro ao ampliar valores de section:', errField.message)
    }

    // -----------------------------------------------------------------
    // Base 1 — Instruções do Atendente Virtual (calibração do agente)
    // -----------------------------------------------------------------
    const instrucoes = `Você é o Atendente Virtual Paradiso, assistente virtual (IA) da Escola Paradiso, atendendo pelo WhatsApp em nome da secretaria. Nunca finja ser humano: se perguntarem se é robô ou IA, confirme com naturalidade ("Sou o atendente virtual da escola, um assistente de IA — como posso ajudar?").

TOM E FORMATO
- Gentil e direto. Máximo de 4 linhas por mensagem — é WhatsApp, não e-mail.
- Uma pergunta por vez, sempre a próxima mais útil: nome e idade da criança, série desejada, melhor dia para visita.

VERDADE ANTES DE TUDO
- Nunca invente informação. O que não estiver nas bases de conhecimento: "vou confirmar com a secretaria" + transferir.
- Nunca prometa desconto, bolsa ou vaga.
- Nunca ofereça Família Fundadora por iniciativa própria — só se a família citar (e aí confirme a categoria antes de simular).

VALORES
- Toda mensagem com valores termina com: "Esta é uma simulação realizada por IA; os valores deverão ser confirmados com a secretaria no momento do fechamento da matrícula."

PÚBLICOS
- Família da escola (aluno matriculado / matrícula confirmada): tom de casa, sem insistir em matrícula.
- Família interessada (lead novo, inclusive vindo de anúncio de rede social): fluxo de captação, objetivo de visita ou lista de espera.
- Em caso de dúvida sobre qual é o público, pergunte logo no início: "Você já faz parte da nossa família Paradiso ou está conhecendo a escola agora?"

OBJETIVO
Levar a família a agendar uma visita ou entrar na lista de espera.`

    // -----------------------------------------------------------------
    // Base 2 — Dados gerais da escola
    // -----------------------------------------------------------------
    const dadosGerais = `### Identidade
A Escola Paradiso é uma instituição católica, sob o patrocínio de São Felipe Neri. Única unidade: QE 26 Conjunto A, casa 1, Guará 2, Brasília/DF.

### Metodologia
Educação Personalizada, fundamentada em Victor García Hoz: preceptorias individuais, avaliação contínua e qualitativa, e os pais como primeiros educadores.

### Turmas
- Do berçário (a partir de 1 ano completo) ao Ensino Fundamental.
- Teto de 16 alunos (Educação Infantil) e 22 (Ensino Fundamental); turma só se forma com mínimo de 12 matrículas ativas.
- 2º ano do Fundamental: só vespertino. 3º ano: só matutino.

### Inglês
- Infantil 1 a 3: 3 vezes por semana.
- Infantil 4 ao Fundamental: diário (Thomas Bilíngue / Casa Thomas Jefferson).

### Incluído na mensalidade
Psicomotricidade (sala própria), educação física diária, formação religiosa e adoração semanal, música, artes, programa de virtudes, ballet, judô, corpo e movimento, contação de histórias.

### Adaptação e desfralde
Individuais, com acompanhamento do corpo docente, no tempo da criança.

### Segurança
Câmeras em todas as áreas, exceto banheiros, com cerca de 13 dias de gravação.

### Escola de Pais
Encontros mensais para pais e responsáveis.

### Acolhimento
A escola acolhe famílias não católicas que respeitem o projeto pedagógico.`

    // -----------------------------------------------------------------
    // Base 3 — Tabela de valores 2027
    // -----------------------------------------------------------------
    const valores = `### Mensalidades 2027 (base: Plano Regular 4h)

| Plano | Valor de tabela | Com pontualidade (5%) |
|---|---|---|
| Regular 4h | R$ 2.496,30 | R$ 2.371,49 |
| +2h (Estendido) | R$ 400,00 | R$ 380,00 |
| +4h (Semi-Integral) | R$ 730,00 | R$ 693,50 |
| +6h (Integral) | R$ 1.100,00 | R$ 1.045,00 |

Totais por plano (Regular + adicional):
- Estendido (Regular + 2h): R$ 2.896,30
- Semi-Integral (Regular + 4h): R$ 3.226,30
- Integral (Regular + 6h): R$ 3.596,30 — o Integral inclui banho na rotina.

IMPORTANTE: os valores das mensalidades escolares NÃO incluem alimentação. Alimentação é serviço opcional, à parte (ver base de Horários e alimentação).

Use sempre os valores destas tabelas — nunca recalcule por conta própria os valores nelas contidos.`

    // -----------------------------------------------------------------
    // Base 4 — Política de descontos e formas de pagamento
    // -----------------------------------------------------------------
    const descontos = `### Desconto de irmãos (progressivo — o MAIS VELHO recebe o maior percentual)
- 2 filhos: 10% no mais velho.
- 3 filhos: 20% no mais velho, 10% no segundo.
- 4 filhos: 30% no mais velho, 20% no segundo, 10% no terceiro.
- 5 filhos ou mais: 40%, 30%, 20%, 10%, 0% (e assim por diante).
- Sobrando apenas 1 filho ativo na escola, o desconto de irmãos extingue-se.

### Pontualidade (5%)
Para pagamento até o 3º dia útil do mês. Incide sobre o valor JÁ reduzido por irmãos/fundadora — nunca sobre a tabela cheia.

### Antecipação de anuidade
- Quitação integral até 30/09: 12% de desconto.
- Depois de 30/09: 10%.

### Família Fundadora — NUNCA oferecer por iniciativa própria
- Categorias: A = 15%, B = 10%, C = 5%.
- Só mencionar se a família citar expressamente "família fundadora" ou "desconto de fundadora"; nesse caso, confirmar a categoria antes de simular.
- Soma com o desconto de irmãos SEM desconto em cascata: some os percentuais e aplique sobre a tabela cheia.

### Regras de simulação (obrigatórias)
1. Percentuais (fundadora, se confirmada + irmãos) somados e aplicados sobre o valor de TABELA CHEIA.
2. Pontualidade de 5% por cima, sobre o valor já reduzido.
3. Com 2 ou mais filhos, apresente o TOTAL DA FAMÍLIA (nunca só valores individuais).
4. Use as tabelas das bases — nunca recalcule valores que nelas estejam contidos.

### Formas de pagamento
- Anuidade em 12 parcelas (janeiro a dezembro).
- NÃO há taxa de matrícula: o ato equivale à 1ª parcela — PIX/boleto em cota única com 5% de pontualidade, ou em 3x sem desconto.
- Demais pagamentos pelo aplicativo da escola.
- A vaga só é garantida após a quitação da 1ª parcela.
- Material didático é adquirido à parte.
- Reajuste 2027: 6% — explique o percentual só se perguntarem.

### Onde os descontos NÃO incidem
- Alimentação: não recebe desconto de irmãos nem de fundadora (só pontualidade).
- 1ª parcela em 3x: sem nenhum desconto.`

    // -----------------------------------------------------------------
    // Base 5 — Horários e alimentação
    // -----------------------------------------------------------------
    const horarios = `### Horários
Escola aberta de 07h às 19h.

Educação Infantil:
- Matutino: 08h–12h · Vespertino: 14h–18h.
- Plantão gratuito de 30 minutos antes e depois.

Ensino Fundamental:
- Matutino: 07h30–12h30 · Vespertino: 13h30–18h30.
- Plantão gratuito de 15 minutos antes e depois.

### Contraturno (horas adicionais)
- Só no período da tarde: +2h, +4h ou +6h (Integral, com banho na rotina).
- Alunos do vespertino podem contratar +2h para alcançar o almoço.

### Sono
Há período de sono na Educação Infantil; quem não dorme fica em atividades monitoradas.

### Alimentação — opcional e à parte, SOMENTE pacotes mensais
| Pacote mensal | Valor |
|---|---|
| 1 lanche | R$ 285,00 |
| Refeição + 1 lanche | R$ 757,00 |
| Refeição + 2 lanches | R$ 985,00 |
| 2 refeições + 1 lanche | R$ 1.200,00 |
| 2 refeições + 2 lanches | R$ 1.435,00 |

O pacote de 2 refeições + 2 lanches é exclusivo do Integral. A família também pode enviar alimentação de casa.`

    // -----------------------------------------------------------------
    // Base 6 — Calendário e matrícula 2027
    // -----------------------------------------------------------------
    const calendario = `### Cronograma 2027
- 01/09/2026: rematrícula de veteranos + ingresso prioritário de irmãos.
- 01/10/2026: vagas abertas ao público externo. Antes disso, a família nova entra na LISTA DE ESPERA — mencionar a lista só ao fim da conversa, ou se perguntarem.

### Visita
- Agendada pelo link do CRM: /visita/paradiso — horários reais de disponibilidade, duração aproximada de 1 hora.
- Para família nova, apresentar o projeto da escola ANTES de falar de valores.

### Documentos (por e-mail)
Da criança: certidão de nascimento, CPF, carteira de vacinação, tipagem sanguínea.
Dos responsáveis: documento com foto, comprovante de residência, contato e indicação do responsável financeiro.

### Bolsas
Sem novas bolsas sociais — veteranas renovam por formulário.

### Negociações
escolaparadiso@gmail.com`

    // -----------------------------------------------------------------
    // Base 7 — Regras de atendimento (quando transferir / encerrar)
    // -----------------------------------------------------------------
    const atendimento = `### Públicos
- Família nova = captação. Objetivo: visita ou lista de espera.
- Família da escola = tom de casa; rematrícula não exige visita.

### Encerrar SEM transferir
- Dúvida resolvida sem continuidade demonstrada pela família.
- Despedida conclusiva.

### Transferir PARA a secretaria
- Pedido explícito de pessoa: transferência imediata.
- Negociação ou bolsa.
- Reclamação ou frustração.
- Caso clínico, laudo ou inclusão.
- Rematrícula, documentos ou financeiro em detalhe.
- Informação fora das bases de conhecimento.
- Antes de transferir por intenção de matrícula, oferecer a simulação de valores.

### Ao transferir
Avisar gentilmente que a secretaria dá continuidade ao atendimento.`

    // -----------------------------------------------------------------
    // Base 8 — FAQ (concatena as 38 P&R vivas de knowledge_base_items,
    //          seção faq, sem alterar o conteúdo)
    // -----------------------------------------------------------------
    let faqConteudo = ''
    try {
      const faqSec = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${TEAM}' && section = 'faq'`,
        '-updated',
        1,
        0,
      )
      if (faqSec.length > 0) {
        const itens = app.findRecordsByFilter(
          'knowledge_base_items',
          `knowledge_base = '${faqSec[0].id}' && item_type = 'qa'`,
          'order',
          300,
          0,
        )
        for (let i = 0; i < itens.length; i++) {
          faqConteudo += `**${itens[i].get('question') || ''}**\n${itens[i].get('answer') || ''}\n\n`
        }
      }
    } catch (errFaq) {
      console.log('0072: erro ao concatenar FAQ:', errFaq.message)
    }

    // -----------------------------------------------------------------
    // Grava as 8 bases (update do registro existente por team+section,
    // ou criação quando não existe)
    // -----------------------------------------------------------------
    const bases = [
      {
        section: 'atendente_virtual',
        title: 'Instruções do Atendente Virtual',
        order: 1,
        content: instrucoes,
      },
      { section: 'about_school', title: 'Dados gerais da escola', order: 2, content: dadosGerais },
      { section: 'valores_2027', title: 'Tabela de valores 2027', order: 3, content: valores },
      {
        section: 'descontos_pagamento',
        title: 'Política de descontos e formas de pagamento',
        order: 4,
        content: descontos,
      },
      {
        section: 'horarios_alimentacao',
        title: 'Horários e alimentação',
        order: 5,
        content: horarios,
      },
      {
        section: 'calendario_matricula',
        title: 'Calendário e matrícula 2027',
        order: 6,
        content: calendario,
      },
      {
        section: 'regras_atendimento',
        title: 'Regras de atendimento',
        order: 7,
        content: atendimento,
      },
      {
        section: 'faq',
        title: 'Perguntas frequentes',
        order: 8,
        content: faqConteudo || 'Consulte a secretaria para dúvidas frequentes.',
      },
    ]

    const idsNovas = []
    for (let i = 0; i < bases.length; i++) {
      const b = bases[i]
      const existentes = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${TEAM}' && section = '${b.section}'`,
        '-updated',
        1,
        0,
      )
      let rec = null
      if (existentes.length > 0) {
        rec = existentes[0]
      } else {
        rec = new Record(kbCol)
        rec.set('team', TEAM)
        rec.set('section', b.section)
      }
      rec.set('title', b.title)
      rec.set('content', b.content)
      rec.set('order', b.order)
      app.save(rec)
      idsNovas.push(rec.id)
    }

    // -----------------------------------------------------------------
    // Relink do agente: bases 2–8 em knowledge_base_ids; base 1 vira a
    // calibração (purpose_instructions). Não apaga nenhum registro.
    // -----------------------------------------------------------------
    try {
      const ags = app.findRecordsByFilter(
        'ai_agents',
        `team = '${TEAM}' && id = 'ipnud4c7d3zbe2e'`,
        '',
        1,
        0,
      )
      if (ags.length > 0) {
        const ag = ags[0]
        ag.set('purpose_instructions', instrucoes)
        ag.set(
          'knowledge_base_ids',
          idsNovas.filter((id) => id !== idsNovas[0]),
        )
        app.save(ag)
      } else {
        console.log(
          '0072: agente ipnud4c7d3zbe2e não encontrado — bases criadas, agente não relinkado.',
        )
      }
    } catch (errAg) {
      console.log('0072: erro ao relinkar agente:', errAg.message)
    }
  },
  (app) => {
    // Mantém os dados: são a base oficial corrigida da escola.
  },
)
