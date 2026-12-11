// R42 — hook TEMPORÁRIO de diagnóstico de caminho (removido após o teste).
// Somente leitura: readDir/stat em candidatos de raiz; nada é escrito.
routerAdd('GET', '/backend/v1/backup/teste-r42-caminho', (e) => {
  const raizes = [
    'pb_data',
    __hooks + '/../pb_data',
    $os.getwd() + '/pb_data',
    '/data/crm-de-vendas-comercial-5ac50/pb_data',
    __hooks,
    $os.getwd(),
    '/data',
    '/data/crm-de-vendas-comercial-5ac50',
  ]
  const res = []
  for (let i = 0; i < raizes.length; i++) {
    const r = raizes[i]
    let out = { raiz: r }
    try {
      const entradas = $os.readDir(r)
      const nomes = []
      for (let j = 0; j < entradas.length && j < 15; j++) {
        nomes.push(String(entradas[j].name || '') + (entradas[j].isDir ? '/' : ''))
      }
      out.ok = true
      out.total = entradas.length
      out.amostra = nomes
    } catch (errR) {
      out.ok = false
      out.erro = String(errR.message || errR)
    }
    try {
      const st = $os.stat(r)
      out.stat = { isDir: !!st.isDir, size: Number(st.size || 0) }
    } catch (errS) {
      out.statErro = String(errS.message || errS)
    }
    res.push(out)
  }
  return e.json(200, { getwd: $os.getwd(), hooks: String(__hooks), raizes: res })
})
