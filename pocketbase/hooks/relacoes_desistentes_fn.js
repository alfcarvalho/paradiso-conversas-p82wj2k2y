// ARQUIVO NEUTRALIZADO — nenhuma rota aqui. A carga de relações familiares dos
// desistentes (migration 0118) já foi EXECUTADA e validada em 23/11/2026:
//   • 20 linhas de base_aux_cancelamento × students casadas por nome;
//   • 19 alunos preenchidos (father/mother_name, phones, parents);
//   • 24 contatos pai/mãe criados (origin import), 8 reusados por nome;
//   • children + spouse gravados (padrão familia_relacoes);
//   • desistentes com parents vazio: 13 → 0;
//   • 2ª execução: zero mudanças (idempotente).
// A lógica completa fica registrada no histórico (commit 0.0.508 e relatório
// em diag_carga_tmp, fase 'relacoes_desistentes'). Nada foi sobrescrito: só
// cria o que falta. Sem tags, sem inventar dados.
