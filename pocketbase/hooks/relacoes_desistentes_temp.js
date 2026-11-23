// TEMPORÁRIO — execução da migration 0118 (relações familiares dos desistentes).
// A migration é NO-OP (o backfill de dados reais não pode repetir a cada apply);
// a MESMA função de backfill vive em pocketbase/hooks/relacoes_desistentes_fn.js e é
// disparada por esta rota pública (padrão *_temp.js do projeto):
//
//   GET /backend/v1/public/relacoes-desistentes-q7x3            → simulação (sem gravar)
//   GET /backend/v1/public/relacoes-desistentes-q7x3?aplicar=1  → aplica + grava relatório
//                                                                   em diag_carga_tmp (fase 'relacoes_desistentes')
//   GET /backend/v1/public/relacoes-desistentes-q7x3?so_estado=1→ só contagens atuais
//
// Neutralizar (apagar os 2 arquivos + deploy) depois da validação.

routerAdd(
  'GET',
  '/backend/v1/public/relacoes-desistentes-q7x3',
  (e) => {
    const TEAM = '3oa9s5vp8qv4wsu'

    const estado = () => {
      const alunos = $app.findRecordsByFilter('students', 'team = {:t}', '', 0, 0, { t: TEAM })
      let desistentes = 0
      let vazio = 0
      for (const a of alunos) {
        if (a.getString('status') !== 'desistente') continue
        desistentes++
        if ((a.getStringSlice('parents') || []).length === 0) vazio++
      }
      return { desistentes: desistentes, parents_vazio: vazio }
    }

    if (e.request.url.query().get('so_estado') === '1')
      return e.json(200, { etapa: 'estado', estado: estado() })

    const aplicar = e.request.url.query().get('aplicar') === '1'
    try {
      const relatorio = relacoesDesistentesExec($app, aplicar)
      return e.json(200, {
        etapa: aplicar ? 'aplicado' : 'simulado',
        estado: estado(),
        relatorio: relatorio,
      })
    } catch (err) {
      return e.json(500, { etapa: 'erro', mensagem: String(err) })
    }
  },
  $apis.skipSuccessActivityLog(),
)
