# DEMANDAS — Paradiso Conversas

Versão 1 · 09/12/2026

## Regra de uso

- Este arquivo é a única fonte das demandas. Nenhum outro documento repete a tabela.
- Nenhuma rodada declara código de demanda que não esteja aqui.
- Demanda concluída não sai: muda de status para Feito e registra a rodada que a fechou.
- Demanda nova entra no fim, com o próximo número livre, e declara a data do pedido.
- Correção no texto de uma demanda não edita a linha: acrescenta observação datada abaixo dela.
- Toda demanda com termo técnico interno traz explicação em linguagem comum. Descrição que o usuário não entende não é registro.
- Prioridade máxima é declarada na própria linha, nunca só na conversa.

## Demandas D1 a D20

Todos os status foram conferidos pelo usuário na tela do sistema em 09/12/2026.

| Código | Demanda                                                                                                            | Status                                                             |
| ------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| D1     | A lista de contatos reflete a edição salva na ficha                                                                | Feito                                                              |
| D2     | A busca encontra o responsável pelo nome do aluno                                                                  | Pendente                                                           |
| D3     | Tela de revisão de duplicados, com botão de descartar                                                              | Pendente                                                           |
| D4     | Duplicação "Equipe" e "Minha Equipe" no menu. Uma das telas aparece com abas e a outra não                         | Pendente                                                           |
| D5     | Cada linha da tela de Contatos declara de qual base veio, e as três bases aparecem em escopos com contagem própria | Feito. Ressalva: o escopo Leads do CRM não segue o padrão, ver D34 |
| D6     | Botão que traz um registro de outra base para a lista oficial de contatos                                          | Feito. Nome e comportamento viraram a D33                          |
| D7     | Contato sem nome e sem telefone aparece visível e sinalizado                                                       | Feito. Falha do rótulo de fallback virou a D35                     |
| D8     | Medição por escola confiável no painel técnico                                                                     | Adiada                                                             |
| D9     | Rolagem dupla no painel técnico                                                                                    | Pendente                                                           |
| D10    | Painel técnico: as telas de Reconciliação e Invisíveis não carregam direito e os botões não respondem              | Pendente                                                           |
| D11    | Configurações: transformar as abas em rotas próprias e padronizar os cards                                         | Pendente                                                           |
| D12    | Unificar a tela de Tags com a tela de Regras de tags em uma só                                                     | Pendente                                                           |
| D13    | Limpeza do resíduo estrutural da segunda escola                                                                    | Pendente                                                           |
| D14    | Coleção diag_carga_tmp, declarada lixo                                                                             | Executado pelo usuário. Coleção excluída                           |
| D15    | Retenção e exclusão de backups com QA                                                                              | Pendente                                                           |
| D16    | Segurança: a coleção de mídias do WhatsApp permite leitura pública, sem login                                      | Pendente. PRIORIDADE MÁXIMA                                        |
| D17    | Catálogo: mudar deals e deal_children para o estado RESERVA                                                        | Pendente                                                           |
| D18    | Criar tag automaticamente pela origem do registro                                                                  | Futuro. Não implementar agora                                      |
| D19    | Contrato de interação com o Maestro                                                                                | Pendente                                                           |
| D20    | Higiene: alterações de código que nunca foram gravadas definitivamente                                             | Pendente                                                           |

## Códigos reservados D21 a D26

Citados em linhas de LOG de rodadas recentes, sem definição em nenhum
arquivo do repositório. Preencher por dedução seria inventar registro.

| Código | Situação                                                                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| D21    | Citado em rodada. Significado desconhecido                                                                                      |
| D22    | Citado nas rodadas R12f, R12g, R12h e R12i. Significado desconhecido                                                            |
| D23    | Significado desconhecido                                                                                                        |
| D24    | Significado desconhecido. Conteúdo mais próximo: a decisão de que deals é estrutura dormente e que registro não muda de coleção |
| D25    | Citado na rodada R14. Significado desconhecido                                                                                  |
| D26    | Significado desconhecido                                                                                                        |

Decisão: os números ficam reservados, com esta nota, e as demandas novas
começam em D27. Nenhum código é reaproveitado.

## Demandas D27 a D35

| Código | Demanda                                                                                                                                                                                                                                                                                                                                                                                           | Status                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| D27    | Título da página Equipe. A página passa a se chamar apenas "Equipe", seguindo o padrão das demais. Remover "Gestão de Equipe e Perfis de Acesso (RBAC)" do título                                                                                                                                                                                                                                 | Pendente                   |
| D28    | Card "Selecione canais" em Templates. Verificar o card lateral que lista Gupshup, Dialogflow e Messenger como "em breve". Se não houver uso previsto, remover o card, que hoje só gera confusão                                                                                                                                                                                                   | Pendente                   |
| D29    | Envio de mensagens em massa. Página própria para disparo em massa, separada da tela de conversas. Automação de marketing está fora do escopo atual                                                                                                                                                                                                                                                | Pendente, prioridade baixa |
| D30    | Filtro de tags em Contatos. Multiseleção e campo de busca dentro do próprio filtro, no padrão de planilha. Pode listar todas as tags, exibindo primeiro as que têm uso e deixando as sem uso no final                                                                                                                                                                                             | Pendente                   |
| D31    | Filtro de tags em Alunos. Alinhar o filtro existente à mesma lógica da D30. Hoje a lista mostra todas as tags, inclusive as sem aluno                                                                                                                                                                                                                                                             | Pendente                   |
| D32    | Complemento à D11. Três abas em rota própria: identidade e branding, séries/turmas/vagas e WhatsApp Meta Cloud API. Regras de tags como quarta aba no mesmo padrão. Painel técnico fora do padrão, como link discreto                                                                                                                                                                             | Pendente                   |
| D33    | Renomear o botão Oficializar para "Editar cadastro" e mudar o comportamento. Ao clicar, abre a ficha do registro para o usuário completar os dados; a criação acontece ao clicar em Salvar na ficha. Alternativa aceitável: "Abrir cadastro"                                                                                                                                                      | Pendente. Nome aprovado    |
| D34    | Normalizar o escopo Leads do CRM na tela de Contatos. Hoje se comporta diferente das outras duas listas: o selo de origem aparece à esquerda do nome, enquanto nas demais aparece abaixo; a barra de busca não está conectada; os filtros não estão conectados; e o botão de selecionar todos mostra a contagem de outra lista. Decidir entre normalizar ou diferenciar a tela de forma explícita | Pendente                   |
| D35    | Corrigir o rótulo de fallback do nome. Contatos sem nome recebem rótulo automático que em alguns casos sai inválido, como "Contato" seguido do número com DDI dentro do nome, ou "Família" com sobrenome vazio. Revisar a regra de fallback                                                                                                                                                       | Pendente                   |

## Explicação em linguagem comum

D9 — rolagem dupla. O painel técnico tem uma caixa com rolagem própria
dentro de uma página que já rola. A roda do mouse para no meio e o usuário
precisa acertar em qual das duas barras está rolando. É desconforto de uso,
não defeito de dado.

D10 — Reconciliação e Invisíveis. Duas telas do painel técnico.
Reconciliação compara as bases de pessoas e aponta divergências;
Invisíveis lista registros que existem no banco e não aparecem em lugar
nenhum. Ambas carregam devagar ou não carregam, e os botões não respondem.

D15 — retenção e exclusão de backups. O sistema cria cópias de segurança
de tempos em tempos. Ninguém definiu por quanto tempo ficam guardadas,
quantas manter, nem como apagar as antigas sem risco. A demanda é fixar
essas três regras e fazer o descarte com conferência.

D16 — mídia do WhatsApp com leitura pública. A coleção que guarda fotos,
áudios e documentos das conversas permite listagem sem exigir login. Um
teste devolveu 92 arquivos sem sessão. Qualquer pessoa com o endereço
consegue listar o que existe ali. É exposição de dado de conversa.

D17 — catálogo e RESERVA. O catálogo é a lista que diz o que cada coleção
é e em que estado está. Ele ainda marca deals e deal_children como ativas,
mas a decisão é que são estrutura antiga sem uso. Mudar para RESERVA é
corrigir o rótulo, sem tocar em dado.

D19 — contrato com o Maestro. O Maestro foi o outro assistente que chegou
a mexer no sistema. A demanda é escrever por regra o que ele pode ler, o
que pode escrever e por qual caminho.

D20 — resíduos não gravados. Existem arquivos alterados no projeto que
nunca foram gravados definitivamente. O código fica em dois estados ao
mesmo tempo, e a próxima rodada pode se confundir. A demanda é decidir,
arquivo por arquivo, se a alteração fica ou é descartada.

## Pendências de registro

- Remissão no REGRAS, item 4: apontar que a fila de demandas vive neste
  arquivo. Entra na R17b.
- Conflito D11 e D12: a tabela diz que D11 é Configurações com abas e D12
  é unificar Tags com Regras de tags; o LOG cita D12 em rodadas de censo,
  sem relação com tags. Uma das fontes está errada.
