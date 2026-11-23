// ARQUIVO NEUTRALIZADO — carga de relações familiares dos desistentes executada e
// validada (relatório completo em diag_carga_tmp, fase 'relacoes_desistentes').
// Histórico (git): a rota pública GET /backend/v1/public/relacoes-desistentes-q7x3
// embutia a lógica completa do backfill de relações familiares — casamento
// base_aux_cancelamento × students por nome normalizado, contatos pai/mãe em contacts
// (por telefone DDD+8, fallback por nome), 1 contato por pessoa, só cria o que falta
// (origin "import"), father_name/mother_name/father_phone/mother_phone só se vazios,
// parents + children + spouse pai↔mãe (padrão do hook familia_relacoes), idempotente.
// Nenhuma rota registrada aqui.
