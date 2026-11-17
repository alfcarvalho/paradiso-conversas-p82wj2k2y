// ARQUIVO NEUTRALIZADO — nenhuma rota registrada aqui.
//
// Diagnóstico temporário da agenda de visitas (17/11/2026). Descobriu a causa
// do cancelamento que não saía da agenda: o telefone do negócio estava gravado
// SEM o nono dígito (+556199288607) enquanto a conversa usava COM
// (5561999288607), então a busca do cancelamento não achava o registro.
// Também provou que `visit_date` aceita vazio (a limpeza funciona).
//
// Sem `routerAdd`, a rota deixa de existir. Pode ser apagado em deploy futuro.
