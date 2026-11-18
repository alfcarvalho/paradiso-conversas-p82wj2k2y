// LISTA DE CÓDIGOS DE ANÚNCIO — leitura apenas. NEUTRALIZAR depois.
//
// Devolve as peças de anúncio cadastradas no Marketing (`marketing_items` com
// tipo 'anuncio') e, para cada uma, o código sugerido e o link wa.me pronto
// para colar no destino do anúncio.
//
// Não grava nada. Telefone do número de família vem do segredo do servidor.

routerAdd('POST', '/backend/v1/whatsapp/lista-codigos-anuncio-m9v4', (e) => {
  try {
    const teamId = '3oa9s5vp8qv4wsu'

    // Número que a família vê (celular). É para ele que o anúncio aponta.
    let numero = ''
    try {
      numero = ($secrets.get('WHATSAPP_NUMERO_FAMILIA') || '').trim()
    } catch (_) {}
    if (!numero) {
      try {
        numero = ($os.getenv('WHATSAPP_NUMERO_FAMILIA') || '').trim()
      } catch (_) {}
    }
    // Sem segredo próprio, o número da escola é público e conhecido.
    if (!numero) numero = '556198880026'
    const numDigitos = numero.replace(/\D/g, '')

    // Gera código curto e estável a partir do título da peça.
    //
    // O código vai no texto pré-preenchido do link, então precisa ser curto,
    // sem acento e sem espaço. "Anúncio Verão 2027 — Infantil" → VERAO2027INF
    const semAcento = (t) =>
      ('' + t)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
    // `.normalize` pode não existir no runtime do PocketBase; fallback manual.
    const semAcentoSimples = (t) => {
      const mapa = {
        Á: 'A',
        À: 'A',
        Ã: 'A',
        Â: 'A',
        Ä: 'A',
        É: 'E',
        È: 'E',
        Ê: 'E',
        Ë: 'E',
        Í: 'I',
        Ì: 'I',
        Î: 'I',
        Ï: 'I',
        Ó: 'O',
        Ò: 'O',
        Õ: 'O',
        Ô: 'O',
        Ö: 'O',
        Ú: 'U',
        Ù: 'U',
        Û: 'U',
        Ü: 'U',
        Ç: 'C',
        Ñ: 'N',
      }
      let saida = ''
      const up = ('' + t).toUpperCase()
      for (let i = 0; i < up.length; i++) {
        const c = up[i]
        saida += mapa[c] !== undefined ? mapa[c] : c
      }
      return saida
    }

    const gerarCodigo = (titulo, id) => {
      let t = semAcentoSimples(titulo)
      t = t
        .replace(/[^A-Z0-9 ]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      const palavras = t.split(' ')
      let base = ''
      for (let i = 0; i < palavras.length && base.length < 14; i++) {
        const p = palavras[i]
        if (!p) continue
        // Descarta palavras genéricas que não identificam a peça.
        if (
          p === 'DE' ||
          p === 'DA' ||
          p === 'DO' ||
          p === 'PARA' ||
          p === 'COM' ||
          p === 'ANUNCIO' ||
          p === 'AD'
        )
          continue
        base += p.length > 8 ? p.substring(0, 8) : p
      }
      if (!base) base = 'PECA' + ('' + id).slice(-3).toUpperCase()
      if (base.length > 16) base = base.substring(0, 16)
      return base
    }

    const pecas = []
    try {
      const itens = $app.findRecordsByFilter('marketing_items', 'team = {:t}', '-created', 300, 0, {
        t: teamId,
      })
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i]
        const tipo = it.getString('tipo')
        if (tipo !== 'anuncio') continue
        const titulo = it.getString('titulo') || ''
        const codigo = gerarCodigo(titulo, it.id)
        pecas.push({
          id: it.id,
          titulo: titulo,
          tipo: tipo,
          status: it.getString('status') || '',
          canal: it.getString('canal') || '',
          inicio: (it.getString('inicio') || '').substring(0, 10),
          codigo: codigo,
          texto_do_link: 'AD-' + codigo,
          link_wa_me:
            'https://wa.me/' +
            numDigitos +
            '?text=' +
            encodeURIComponent('AD-' + codigo + ' oi! vi o anúncio e quero saber mais'),
          url_atual: it.getString('url') || '',
        })
      }
    } catch (errM) {
      return e.json(200, { ok: false, erro: 'marketing_items: ' + errM.message })
    }

    // Peças que já trouxeram lead por código (para conferir depois).
    let comCodigo = 0
    try {
      const ds = $app.findRecordsByFilter('deals', 'team = {:t} && ad_ref != ""', '', 50, 0, {
        t: teamId,
      })
      comCodigo = ds.length
    } catch (_) {}

    return e.json(200, {
      ok: true,
      numero_da_familia: '+' + numDigitos,
      pecas_de_anuncio: pecas.length,
      leads_com_codigo_registrado: comCodigo,
      lista: pecas,
    })
  } catch (err) {
    return e.json(200, { ok: false, erro: err.message })
  }
})
