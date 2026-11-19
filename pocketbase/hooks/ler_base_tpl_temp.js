// LEITURA — temporário, será neutralizado.
//
// Preciso dos textos COMPLETOS dos 4 templates aprovados (para manter o tom e
// o padrão de variáveis) e dos dados reais da escola (nome, endereço,
// telefone) que aparecem nas mensagens. Nada é alterado aqui.

routerAdd('POST', '/backend/v1/public/ler-base-tpl-b7f1', (e) => {
  const out = { templates: [], dados_escola: {}, categorias: [] }

  // 1) textos completos dos templates do time
  try {
    const lista = $app.findRecordsByFilter(
      'message_templates',
      'team = "3oa9s5vp8qv4wsu"',
      '-created',
      50,
      0,
    )
    for (let i = 0; i < lista.length; i++) {
      const t = lista[i]
      let vars = null
      try {
        vars = t.get('variables')
      } catch (_) {}
      out.templates.push({
        id: t.id,
        name: t.getString('name'),
        status: t.getString('status'),
        meta_category: t.getString('meta_category'),
        language: t.getString('language'),
        header_type: t.getString('header_type'),
        header_text: t.getString('header_text'),
        body: t.getString('body'),
        footer: t.getString('footer'),
        variables: vars,
      })
    }
  } catch (err) {
    out.erro_tpl = err.message
  }

  // 2) dados da escola como estão gravados
  try {
    const t = $app.findRecordById('teams', '3oa9s5vp8qv4wsu')
    out.dados_escola = {
      name: t.getString('name'),
      familia_secretaria_whatsapp: t.getString('familia_secretaria_whatsapp'),
      familia_bot_enabled: t.getBool('familia_bot_enabled'),
    }
    // campos que existirem, sem quebrar se o nome variar
    const campos = ['address', 'phone', 'email', 'site', 'city', 'whatsapp']
    for (let i = 0; i < campos.length; i++) {
      try {
        const v = t.getString(campos[i])
        if (v) out.dados_escola[campos[i]] = v
      } catch (_) {}
    }
  } catch (err2) {
    out.erro_escola = err2.message
  }

  // 3) trechos da base de conhecimento com endereço/contato
  try {
    const kb = $app.findRecordsByFilter('knowledge_base', '', '', 200, 0)
    const achados = []
    for (let i = 0; i < kb.length; i++) {
      const txt = (kb[i].getString('content') || '') + ' ' + (kb[i].getString('title') || '')
      if (/QE\s*26|Guar[áa]|endere[çc]o|3199|9888|telefone/i.test(txt)) {
        achados.push({
          title: kb[i].getString('title'),
          trecho: txt.replace(/\s+/g, ' ').slice(0, 300),
        })
      }
      if (achados.length >= 5) break
    }
    out.base_conhecimento = achados
  } catch (_) {}

  return e.json(200, out)
})
