// ============================================================================
// ROTAS TEMPORÁRIAS DE TEMPLATE — NEUTRALIZADAS EM 25/11/2026
//
// Aqui viveu a rota pública de conferência de uso único:
//
//   GET /backend/v1/public/conferir-retomada-k7f2q9?ler_meta=1
//        Leu o status real na Meta (GET /{WABA}/message_templates) e
//        sincronizou o registro do CRM. Cumpriu o que precisava no dia.
//
// POR QUE O ARQUIVO FICA, E NÃO É APAGADO
//   Apagar o arquivo NÃO remove a rota já publicada — ela continua
//   respondendo em produção (docs/REGRAS.md). O único jeito confiável de
//   matar uma rota é deixar o arquivo SEM nenhum routerAdd, e publicar.
//
// SUBSTITUTO DEFINITIVO (com autorização, não pública):
//   GET  /backend/v1/templates/meta/listar
//   POST /backend/v1/templates/meta/sincronizar   { team_id }
//   Todas em pocketbase/hooks/templates_meta.js, exigindo sessão de usuário
//   ou a chave interna do servidor (x-internal-key).
//
// Depois desta publicação, a rota pública acima responde 404.
// ============================================================================
