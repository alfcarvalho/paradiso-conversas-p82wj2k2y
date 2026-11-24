// ARQUIVO NEUTRALIZADO — carga "matrículas 2027" (Run 7) + patch de Elisa Toschi
// Ribeiro e Italo Moraes Levy-Oliveira (Run 8) já executados e validados.
//
// O que ficou gravado (checado por db_query em 24/11/2026):
//   • students.matriculas: 131 alunos com ["2026","2027"], 78 só ["2026"],
//     24 só ["2027"], 1 vazio (contratos 2027 lidos: 153, nenhum sem student_id).
//   • Elisa [onjz8pyacaf8cma] e Italo [pxaqzs68lzpiaqs] casados POR NOME
//     (contratos sem student_id na run 6): matriculas ["2026","2027"] + tag
//     "Rematrícula 2027"; grade=Contraturno, shift=matutino, enrollment_year=2026
//     intocados.
//   • tags "Rematrícula 2027" (5e99kp49z8my05m) e "novo aluno 2027"
//     (0d2qu0mdof2x2r0) no catálogo e aplicadas por situação.
//
// A rota temporária pública foi removida; o histórico de execução fica em
// diag_carga_tmp (fase "matriculas_2027"). Não reativar: a carga é idempotente,
// mas o endpoint público não deve permanecer ativo.
