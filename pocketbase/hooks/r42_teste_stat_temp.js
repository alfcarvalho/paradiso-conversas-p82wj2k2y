// R42 — hook TEMPORÁRIO: testar $os.stat e tamanho de readFile (removido após).
routerAdd('GET', '/backend/v1/backup/teste-r42-stat', (e) => {
  const raiz = $os.getwd() + '/pb_data'
  const res = {}
  try {
    const st = $os.stat(raiz)
    res.statRaizOk = true
    res.statRaizKeys = []
    for (const k in st) res.statRaizKeys.push(k + (typeof st[k] === 'function' ? '()' : ''))
    try {
      res.statRaizSize = typeof st.size === 'function' ? String(st.size()) : String(st.size)
    } catch (_) {}
  } catch (errS) {
    res.statRaizErro = String(errS.message || errS)
  }
  // readFile de um json pequeno de verdade (sem ser db) para provar leitura
  try {
    const entradas = $os.readDir(raiz + '/backups')
    const nomes = []
    for (let j = 0; j < entradas.length && j < 5; j++) {
      nomes.push(typeof entradas[j].name === 'function' ? String(entradas[j].name()) : '')
    }
    res.backups = { total: entradas.length, amostra: nomes }
  } catch (errB) {
    res.backupsErro = String(errB.message || errB)
  }
  return e.json(200, res)
})
