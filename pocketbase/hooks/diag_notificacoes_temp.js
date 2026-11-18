// DIAGNÓSTICO — temporário, será neutralizado.
//
// 20 mil notificações, todas não lidas, distribuídas em 4 usuários. Antes de
// apagar qualquer coisa, preciso saber O QUE são: se forem avisos de sistema
// repetidos, vão embora sem dor; se forem avisos de família esperando, não
// podem ser descartados sem o Alfredo saber.

routerAdd('POST', '/backend/v1/public/diag-notificacoes-k7v2', (e) => {
  const out = { por_titulo: {}, por_dia: {}, mais_antiga: '', mais_nova: '', exemplos: [] }

  try {
    const todas = $app.findRecordsByFilter('notifications', '', '-created', 20000, 0)
    out.total = todas.length

    const titulos = {}
    const dias = {}
    for (let i = 0; i < todas.length; i++) {
      const t = (todas[i].getString('title') || '(sem título)').slice(0, 60)
      titulos[t] = (titulos[t] || 0) + 1
      const d = (todas[i].getString('created') || '').slice(0, 10)
      dias[d] = (dias[d] || 0) + 1
    }
    // top títulos
    const arr = []
    for (const k in titulos) arr.push([k, titulos[k]])
    arr.sort((a, b) => b[1] - a[1])
    out.por_titulo = arr.slice(0, 12)
    out.titulos_distintos = arr.length

    const arrD = []
    for (const k in dias) arrD.push([k, dias[k]])
    arrD.sort((a, b) => (a[0] < b[0] ? 1 : -1))
    out.por_dia = arrD.slice(0, 12)

    out.mais_antiga = todas.length ? todas[todas.length - 1].getString('created') : ''
    out.mais_nova = todas.length ? todas[0].getString('created') : ''

    for (let i = 0; i < Math.min(5, todas.length); i++) {
      out.exemplos.push({
        title: todas[i].getString('title'),
        message: (todas[i].getString('message') || '').slice(0, 120),
        link: todas[i].getString('link'),
        read: todas[i].getBool('read'),
        created: todas[i].getString('created'),
      })
    }
  } catch (err) {
    out.falhou = err.message
  }

  return e.json(200, out)
})
