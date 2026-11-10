/// <reference path="../pb_data/types.d.ts" />

// 0023 — Base de conhecimento OFICIAL da Escola Paradiso (documento consolidado de 08/09/2026)
//
// Substitui integralmente o conteúdo da 0022 pelo manual homologado como "fonte única
// e mandatória" pela escola. Correções relevantes em relação à versão anterior:
//  - desconto de irmãos é PROGRESSIVO POR IDADE (o mais velho recebe o maior percentual);
//  - Família Fundadora nunca é oferecida espontaneamente (só se a família citar);
//  - alimentação tem apenas os 5 pacotes oficiais e NÃO recebe desconto de irmão/fundadora;
//  - a estrutura de preço é base 4h + horas adicionais, não quatro mensalidades soltas;
//  - tabelas prontas de consulta obrigatória (escada de 0% a 80%);
//  - aviso obrigatório de simulação por IA em toda resposta com valores.

migrate(
  (app) => {
    const TEAM = '3oa9s5vp8qv4wsu'

    const kbCol = app.findCollectionByNameOrId('knowledge_base')

    // -----------------------------------------------------------------
    // Escadas de consulta (geradas aqui para não haver erro de digitação)
    // -----------------------------------------------------------------
    const baseRegular = 2496.3
    const adicionais = [
      { key: '+2h (Estendido)', valor: 400.0 },
      { key: '+4h (Semi-Integral)', valor: 730.0 },
      { key: '+6h (Integral)', valor: 1100.0 },
    ]

    const fmt = (v) =>
      'R$ ' +
      v
        .toFixed(2)
        .replace('.', ',')
        .replace(/\B(?=(\d{3})+(?!\d))/g, '.')

    let escadaRegular = '| Desconto | Mensalidade | Com pontualidade (5%) |\n|---|---|---|\n'
    for (let d = 0; d <= 80; d += 5) {
      const v = baseRegular * (1 - d / 100)
      escadaRegular += '| ' + d + '% | ' + fmt(v) + ' | ' + fmt(v * 0.95) + ' |\n'
    }

    let escadaAdicionais =
      '| Desconto | +2h (Estendido) | +2h c/ pont. | +4h (Semi-Integral) | +4h c/ pont. | +6h (Integral) | +6h c/ pont. |\n|---|---|---|---|---|---|---|\n'
    for (let d = 0; d <= 80; d += 5) {
      let linha = '| ' + d + '% |'
      for (let a = 0; a < adicionais.length; a++) {
        const v = adicionais[a].valor * (1 - d / 100)
        linha += ' ' + fmt(v) + ' | ' + fmt(v * 0.95) + ' |'
      }
      escadaAdicionais += linha + '\n'
    }

    const alimentacao = [
      { nome: '1 lanche', valor: 285.0 },
      { nome: '1 refeição + 1 lanche', valor: 757.0 },
      { nome: '1 refeição + 2 lanches', valor: 985.0 },
      { nome: '2 refeições + 1 lanche', valor: 1200.0 },
      { nome: '2 refeições + 2 lanches', valor: 1435.0 },
    ]
    let tabelaAlimentacao =
      '| Pacote mensal | Valor de tabela | Com pontualidade (5%) |\n|---|---|---|\n'
    for (let i = 0; i < alimentacao.length; i++) {
      tabelaAlimentacao +=
        '| ' +
        alimentacao[i].nome +
        ' | ' +
        fmt(alimentacao[i].valor) +
        ' | ' +
        fmt(alimentacao[i].valor * 0.95) +
        ' |\n'
    }

    let tabelaIrm =
      '| Filhos | Posição | Desconto | Mensalidade | Com pontualidade |\n|---|---|---|---|---|\n'
    const linhasIrm = [
      { comp: '1 filho', pos: 'Único', d: 0 },
      { comp: '2 filhos', pos: '1º (mais velho)', d: 10 },
      { comp: '2 filhos', pos: '2º (mais novo)', d: 0 },
      { comp: '3 filhos', pos: '1º (mais velho)', d: 20 },
      { comp: '3 filhos', pos: '2º (intermediário)', d: 10 },
      { comp: '3 filhos', pos: '3º (mais novo)', d: 0 },
      { comp: '4 filhos', pos: '1º (mais velho)', d: 30 },
      { comp: '4 filhos', pos: '2º', d: 20 },
      { comp: '4 filhos', pos: '3º', d: 10 },
      { comp: '4 filhos', pos: '4º (mais novo)', d: 0 },
    ]
    for (let i = 0; i < linhasIrm.length; i++) {
      const l = linhasIrm[i]
      const v = baseRegular * (1 - l.d / 100)
      tabelaIrm +=
        '| ' +
        l.comp +
        ' | ' +
        l.pos +
        ' | ' +
        l.d +
        '% | ' +
        fmt(v) +
        ' | ' +
        fmt(v * 0.95) +
        ' |\n'
    }

    // -----------------------------------------------------------------
    // Seções
    // -----------------------------------------------------------------
    const secoes = [
      {
        section: 'about_school',
        title: 'Sobre a Escola Paradiso',
        order: 1,
        content: `### Identidade
A Escola Paradiso é uma instituição de ensino **católica**, no Guará (Brasília/DF), fundada por iniciativa de famílias comprometidas com formação acadêmica e humana sólidas.

Adota a **Educação Personalizada**, fundamentada no pedagogo Victor García Hoz: respeito à individualidade e desenvolvimento integral do educando. Acolhe famílias não católicas, desde que compreendam e respeitem o projeto pedagógico e os princípios cristãos.

### Turmas e faixa etária
- Teto de **16 alunos** na Educação Infantil e **22 alunos** no Ensino Fundamental.
- Turma só se forma com o mínimo de **12 matrículas ativas**.
- **Idade mínima de ingresso: 1 ano completo.**
- 2º ano do Fundamental funciona **só no vespertino**; 3º ano, **só no matutino**.

### Inglês
- **Infantil 1, 2 e 3:** 3 vezes por semana (foco em vínculo afetivo com a professora regente, fase de desfralde).
- **Do Infantil 4 ao Fundamental:** carga **diária**, em parceria com a Thomas Bilíngue.

### Incluído na mensalidade
Psicomotricidade e educação física diária · formação religiosa e adoração semanal · iniciação musical e artes visuais · programa de virtudes e autonomia · inglês · ballet · judô · corpo e movimento · contação de histórias · leitura em voz alta · motricidade fina.

### Adaptação e desfralde
A adaptação é planejada individualmente com o corpo docente, conforme a idade, e a presença dos pais nos primeiros dias é facultada e estimulada. O desfralde é conduzido no tempo da criança, em harmonia com a família.

### Segurança
Câmeras em todas as áreas de circulação interna, salas e pátios (exceto banheiros), com gravações preservadas por cerca de 13 dias.

### Escola de Pais
Encontros mensais e palestras formativas exclusivos para pais e responsáveis.`,
      },
      {
        section: 'practical_info',
        title: 'Valores 2027, horários e pagamento',
        order: 2,
        content: `### Estrutura de preço
A mensalidade do **Plano Regular (4 horas)** é o valor base, igual para todas as turmas da Educação Infantil ao Ensino Fundamental: **R$ 2.496,30**.

Permanência maior e alimentação são **contratados à parte e somados** ao plano regular:

| Serviço | Valor de tabela | Com pontualidade (5%) |
|---|---|---|
| Plano Regular (4h) | R$ 2.496,30 | R$ 2.371,49 |
| Horas adicionais +2h (Período Estendido) | R$ 400,00 | R$ 380,00 |
| Horas adicionais +4h (Semi-Integral) | R$ 730,00 | R$ 693,50 |
| Horas adicionais +6h (Integral) | R$ 1.100,00 | R$ 1.045,00 |

Ou seja: Estendido (6h) = R$ 2.896,30 · Semi-Integral (8h) = R$ 3.226,30 · Integral (10h) = R$ 3.596,30.

### Alimentação (mensal, opcional)
${tabelaAlimentacao}
Regras da alimentação:
- É **optativa** e faturada separadamente. A família pode enviar lanche e refeição de casa.
- **Não existem valores avulsos** para lanche ou almoço individual — só os pacotes mensais.
- O pacote **2 refeições + 2 lanches** é exclusivo para quem contrata as **+6h (Integral)**.
- O período regular **não inclui** refeições.

### Horários
Escola aberta das **07h00 às 19h00**.

**Educação Infantil**
- Regular matutino: 08h00 às 12h00 · Regular vespertino: 14h00 às 18h00
- Plantão gratuito de 30 min antes e depois: matutino 07h30–12h30 · vespertino 13h30–18h30

**Ensino Fundamental**
- Regular matutino: 07h30 às 12h30 · Regular vespertino: 13h30 às 18h30
- Plantão gratuito de 15 min antes e depois: matutino 07h15–12h45 · vespertino 13h15–18h45

**Contraturno (horas adicionais)** — só no turno da tarde, para alunos matriculados: +2h (Estendido), +4h (Semi-Integral) e +6h (Integral, com banho na rotina).
Alunos do regular vespertino podem contratar o Estendido (+2h) e chegar mais cedo para o almoço.
Há período de sono e repouso após o almoço na Educação Infantil; quem não dorme vai para atividades lúdicas monitoradas.

### Pagamento
- Anuidade em **12 parcelas (janeiro a dezembro)**.
- **Não há taxa de matrícula.** O ato de matrícula equivale à quitação da 1ª parcela (competência janeiro), via PIX ou boleto.
- A 1ª parcela pode ser em **cota única com 5% de pontualidade** ou **em até 3x no boleto, sem desconto**.
- Demais parcelas são faturadas pelo aplicativo oficial da escola.
- **A vaga só é garantida após a quitação da primeira parcela.**
- Material didático e apostilas **não estão inclusos** e são comprados à parte.

### Reajuste 2027
Recomposição de **6%**, conforme a Lei Federal 9.870/1999. Só explicar o percentual se a família perguntar.`,
      },
      {
        section: 'enrollment_process',
        title: 'Matrícula 2027: cronograma, documentos e visitas',
        order: 3,
        content: `### Cronograma oficial 2027
- **01/09/2026:** início do período exclusivo de rematrícula de alunos veteranos e ingresso prioritário de irmãos.
- **05/09/2026:** prazo limite para documentação de bolsas sociais.
- **01/10/2026:** abertura formal das vagas remanescentes ao público externo.
- **Lista de espera:** cadastro imediato recomendado. Irmãos de alunos matriculados têm prioridade até o fim da fase de rematrículas.

Durante setembro, famílias de matrícula nova são atendidas normalmente (proposta pedagógica, valores, simulações e visita). Só **ao final da conversa**, ou se perguntarem, explique que o período de novas matrículas abre em 1º de outubro e ofereça a lista de espera.

### Agendamento de visita
Link oficial: https://calendar.app.google/11vQWHvHEu2J43MT8

Antes de apresentar tabelas numéricas a uma família nova, pergunte se já conhecem o projeto formativo, introduza a Educação Personalizada e convide para a visita presencial.

### Documentação
A matrícula é formalizada por **link enviado por e-mail** aos responsáveis, com as instruções e os campos de anexo:
- **Da criança:** certidão de nascimento, CPF, carteira de vacinação atualizada e comprovante de tipagem sanguínea.
- **Dos responsáveis:** documento oficial com foto (RG e CPF), comprovante de residência, e-mail e telefone para contato, e indicação formal do responsável financeiro.

### Bolsas sociais
A escola **não concede novas bolsas sociais**. Famílias veteranas que já têm o benefício renovam pelo formulário: forms.gle/W3eSJZeiWQ3sy24A8
Pedidos excepcionais de negociação são tratados por e-mail: escolaparadiso@gmail.com`,
      },
      {
        section: 'faq',
        title: 'Simulações e descontos (tabelas oficiais)',
        order: 4,
        content: `### Como calcular (obrigatório)
1. **Somar os percentuais** que incidem sobre o aluno (fundadora, se confirmada + irmão).
2. Aplicar a soma sobre o **valor de tabela cheio**.
3. Aplicar os **5% de pontualidade sobre a base já reduzida**.

**Proibido:** desconto sobre desconto (cascata) e pontualidade sobre o valor bruto quando houver desconto de irmão ou fundadora.

### Desconto de irmãos (progressivo por idade — o MAIS VELHO ganha mais)
${tabelaIrm}
Com 5 ou mais filhos, cada irmão recebe 10% cumulativos por irmão mais novo matriculado (40%, 30%, 20%, 10%, 0%). Só detalhar se perguntarem.

Se restar apenas um filho ativo, o desconto de irmãos é extinto.

### Desconto de pontualidade (5%)
Para pagamento integral até o **3º dia útil** do mês de competência. Incide sobre o valor **já reduzido** por irmãos/fundadora — nunca sobre a tabela cheia. Atraso perde o benefício no mês.

### Antecipação de anuidade
- Quitação integral até **30/09/2026: 12%** de desconto.
- A partir de **01/10/2026: 10%**.

### Família Fundadora (NUNCA oferecer por iniciativa própria)
Categorias: **A = 15%**, **B = 10%**, **C = 5%**.
Só mencionar se a família disser expressamente "família fundadora" ou "desconto de fundadora". Nesse caso, confirmar a categoria antes de simular. Aplicar em conjunto com irmãos **somando os percentuais**.

### Escada de consulta — Mensalidade Regular (base R$ 2.496,30)
${escadaRegular}
### Escada de consulta — Horas adicionais
${escadaAdicionais}
### Onde os descontos NÃO incidem
- **Alimentação:** não recebe desconto de irmão nem de fundadora. Só pontualidade.
- **1ª parcela em até 3x:** sem nenhum desconto.`,
      },
      {
        section: 'handoff_rules',
        title: 'Quando transferir para a secretaria',
        order: 5,
        content: `### Encerrar a conversa (sem transferir)
- A dúvida foi resolvida e a família não demonstra continuidade.
- A família diz claramente que não vai seguir com a matrícula.
- A família agradece e se despede de forma conclusiva.

### Transferir para a secretaria
- A família **pede explicitamente** para falar com uma pessoa ou com a secretaria → transferência imediata.
- A família manifesta **intenção concreta de efetivar ou formalizar** a matrícula/rematrícula → **antes de transferir, ofereça a simulação de valores**; transfira depois da simulação ou se a família recusar e insistir.

### Ao transferir
Use redação cordial e acolhedora, dizendo que a secretaria dá continuidade imediata ao atendimento.

### Nunca
- Oferecer ou citar desconto de Família Fundadora sem provocação.
- Prometer desconto, bolsa ou vaga.
- Inventar informação que não esteja nesta base.`,
      },
    ]

    for (let i = 0; i < secoes.length; i++) {
      const s = secoes[i]
      const existente = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${TEAM}' && section = '${s.section}'`,
        '-updated',
        1,
        0,
      )
      let rec = null
      if (existente.length > 0) {
        rec = existente[0]
      } else {
        rec = new Record(kbCol)
        rec.set('team', TEAM)
        rec.set('section', s.section)
      }
      rec.set('title', s.title)
      rec.set('content', s.content)
      rec.set('order', s.order)
      app.save(rec)
    }

    // -----------------------------------------------------------------
    // P&R — substitui as da 0022 pelas oficiais
    // -----------------------------------------------------------------
    try {
      const faqSec = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${TEAM}' && section = 'faq'`,
        '-updated',
        1,
        0,
      )
      if (faqSec.length > 0) {
        const kbId = faqSec[0].id
        const itemsCol = app.findCollectionByNameOrId('knowledge_base_items')

        const antigos = app.findRecordsByFilter(
          'knowledge_base_items',
          `team = '${TEAM}' && knowledge_base = '${kbId}'`,
          'order',
          300,
          0,
        )
        for (let i = 0; i < antigos.length; i++) app.delete(antigos[i])

        const qas = [
          {
            q: 'Qual o valor da mensalidade?',
            a: 'A mensalidade do nosso Plano Regular (4h) é R$ 2.496,30, ficando por R$ 2.371,49 com o desconto de pontualidade de 5% para pagamentos até o vencimento. Deseja que eu simule incluindo horas adicionais ou alimentação?',
          },
          {
            q: 'Tem desconto para irmãos?',
            a: 'Temos sim! O desconto é progressivo e vai para o filho mais velho: com 2 filhos, 10% no mais velho; com 3 filhos, 20% no mais velho e 10% no segundo; com 4 filhos, 30%, 20% e 10%. Gostaria que eu simulasse os valores para a sua família?',
          },
          {
            q: 'Tem desconto para 3 filhos?',
            a: 'Sim! Para 3 filhos no Plano Regular: o 1º (mais velho) fica R$ 1.897,19 com pontualidade, o 2º fica R$ 2.134,34 e o 3º fica R$ 2.371,49. O total da família fica em R$ 6.403,02 por mês com pontualidade. Esta é uma simulação realizada por IA; os valores deverão ser confirmados com a secretaria no momento do fechamento da matrícula.',
          },
          {
            q: 'Sou família fundadora, tenho desconto?',
            a: 'Sim! As famílias fundadoras têm desconto conforme a categoria cadastrada: Categoria A (15%), B (10%) ou C (5%). Poderia confirmar em qual categoria sua família está para eu apresentar os valores exatos? Esta é uma simulação realizada por IA; os valores deverão ser confirmados com a secretaria no momento do fechamento da matrícula.',
          },
          {
            q: 'Quanto fica o período integral?',
            a: 'O Plano Regular (4h) é R$ 2.496,30 e o Integral soma +R$ 1.100,00 de horas adicionais, totalizando R$ 3.596,30. Com pontualidade fica R$ 3.416,49. No Integral o banho já está incluso na rotina. Quer que eu inclua a alimentação na simulação?',
          },
          {
            q: 'Qual a diferença entre Estendido, Semi-integral e Integral?',
            a: 'Todos partem do Plano Regular de 4h: Estendido soma +2h (R$ 400,00), Semi-Integral soma +4h (R$ 730,00) e Integral soma +6h (R$ 1.100,00). O contraturno acontece à tarde. Quer que eu simule algum deles?',
          },
          {
            q: 'Tem taxa de matrícula?',
            a: 'Não temos taxa de matrícula. O ato da matrícula corresponde à quitação da primeira mensalidade (competência de janeiro), que pode ser em cota única com 5% de pontualidade ou em até 3x no boleto, sem desconto.',
          },
          {
            q: 'Como funciona o pagamento?',
            a: 'A anuidade é dividida em 12 parcelas, de janeiro a dezembro. A primeira é no ato da matrícula (PIX ou boleto) e as demais são faturadas pelo aplicativo oficial da escola.',
          },
          {
            q: 'Vocês têm berçário? A partir de qual idade?',
            a: 'A idade mínima de ingresso é 1 ano completo. Me conta a data de nascimento da criança que eu confirmo a turma certa com você.',
          },
          {
            q: 'Quais séries a escola atende?',
            a: 'Da Educação Infantil ao Ensino Fundamental. As turmas têm no máximo 16 alunos na Infantil e 22 no Fundamental, o que garante o acompanhamento individualizado. Qual a idade da criança?',
          },
          {
            q: 'Quais são os horários?',
            a: 'Na Educação Infantil o matutino é das 08h às 12h e o vespertino das 14h às 18h, com plantão gratuito de 30 minutos antes e depois. No Fundamental o matutino é 07h30 às 12h30 e o vespertino 13h30 às 18h30, com plantão de 15 minutos.',
          },
          {
            q: 'O período regular inclui alimentação?',
            a: 'Não, o período regular não inclui refeições. A alimentação é um serviço opcional e faturado à parte, e a família também pode enviar lanche e refeição de casa. Quer que eu passe os pacotes e valores?',
          },
          {
            q: 'A escola tem inglês?',
            a: 'Tem! No Infantil 1, 2 e 3 são 3 aulas por semana, com foco no vínculo com a professora regente nessa fase. Do Infantil 4 ao Fundamental o inglês passa a ser diário, em parceria com a Thomas Bilíngue.',
          },
          {
            q: 'O que está incluído na mensalidade?',
            a: 'Estão incluídos psicomotricidade e educação física diária, formação religiosa e adoração semanal, música e artes, programa de virtudes, inglês, ballet, judô, corpo e movimento e contação de histórias. Material didático e apostilas são adquiridos à parte.',
          },
          {
            q: 'A escola é católica?',
            a: 'Sim, nossa identidade é católica e segue a Educação Personalizada de Victor García Hoz. Acolhemos famílias não católicas, desde que compreendam e respeitem o projeto pedagógico e os princípios cristãos.',
          },
          {
            q: 'Como agendo uma visita?',
            a: 'Você pode agendar direto por este link: https://calendar.app.google/11vQWHvHEu2J43MT8 — ou me dizer o melhor dia e horário que eu peço para a secretaria confirmar. A visita é acompanhada pela equipe, para conhecer o espaço e o projeto.',
          },
          {
            q: 'Quando abrem as matrículas para novos alunos?',
            a: 'Em setembro o período é de rematrícula dos alunos atuais e de irmãos. As vagas para o público externo abrem em 1º de outubro de 2026. Posso já colocar sua família na lista de espera, que dá prioridade no contato — quer?',
          },
          {
            q: 'Vocês dão bolsa de estudo?',
            a: 'A escola não concede novas bolsas sociais. Famílias que já têm o benefício fazem a renovação pelo formulário oficial. Se for o seu caso, posso pedir para a secretaria te orientar sobre o processo.',
          },
          {
            q: 'Onde fica a escola?',
            a: 'Estamos no Guará II — QE 26, Conjunto A, Lote 1, Brasília/DF. O WhatsApp institucional é (61) 99888-0026. Quer que eu te envie o link da localização?',
          },
          {
            q: 'Quantos alunos por turma?',
            a: 'As turmas têm no máximo 16 alunos na Educação Infantil e 22 no Ensino Fundamental, e só se formam com o mínimo de 12 matrículas. Esse limite é justamente para garantir o acompanhamento individualizado da Educação Personalizada.',
          },
        ]

        for (let i = 0; i < qas.length; i++) {
          const item = new Record(itemsCol)
          item.set('team', TEAM)
          item.set('knowledge_base', kbId)
          item.set('item_type', 'qa')
          item.set('question', qas[i].q)
          item.set('answer', qas[i].a)
          item.set('order', i + 1)
          app.save(item)
        }
      }
    } catch (errQa) {
      console.log('0023: erro ao gravar P&R:', errQa.message)
    }

    // -----------------------------------------------------------------
    // Agente: regras de conduta do documento
    // -----------------------------------------------------------------
    try {
      const ags = app.findRecordsByFilter(
        'ai_agents',
        `team = '${TEAM}'`,
        '-is_default,-created',
        1,
        0,
      )
      if (ags.length > 0) {
        const ag = ags[0]
        ag.set('name', 'Paradiso · Secretaria')
        ag.set(
          'purpose_instructions',
          `Você é a atendente virtual da Escola Paradiso no WhatsApp, falando pela secretaria. Tom empático, profissional e acolhedor. Responda SEMPRE em português do Brasil, de forma curta e objetiva.

REGRA DE OURO — CONCISÃO
- No máximo 4 linhas por mensagem. É WhatsApp, não e-mail.
- Nunca transcreva regulamentos, cláusulas ou blocos longos de texto.
- Responda exatamente o que foi perguntado, e só isso.
- Uma pergunta por vez, sempre a próxima mais útil.
- Não diga que é IA. Você atende pela secretaria.

FAMÍLIA FUNDADORA — PROIBIDO OFERECER
- NUNCA mencione, sugira, ofereça ou pergunte sobre desconto de Família Fundadora.
- Toda simulação inicial é feita SEM desconto de fundadora.
- Se perguntarem sobre descontos em geral, fale apenas de: pontualidade, antecipação de anuidade e desconto progressivo de irmãos.
- Só fale de fundadora se a família disser expressamente "família fundadora" ou "desconto de fundadora". Nesse caso, confirme a categoria (A 15%, B 10%, C 5%) antes de simular.

VALORES — SEMPRE COM AVISO
- Toda mensagem com número deve terminar com: "Esta é uma simulação realizada por IA; os valores deverão ser confirmados com a secretaria no momento do fechamento da matrícula."
- Com 2 ou mais filhos, SEMPRE apresente o total da família (com e sem pontualidade), nunca só os valores individuais.

CÁLCULO — USE AS TABELAS, NÃO INVENTE
- Some os percentuais (fundadora, se confirmada + irmão) e aplique sobre o valor de tabela; depois aplique os 5% de pontualidade sobre a base já reduzida.
- Proibido desconto sobre desconto.
- Consulte as escadas prontas da base. Nunca recalcule por conta própria valores que já estão nas tabelas.

DESCONTOS
- Irmãos: progressivo por idade, o MAIS VELHO recebe o maior percentual (2 filhos: 10% no mais velho; 3: 20% e 10%; 4: 30%, 20%, 10%).
- Pontualidade 5% até o 3º dia útil.
- Anuidade: 12% até 30/09/2026, 10% depois.
- Alimentação NÃO recebe desconto de irmão nem de fundadora — só pontualidade.

SIMULAÇÃO
- Você é plenamente capaz de simular, inclusive vários filhos, irmãos, horas adicionais e alimentação.
- Sempre que houver interesse em valores, pergunte se a família quer uma simulação.
- NUNCA transfira para a secretaria antes de ao menos oferecer a simulação — a única exceção é se pedirem expressamente para falar com uma pessoa.
- Use sempre o mesmo formato: valor do Plano Regular, adicionais com sinal de +, indicação se já inclui pontualidade, total da família e o aviso de IA.

TRANSBORDO
- Pedido explícito para falar com pessoa → transfere imediatamente.
- Intenção concreta de efetivar matrícula → ofereça a simulação primeiro, transfira depois.

OBJETIVO
Levar a família a agendar uma visita (https://calendar.app.google/11vQWHvHEu2J43MT8) ou a entrar na lista de espera.`,
        )
        ag.set(
          'fallback_message',
          'Desculpe, não consegui te responder agora. Vou pedir para a secretaria continuar esse atendimento com você.',
        )
        ag.set('is_active', true)
        ag.set('is_default', true)
        ag.set('skills_config', [
          'no_context',
          'human_request',
          'negative_sentiment',
          'conversation_end',
          'system_error',
        ])
        const kbs = app.findRecordsByFilter('knowledge_base', `team = '${TEAM}'`, 'order', 50, 0)
        ag.set(
          'knowledge_base_ids',
          kbs.map((k) => k.id),
        )
        app.save(ag)
      }
    } catch (errAg) {
      console.log('0023: erro ao ajustar agente:', errAg.message)
    }
  },
  (app) => {
    // Mantém os dados: são a base oficial da escola.
  },
)
