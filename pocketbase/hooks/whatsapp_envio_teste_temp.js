// ARQUIVO NEUTRALIZADO — nenhuma rota registrada aqui.
//
// Rota temporária de envio de teste criada em 17/11/2026 para provar que a
// mensagem enviada pelo CRM chega no celular do Alfredo (61 99928-8607).
// Teste concluído: dois envios com HTTP 200 e `wamid` devolvido pela Meta.
//
// Removida no mesmo dia porque rota pública de envio é risco: qualquer pessoa
// dispararia mensagem com o token da escola. O envio real continua em
// /backend/v1/whatsapp/send-message, que exige sessão de usuário.
//
// Sem `routerAdd`, a rota deixa de existir. Pode ser apagado em deploy futuro.
