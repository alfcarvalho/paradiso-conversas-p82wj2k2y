// ============================================================================
// R20 · D16 — PROTEGE O CAMPO file DE whatsapp_media_files (tarefa única).
// ============================================================================
// O teste do usuário provou que, mesmo com listRule e viewRule fechadas
// (migration 0163) e createRule/updateRule/deleteRule nulas (migration 0164),
// o BINÁRIO continuava acessível sem login pela URL direta /api/files/.
// Causa: em PocketBase, as regras da coleção protegem o REGISTRO; o campo de
// arquivo só fica protegido quando o próprio campo é marcado como protected,
// o que exige token de arquivo (pb.files.getToken()) na URL.
//
// Esta migration marca APENAS a opção protected: true no campo file,
// mantendo os demais atributos intactos (maxSelect 1, maxSize 20 MB, como a
// migration 0065 o criou). Nenhuma regra de acesso é alterada.
//
// O frontend já consome a URL sempre pelo serviço tokenArquivo.ts
// (BolhaMidia.tsx chama urlComTokenArquivo para imagem, áudio e documento),
// então a tela de conversas continua funcionando: logado, o token acompanha a
// URL; sem sessão, o PocketBase nega o acesso.
// ============================================================================
migrate(
  (app) => {
    let midia = null
    try {
      midia = app.findCollectionByNameOrId('whatsapp_media_files')
    } catch (err) {
      console.log('[0165] coleção whatsapp_media_files não encontrada — nada a fazer')
      return
    }
    const campo = midia.fields.getByName('file')
    if (!campo) {
      console.log('[0165] campo file não encontrado na coleção — nada a fazer')
      return
    }
    if (campo.type !== 'file') {
      console.log('[0165] campo file não é do tipo file (tipo: ' + campo.type + ') — parando')
      return
    }
    // Idempotência: se já está protegido, não reescreve.
    if (campo.protected === true) {
      console.log('[0165] campo file já está protected — não reescrito')
      return
    }
    console.log('[0165] campo file antes: protected=' + campo.protected)
    campo.protected = true
    app.save(midia)
    console.log('[0165] whatsapp_media_files.file: protected=true (maxSelect/maxSize intactos)')
  },
  (app) => {
    // Down: devolve o campo ao estado anterior (protected=false).
    try {
      const midia = app.findCollectionByNameOrId('whatsapp_media_files')
      const campo = midia.fields.getByName('file')
      if (campo && campo.type === 'file' && campo.protected === true) {
        campo.protected = false
        app.save(midia)
      }
    } catch (_) {}
  },
)
