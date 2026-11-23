// TEMPORÁRIO — disparo da carga /backend/v1/recarga-matriculas (superusuário) e diagnóstico.
// GET /backend/v1/public/recarga-exec-q9k4                → chama o endpoint real (simulação, sem aplicar) + estado antes.
// GET /backend/v1/public/recarga-exec-q9k4?aplicar=1      → chama o endpoint real com aplicar=1 + estado depois.
// GET /backend/v1/public/recarga-exec-q9k4?so_estado=1    → só estado atual (contagens + Agatha).
// Nenhum dado da planilha vive aqui: o endpoint lê a planilha viva via conector.

routerAdd(
  'GET',
  '/backend/v1/public/recarga-exec-q9k4',
  (e) => {
    const TEAM = '3oa9s5vp8qv4wsu'
    const AGATHA_ID = 'r04u5emw8w0xomr'

    const estado = () => {
      const alunos = $app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, { t: TEAM })
      let comAno = 0
      let semAno = 0
      for (const a of alunos) {
        if (a.getInt('enrollment_year') > 0) comAno++
        else semAno++
      }
      const nomesSemAno = alunos
        .filter((a) => a.getInt('enrollment_year') === 0)
        .map((a) => a.getString('full_name'))
      let agatha = null
      try {
        const g = $app.findRecordById('students', AGATHA_ID)
        agatha = {
          id: g.id,
          full_name: g.getString('full_name'),
          enrollment_year: g.getInt('enrollment_year'),
          grade: g.getString('grade'),
          class: g.getString('class'),
          shift: g.getString('shift'),
          tags: g.getStringSlice('tags'),
        }
      } catch (err) {
        agatha = { erro: String(err) }
      }
      return {
        total: alunos.length,
        com_ano: comAno,
        sem_ano: semAno,
        nomes_sem_ano: nomesSemAno,
        agatha: agatha,
      }
    }

    const aplicar = e.request.url.query().get('aplicar') === '1'
    if (e.request.url.query().get('so_estado') === '1')
      return e.json(200, { etapa: 'estado', estado: estado() })

    const diag = e.request.url.query().get('diag')
    const base = $os.getenv('PB_INSTANCE_URL')
    const token = $os.getenv('PB_SUPERUSER_TOKEN')
    if (!base || !token)
      return e.json(200, { etapa: 'sem_credenciais', base_ok: !!base, token_ok: !!token })

    const qs = (diag ? '&diag=' + diag : '') + (aplicar ? '&aplicar=1' : '')
    const resp = $http.send({
      url: base + '/backend/v1/recarga-matriculas?diag=x' + qs,
      method: 'GET',
      headers: { Authorization: token },
      timeout: 120,
    })
    let relatorio = null
    try {
      relatorio = JSON.parse(resp.body)
    } catch (err) {
      relatorio = { erro_parse: String(resp.body).slice(0, 800) }
    }
    return e.json(200, {
      etapa: diag ? 'diagnostico' : aplicar ? 'aplicado' : 'simulado',
      http_status: resp.statusCode,
      relatorio: relatorio,
      estado: estado(),
    })
  },
  $apis.skipSuccessActivityLog(),
)
