/// <reference path="../pb_data/types.d.ts" />

// 0024 — Pedagogia: Educação Personalizada (documento de 21/08/2026)
//
// Incorpora à base o conteúdo pedagógico institucional, que até aqui só existia
// de forma resumida. Não altera nada de valores, descontos ou regras de
// atendimento — essas continuam sob a 0023 (manual consolidado, fonte mandatória).
//
// Observação: o documento "Base de conhecimento consolidada" enviado junto é
// idêntico ao da migration 0023 (mesmo arquivo, mesmo tamanho) e foi ignorado.

migrate(
  (app) => {
    const TEAM = '3oa9s5vp8qv4wsu'
    const kbCol = app.findCollectionByNameOrId('knowledge_base')

    // -----------------------------------------------------------------
    // 1. Enriquecer a seção institucional com a pedagogia
    // -----------------------------------------------------------------
    const pedagogia = `
### Educação Personalizada — o que é
Proposta pedagógica que enxerga cada criança como **pessoa única e irrepetível**, com um caminho próprio de crescimento. Não é "ensino individualizado" (que só ajusta o ritmo do conteúdo): a personalização busca desenvolver a **singularidade** em todas as dimensões.

O objetivo é formar a pessoa inteira — iniciativa, capacidade de fazer escolhas conscientes e convivência generosa com o próximo e com Deus.

### Origem
Sistematizada por **Víctor García Hoz** (1911–1998), pedagogo espanhol e primeiro doutor em Educação da Espanha. A obra fundamental é *Educação Personalizada* (1970): a educação só se completa quando ajuda a pessoa a tornar-se **senhor de si mesma**, capaz de governar a própria vida e de se abrir ao serviço e ao diálogo com os demais.

### Três princípios
- **Singularidade** — cada criança tem talentos, ritmos e necessidades próprios. A escola descobre e valoriza as potencialidades, respeitando os limites de cada um.
- **Autonomia** — educar para agir por convicção interna, não por coação. Liberdade responsável, autogoverno e proatividade.
- **Abertura** — a pessoa se realiza na relação com o outro: convivência, solidariedade e transcendência (abertura ao Criador).

### Cinco dimensões do desenvolvimento
1. **Física** — sensorial, motor e neuromotor. Estímulos físicos adequados potencializam o desenvolvimento intelectual e a organização neurológica.
2. **Intelectual** — curiosidade natural e desejo de explorar, em ambiente rico em provocações cognitivas.
3. **Volitiva** — formação da vontade pela repetição de pequenos atos que se tornam virtudes.
4. **Afetiva e Social** — autoestima e relacionamento saudável com pares e adultos.
5. **Espiritual** — relação com Deus, busca da verdade e sentido de transcendência.

### Na primeira infância
- **Educação do coração:** aquisição de hábitos e virtudes fundamentais — ordem, obediência e generosidade.
- **Metodologia lúdica:** o jogo como ferramenta indispensável para exploração sensorial, histórias e interação social.
- **Ambiente seguro:** a escola é estruturada como extensão do lar, para a criança se sentir segura para explorar e aprender.

### Professor e família
O **professor** atua como guia e observador atento, como um preceptor: adapta o planejamento às capacidades reais de cada aluno, observa marcos de desenvolvimento e registra o progresso individual para compartilhar com a família. Também é modelo de conduta.

A **família** é a primeira e principal educadora. A escola atua de forma subsidiária e colaborativa, oferecendo suporte técnico e espiritual, **sem substituir** a autoridade e a missão moral dos pais.

### Identidade
Instituição católica **fundada por famílias**, sob o patrocínio de **São Felipe Neri**. Filosofia baseada na antropologia agostiniana: o ser humano como corpo e alma, orientado à felicidade plena em Deus. A educação é entendida como *ex-ducere* — conduzir para fora, revelando as potências que já existem em cada criança.

### Três pressupostos pedagógicos
1. **Educação Personalizada** — desenvolvimento integral em todas as experiências escolares.
2. **Educação baseada em evidências** — métodos pautados em pesquisa científica e dados de sala de aula.
3. **Educação livre de pautas ideológicas** — foco na busca do Bem, do Belo e da Verdade, preservando a autonomia intelectual da criança.

### Currículo
- **Cognitiva:** literacia, numeracia, descoberta do ambiente, estética, música e inglês.
- **Volitiva/afetiva:** programa de virtudes e competências socioemocionais.
- **Transcendente:** ensino religioso e momentos de adoração.
- **Física:** psicomotricidade e atividade física diária.

**Frequência das aulas**
- **Inglês:** diário do Infantil 4 em diante; 3 vezes por semana para crianças de 1 a 3 anos.
- **Ensino religioso:** 1 vez por semana, estruturado, além da vivência espiritual diária.
- **Atividade física:** diária, alternando entre a professora regente e a especialista em psicomotricidade.
- **Música:** iniciação musical com repertório erudito, litúrgico e popular brasileiro.

### Diferencial
A harmonia entre excelência acadêmica e vida de fé. Por ser escola fundada por famílias, há proximidade real com a comunidade. O momento de **Adoração ao Santíssimo Sacramento** é semanal, com linguagem leve e adaptada à idade, cantos e orações simples.

### Formação
- **Famílias:** formação mensal sobre temas de criação dos filhos.
- **Professores:** formação contínua em antropologia, virtudes e técnicas pedagógicas, para manter a unidade de propósito.

### Avaliação
Contínua e **qualitativa**, baseada nos objetivos de aprendizagem do currículo e no desenvolvimento das virtudes. O currículo é flexível: há metas claras, mas a professora adapta o caminho conforme a turma e cada aluno.

### Preceptorias
Reuniões individuais entre professores e pais para tratar especificamente do desenvolvimento e das metas de cada criança.
`

    try {
      const sec = app.findRecordsByFilter(
        'knowledge_base',
        `team = '${TEAM}' && section = 'about_school'`,
        '-updated',
        1,
        0,
      )
      if (sec.length > 0) {
        const rec = sec[0]
        let atual = rec.getString('content') || ''
        // Remove o bloco anterior, se a migration rodar duas vezes
        const marcador = '### Educação Personalizada — o que é'
        const pos = atual.indexOf(marcador)
        if (pos !== -1) atual = atual.substring(0, pos).trim()
        rec.set('content', atual + '\n' + pedagogia)
        rec.set('title', 'Sobre a Escola, Pedagogia e Identidade')
        app.save(rec)
      }
    } catch (err) {
      console.log('0024: erro ao enriquecer about_school:', err.message)
    }

    // -----------------------------------------------------------------
    // 2. P&R pedagógicas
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

        const qas = [
          {
            q: 'O que é Educação Personalizada?',
            a: 'É um método que foca na singularidade de cada aluno, ajudando a desenvolver as capacidades próprias e a autonomia — trata a criança como pessoa, não como um número na turma. Na prática, a professora observa cada aluno e ajusta os desafios ao ritmo dele, com atenção à formação de hábitos e virtudes.',
          },
          {
            q: 'Quem criou essa metodologia?',
            a: 'O pedagogo espanhol Víctor García Hoz, na década de 1970. Ele foi o primeiro doutor em Educação da Espanha e escreveu a obra "Educação Personalizada" (1970).',
          },
          {
            q: 'Qual a diferença entre Educação Personalizada e ensino individualizado?',
            a: 'O ensino individualizado apenas ajusta a velocidade do conteúdo. A Educação Personalizada foca na formação integral da pessoa: vontade, afetos, inteligência e espírito.',
          },
          {
            q: 'Como a Educação Personalizada funciona na prática na educação infantil?',
            a: 'Pela observação constante do professor, que ajusta os desafios pedagógicos ao ritmo de cada criança, e pelo foco na formação de hábitos e virtudes. O jogo é usado como ferramenta essencial de exploração e convivência.',
          },
          {
            q: 'Qual o papel dos pais nessa metodologia?',
            a: 'Os pais são os protagonistas — são os primeiros e principais educadores. A escola atua como parceira, oferecendo suporte técnico e espiritual para que a educação iniciada no lar seja aprofundada.',
          },
          {
            q: 'Como o professor acompanha cada criança?',
            a: 'O professor atua como preceptor: observa os marcos de desenvolvimento, registra o progresso individual e compartilha com a família nas preceptorias.',
          },
          {
            q: 'O que são as preceptorias?',
            a: 'São reuniões individuais entre professores e pais para tratar especificamente do desenvolvimento e das metas de cada criança.',
          },
          {
            q: 'Que tipo de criança se beneficia dessa metodologia?',
            a: 'Todas as crianças — o método se adapta ao aluno, e não o contrário. A escola trabalha com flexibilidade curricular e atividades com diferentes níveis de profundidade dentro do mesmo tema.',
          },
          {
            q: 'A Educação Personalizada é compatível com a formação católica?',
            a: 'Sim, é plenamente compatível: reconhece a dignidade da pessoa humana como filho de Deus e busca a transcendência.',
          },
          {
            q: 'A escola é aberta para pessoas de outras religiões?',
            a: 'Sim, a escola é aberta a todos, desde que as famílias estejam de acordo e respeitem a proposta pedagógica e a identidade católica da instituição.',
          },
          {
            q: 'Quais são as disciplinas do currículo?',
            a: 'Literacia, numeracia, descoberta do ambiente, estética, música, inglês, ensino religioso, psicomotricidade e programa de virtudes. A atividade física é diária.',
          },
          {
            q: 'Como a escola avalia o desenvolvimento da criança?',
            a: 'A avaliação é contínua e qualitativa, baseada nos objetivos de aprendizagem do currículo e no desenvolvimento das virtudes — não em provas classificatórias.',
          },
          {
            q: 'O currículo é flexível?',
            a: 'Sim. Temos metas claras, mas a professora tem liberdade para adaptar o caminho conforme as necessidades da turma e de cada aluno.',
          },
          {
            q: 'Como é o ensino de música?',
            a: 'Trabalhamos iniciação musical com repertório de alta qualidade — erudito, litúrgico e popular brasileiro — visando o desenvolvimento cognitivo e estético.',
          },
          {
            q: 'Como a escola trabalha as habilidades socioemocionais?',
            a: 'De forma transversal em todas as atividades, com foco no reconhecimento das emoções, na autonomia e na convivência harmônica.',
          },
          {
            q: 'Como é a dimensão espiritual no dia a dia?',
            a: 'Pelo ensino religioso semanal, pela oração diária, pelas missas quinzenais e pelo momento semanal de Adoração ao Santíssimo — sempre com linguagem leve, cantos e orações simples, adaptados à idade.',
          },
          {
            q: 'A escola oferece formação para as famílias?',
            a: 'Sim, temos encontros de formação mensais com temas ligados à educação dos filhos, à espiritualidade cristã e ao desenvolvimento integral das crianças.',
          },
          {
            q: 'O que significa dizer que a escola é fundada por famílias?',
            a: 'A Escola Paradiso nasceu por iniciativa de famílias comprometidas com uma formação acadêmica e humana sólida, sob o patrocínio de São Felipe Neri. Isso é o que explica a proximidade real com a comunidade escolar.',
          },
        ]

        let maxOrder = 0
        try {
          const existentes = app.findRecordsByFilter(
            'knowledge_base_items',
            `team = '${TEAM}' && knowledge_base = '${kbId}'`,
            '-order',
            1,
            0,
          )
          if (existentes.length > 0) maxOrder = existentes[0].getInt('order')
        } catch (_) {}

        for (let i = 0; i < qas.length; i++) {
          const dup = app.findRecordsByFilter(
            'knowledge_base_items',
            `knowledge_base = '${kbId}' && question = '${qas[i].q.replace(/'/g, "\\'")}'`,
            '',
            1,
            0,
          )
          if (dup.length > 0) continue

          const item = new Record(itemsCol)
          item.set('team', TEAM)
          item.set('knowledge_base', kbId)
          item.set('item_type', 'qa')
          item.set('question', qas[i].q)
          item.set('answer', qas[i].a)
          item.set('order', maxOrder + i + 1)
          app.save(item)
        }
      }
    } catch (errQa) {
      console.log('0024: erro ao gravar P&R pedagógicas:', errQa.message)
    }

    // -----------------------------------------------------------------
    // 3. Ajuste do prompt: usar a pedagogia na apresentação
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
        let prompt = ag.getString('purpose_instructions') || ''

        if (prompt.indexOf('PEDAGOGIA') === -1) {
          prompt += `

APRESENTAR A ESCOLA (quando a família ainda não conhece)
- A escola é católica, fundada por famílias, no Guará II, e trabalha com a Educação Personalizada de Víctor García Hoz.
- Explique em uma frase: cada criança é única e a escola acompanha o ritmo dela, formando hábitos e virtudes, não só conteúdo.
- Se perguntarem "o que é Educação Personalizada", responda em até 3 linhas: foco na singularidade da criança, na autonomia e na formação integral (física, intelectual, vontade, afetiva/social e espiritual). Não é apenas ensino individualizado.
- Diferenciais que valem citar: inglês (3x/semana dos 1 aos 3 anos, diário do Infantil 4 em diante), psicomotricidade e atividade física diária, música, programa de virtudes, adoração semanal.
- A família é a primeira educadora; a escola atua como parceira, sem substituir os pais.
- Turmas pequenas: até 16 na Educação Infantil e 22 no Fundamental.`
          ag.set('purpose_instructions', prompt)
          app.save(ag)
        }
      }
    } catch (errAg) {
      console.log('0024: erro ao ajustar prompt:', errAg.message)
    }
  },
  (app) => {
    // Conteúdo pedagógico: mantém.
  },
)
