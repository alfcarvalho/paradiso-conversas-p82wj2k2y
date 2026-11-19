// ARQUIVO NEUTRALIZADO — nenhuma rota aqui.
//
// Teste de 19/11/2026 que provou a correção do TDZ que derrubava o motor:
// as quatro famílias que ficaram sem resposta no dia responderam 200:
//   ...3027 → reconheceu família matriculada (Infantil V matutino)
//   ...8924 → primeiro contato, sem link e sem nome inventado
//   ...7451 → reconheceu família matriculada
//   ...9330 → primeiro contato com pergunta de qualificação
// Rodava com `send: false`: não enviava nem gravava nada.
