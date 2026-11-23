// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Carga da base auxiliar dos CONTRATOS 2027, em 23/11/2026. Resultado:
//   base_aux_contratos_2027 → 153 registros (1 por contrato do PDF)
// Rodar de novo devolvia "já carregado" — nunca duplicou.
//
// Os dados NUNCA ficaram neste arquivo: chegaram no corpo da requisição, vindos
// do PDF. O repositório do projeto não guarda nome de criança, CPF nem telefone
// de responsável.
//
// Para apagar a base auxiliar inteira no fim da conferência:
//   skip_cloud_rollback_migration na 0119 — o down apaga a coleção.
