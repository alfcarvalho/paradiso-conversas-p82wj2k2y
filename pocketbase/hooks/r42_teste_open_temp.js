// R42 — hook TEMPORÁRIO: descobrir a API de abertura de arquivo no JSVM.
// Somente leitura; nada é escrito. Removido após o teste.
routerAdd('GET', '/backend/v1/backup/teste-r42-open', (e) => {
  const raiz = $os.getwd() + '/pb_data'
  const res = { raiz: raiz }

  // 1) o que existe no objeto devolvido por $os.openInRoot?
  try {
    const f = $os.openInRoot(raiz, 'auxiliary.db')
    const metodos = []
    for (const k in f) metodos.push(k + (typeof f[k] === 'function' ? '()' : ''))
    res.openInRootKeys = metodos
  } catch (errO) {
    res.openInRootErro = String(errO.message || errO)
  }

  // 2) $os.readFile direto num arquivo pequeno — abre e lê sem erro?
  try {
    const b = $os.readFile(raiz + '/auxiliary.db')
    res.readFileOk = true
    res.readFileTipo = typeof b
    res.readFileLen = b && b.length !== undefined ? String(b.length) : 'sem-length'
  } catch (errF) {
    res.readFileErro = String(errF.message || errF)
  }

  // 3) $os.stat como teste de acesso (menos forte que leitura, mas barato)
  try {
    const st = $os.stat(raiz + '/auxiliary.db')
    res.statOk = true
    res.statSize = Number(st.size || 0)
  } catch (errS) {
    res.statErro = String(errS.message || errS)
  }

  return e.json(200, res)
})
