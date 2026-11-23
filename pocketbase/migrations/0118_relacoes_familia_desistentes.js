// Relações familiares dos desistentes — origem: base_aux_cancelamento (20 registros,
// carregada pelo Maestro; SÓ LEITURA). Esta migration é NO-OP em schema: o backfill de
// dados reais não pode repetir a cada apply/cópia do projeto, então a função
// relacoesDesistentesExec vive em pocketbase/hooks/relacoes_desistentes_fn.js e é
// disparada sob demanda pela rota pública do hook relacoes_desistentes_temp.js:
//
//   GET /backend/v1/public/relacoes-desistentes-q7x3            → simulação (não grava)
//   GET /backend/v1/public/relacoes-desistentes-q7x3?aplicar=1  → aplica + grava relatório
//                                                                  em diag_carga_tmp (fase 'relacoes_desistentes')
//   GET /backend/v1/public/relacoes-desistentes-q7x3?so_estado=1→ só contagens atuais
//
// O QUE A FUNÇÃO FAZ (idempotente; 2ª execução = 0 mudanças):
//   1. Casa cada linha da base_aux_cancelamento com o aluno em students por nome
//      normalizado (sem acento, minúsculo). NUNCA cria aluno novo (nem o Tomás
//      qaalkac3xd4x4lq, que não tem pai/mãe na planilha).
//   2. Garante o contato do pai/mãe em contacts (coleção canônica): casamento por
//      telefone (chave = DDD + 8 dígitos; ignora "9" e prefixos, nunca inventa DDD)
//      e, na dúvida, nome. 1 registro por pessoa (irmãos Faccioli/Sarkis/Fraga
//      apontam para o MESMO contato). Nunca sobrescreve nome/telefone de contato
//      existente: só cria o que falta (canonical_name, phones "(61) 9XXXX-XXXX",
//      origin: "import"). NADA de tags.
//   3. Grava nos alunos casados: father_name/mother_name e father_phone/mother_phone
//      (só se vazios), parents (relação com os contatos); no contato, children
//      (relação com o aluno); spouse entre pai e mãe (mesmo padrão do hook
//      familia_relacoes, que NÃO é alterado).
//   4. Os 7 não-desistentes (outro status em students) são casados e preenchidos
//      igualmente; status de NINGUÉM é alterado; nada de grade/shift/enrollment_year.
//
// Proibido inventar dados: sem DDD, sem e-mail, sem data de nascimento
// (cruzamento automático de datas por nome é PROIBIDO — caso Paula).

migrate(
  (app) => {
    return null
  },
  (app) => {
    return null
  },
)
