// ============================================================================
// ROTAS TEMPORÁRIAS DE TEMPLATE — NEUTRALIZADAS EM 25/11/2026
//
// Aqui viveram duas rotas públicas de uso único, criadas para o trabalho do
// dia 25/11 e já cumpridas:
//
//   POST /backend/v1/public/submeter-retomada-k7f2q9
//        Submeteu o template `retomada_contato_familia` à Meta.
//        Resultado: aceito, meta_template_id 1512131994128305, PENDING.
//
//   GET  /backend/v1/public/conferir-retomada-k7f2q9?ler_meta=1
//        Leu o status real na Meta e sincronizou o registro do CRM.
//        Resultado: 12 templates na conta, 11 APPROVED.
//
// POR QUE O ARQUIVO FICA, E NÃO É APAGADO
//   Apagar o arquivo NÃO remove a rota já publicada — ela continua
//   respondendo em produção (docs/REGRAS.md). O único jeito confiável de
//   matar uma rota é deixar o arquivo SEM nenhum routerAdd, e publicar.
//
// SUBSTITUTO DEFINITIVO (com autorização, não pública):
//   GET  /backend/v1/templates/meta/listar
//   POST /backend/v1/templates/meta/sincronizar   { team_id }
//   POST /backend/v1/templates/meta/submeter      { template_id | meta_template_name }
//   Todas em pocketbase/hooks/templates_meta.js, exigindo sessão de usuário
//   ou a chave interna do servidor (x-internal-key).
//
// Depois desta publicação, as duas rotas públicas acima respondem 404.
// ============================================================================
