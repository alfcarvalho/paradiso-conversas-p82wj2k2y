// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Cadastro de templates de 19/11/2026. O que foi feito:
//  • 6 templates criados no CRM E submetidos à Meta na mesma chamada;
//  • todos aceitos (HTTP 200), com meta_template_id gravado;
//  • na verificação seguinte, `boas_vindas_agendamento` e
//    `pos_visita_agradecimento` já estavam APPROVED; os outros 4, PENDING.
//
// Regra aprendida: template que existe só no CRM é armadilha — a tela
// oferece, a secretaria escolhe e o envio falha porque a Meta não conhece o
// nome. Criar no CRM e submeter à Meta sempre na mesma operação.
