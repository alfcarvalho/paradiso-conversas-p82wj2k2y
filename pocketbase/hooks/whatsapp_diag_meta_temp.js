// ARQUIVO NEUTRALIZADO — nenhuma rota registrada aqui.
//
// Diagnóstico Meta Ads (18/11/2026): o token da escola não tem permissão de
// leitura de anúncios. `GET /me/adaccounts` devolveu "(#200) Missing
// Permissions", então NÃO foi possível comparar cliques e conversas iniciadas
// na Meta com o que chega no CRM. Para isso é preciso `ads_read` no token.
//
// Sem `routerAdd`, a rota não existe. Pode ser apagado em deploy futuro.
