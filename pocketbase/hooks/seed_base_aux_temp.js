// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Carga da base auxiliar de 23/11/2026. Resultado:
//   base_aux_matricula_2026 → 190 registros (aba "Matrícula")
//   base_aux_cancelamento   →  20 registros (aba "Cancelamento")
// Rodar de novo devolve "já carregado" — não duplica.
//
// Os dados NUNCA ficaram neste arquivo: chegaram no corpo da requisição,
// vindos da planilha. O repositório do projeto não guarda nome de criança
// nem telefone de responsável.
//
// Para apagar a base auxiliar inteira no fim do cruzamento:
//   skip_cloud_rollback_migration na 0115 — o down apaga as duas coleções.
