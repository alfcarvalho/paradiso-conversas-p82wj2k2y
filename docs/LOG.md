# LOG — Paradiso Conversas

Uma linha por rodada. Só acrescenta, nunca edita linha anterior.
Formato: data (UTC-3) · rodada · item · resultado.

Um "resultado" é fato verificável, não intenção. Se a rodada não
concluiu, o resultado diz onde parou.

| Data       | Rodada               | Item                                               | Resultado                                                                                                                                                                              |
| ---------- | -------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 06/12/2026 | REGRAS v1.5          | Gravação do documento de regras                    | 254 linhas gravadas, commit 0.0.628, nenhum outro arquivo alterado                                                                                                                     |
| 06/12/2026 | REGRAS v1.5.1        | Patch por localizar/substituir                     | Não aplicado: trechos-alvo quebrados em várias linhas. Nenhuma alteração líquida (0.0.629). Método abandonado                                                                          |
| 06/12/2026 | REGRAS v1.5.2 + LOG  | Sobrescrita integral e criação do LOG              | v1.5.2, 291 linhas em docs/REGRAS.md (contagem manual do conteúdo gravado); commit: versão atribuída pelo commit_changes desta rodada, não conhecida antes da gravação                 |
| 06/12/2026 | Correção de registro | Linha de 06/12 sobre REGRAS v1.5.2                 | Valores reais: 292 linhas, commit 0.0.630. A linha anterior registrou estimativa (291). Preservada, não editada                                                                        |
| 06/12/2026 | REGRAS v1.5.3        | Coleções, deals e exclusão                         | §4 declara 32 coleções em três estados; §5 corrige deals como base congelada; §8 ganha regra 11; §19 recebe custo de rodada; §20 cria regra de exclusão e visibilidade                 |
| 06/12/2026 | Mapa de exclusões    | Varredura de .delete( em src/                      | 15 exclusões reais; 2 atingem dado de pessoa: ContatosRevisao.tsx:355 (física) e FichaContato.tsx:172 (lógica sem restauração). Restante em serviços sem chamador                      |
| 06/12/2026 | Painel técnico       | Casca da tela e Bloco 1                            | Criados Tecnico.tsx e BlocoIdentificacao.tsx; rota /configuracoes/tecnico; entrada em Settings. Cards técnicos ainda em Settings, migração pendente                                    |
| 06/12/2026 | Painel técnico       | Bloco 2, versão e texto do card de saúde           | Criados serviço de contagem, catálogo com 51 coleções e Bloco 2 com leitura manual e alarme de base parada com dados; rótulo de versão corrigido; relógio de 30s removido              |
| 06/12/2026 | Painel técnico       | Blocos 3 e 4 e versão do build                     | Criados BlocoReconciliacao e BlocoInvisiveis; contarComFiltro e contarHistorico em tecnico.ts; versão do frontend passa a vir de package.json via define do Vite                       |
| 06/12/2026 | Painel técnico       | Versão, telefone e fuso                            | Versão do frontend passa a vir do package.json; contagem de contatos com telefone feita registro a registro; janela do histórico corrigida para UTC-3                                  |
| 06/12/2026 | Painel técnico       | Cards migrados, título encurtado e texto de backup | Criados BlocoCarga, BlocoBackup e BlocoPublicacao; os três cards saíram de Settings.tsx; h1 de configurações passa a ser "Configurações"; largura do texto do card de backups limitada |
