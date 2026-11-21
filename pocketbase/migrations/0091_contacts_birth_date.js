///
/// 0091 — Carga 2026: campo opcional `birth_date` (date) em contacts.
///
/// Única mudança de schema da carga da planilha de matrículas 2026.
/// Nenhum dado da planilha vive aqui — os registros entram via
/// POST /backend/v1/matriculas/import-2026 (pocketbase/hooks/matriculas_2026.js).
///
/// MEMÓRIA DE ESTA JSVM (padrão das migrations 0082/0086/0088/0090):
/// - campo json chega como array de NÚMEROS (bytes UTF-8) → decodificar;
/// - NÃO existe app.count — contagem é findRecordsByFilter(...).length;
/// - findFirstRecordByData não-confiável — sempre findRecordsByFilter.
///
migrate(
  (app) => {
    const colecao = app.findCollectionByNameOrId('contacts')

    let temCampo = false
    try {
      colecao.fields.getByName('birth_date')
      temCampo = true
    } catch (_) {
      temCampo = false
    }
    if (!temCampo) {
      const campo = new Field({ type: 'date', name: 'birth_date', required: false })
      colecao.fields.add(campo)
      app.save(colecao)
      console.log('0091: campo contacts.birth_date criado.')
    } else {
      console.log('0091: campo contacts.birth_date já existia — nada a fazer.')
    }
  },
  (app) => {
    // Reversão: remove o campo (idempotente se já removido).
    try {
      const colecao = app.findCollectionByNameOrId('contacts')
      colecao.fields.getByName('birth_date')
      colecao.fields.removeByName('birth_date')
      app.save(colecao)
    } catch (_) {
      // campo não existe — nada a fazer
    }
  },
)
