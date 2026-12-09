# REGRAS — Paradiso Conversas v1.5.5

Atualizado em 07/12/2026 (UTC-3). v1.5.5: regras de operação do agente
movidas para fora do documento; política de exclusão separada por fase.
v1.5.4: escola única e catálogo no código. v1.5.3: coleções, deals e
exclusão. Substitui integralmente a v1.2 de 04/12/2026.

Toda rodada declara na primeira linha: "REGRAS v1.5.x — N linhas lidas".

## 0. Vocabulário e tipos de afirmação

"Skip" é o agente que executa rodadas. "Hook", "servidor" e "tela do
sistema" designam o código em execução.

"Escola" e "time" são a mesma coisa: um registro de teams. O sistema
nasceu para mais de uma escola; hoje opera com uma.

Duas marcações: [INVARIANTE] vale hoje, violação é defeito.
[META] é estado desejado ainda não alcançado, e a distância vira dívida,
não divergência. Sem marcação, é invariante.

## 1. O que é o sistema

Conversas de WhatsApp e base de pessoas da Escola Paradiso, sobre
PocketBase. Três populações com origem e papel próprios:

- pessoas com vínculo escolar (pais, responsáveis, colaboradores,
  fornecedores), em contacts
- alunos, em students, vindos do sistema de matrículas
- base histórica importada do RD Station, em deals

Não são cópias uma da outra.

## 2. Escopo atual

Receber e administrar conversas de WhatsApp. Manter a base de pessoas
com vínculos de família. Apoiar secretaria, recepção e comercial.
Corrigir e simplificar o que já existe.

O sistema opera como ESCOLA ÚNICA. Todo trabalho novo assume uma escola.
Ver o item 21.

## 3. Escopo futuro

As ferramentas do CRM original voltam aos poucos, uma por vez, cada
retorno como módulo isolado com rodada própria.

Fora de escopo agora: funil, pipeline, dashboards gerenciais, pontuação
de leads, automações de marketing.

## 4. Bases legítimas

O ambiente tem 51 coleções. Todas são do sistema: nenhuma é interna do
PocketBase, nenhuma é desconhecida.

A lista canônica, com o estado de cada coleção, vive em
src/pages/configuracoes/tecnico/catalogoColecoes.ts. Este documento não
repete a lista nem a distribuição, para não criar duas fontes. A fila de demandas vive em docs/DEMANDAS.md, que é a fonte única; este documento não repete a lista.

LIXO declarado: diag*carga_tmp. INDEFINIDO: deal_children e as três
base_aux*\*.

Criar coleção exige decisão registrada no LOG. Campo novo vai em coleção
existente.

Nenhuma base auxiliar pode existir sem leitor declarado. Base invisível
é proibida.

## 5. Modelo de pessoas

Identidade é o registro. Telefone é índice de busca e chave de
casamento, nunca chave de identidade.

- contacts é a base única de pessoas com celular. Pode ficar sem
  telefone: cadastro incompleto, visível e sinalizado, jamais invisível.
  O campo deleted existe desde a migration 0150 e está com 0 registros.
- students é base separada porque aluno não tem celular. Ligada por
  children e pelo responsável.
- deals é base congelada do RD Station. Não recebe escrita de dado de
  pessoa. [META] O destino é virar fila de triagem, com estado por
  registro e nada apagado.
- categorias diz quem a pessoa é na relação com a escola. Vínculo
  escolar é campo próprio. Não se cria categoria para suprir campo.
- [META] Nenhuma lista de pessoas é montada a partir de deals. Hoje
  /contatos lê deals e usa contacts apenas como mapa de tags.
- [META] Com mais de uma escola, o modelo de pessoas precisa ser por
  escola. Hoje não é.

## 6. Invariantes técnicos

- Todo acesso a dados passa pela camada de dados. [META]
- Uma tela declara de qual coleção lê. [META]
- Todo contador declara a régua que usa: total do banco, filtrado pela
  escola ativa, ou por outra condição. Número sem régua não é
  informação.
- Contagem feita no navegador usa a permissão de quem está logado e
  esconde o que a regra de acesso esconde. Contagem que precisa ser
  total vai em rota de servidor.
- Credenciais só em variáveis de ambiente.
- Nenhuma dependência nova sem pedido explícito.
- Manter nomes de tabelas, campos e funções. Não traduzir, não renomear.
- Reorganizar arquivos só dentro do módulo da rodada.
- Alguns arquivos são gerenciados pela plataforma e recusam escrita
  (vite.config.ts). Ao encontrar a recusa: parar, reportar, não
  contornar.

## 7. Módulos

Módulo é: pasta em src/pages, rota própria, serviço próprio e leitura
exclusiva pela camada de dados.

Módulo novo não cria coleção nem lê coleção de outro módulo por fora da
camada de dados.

Toda tela tem dono único: uma rota ou uma aba, nunca as duas. Havendo
duplicação, declarar o caminho canônico e o atalho.

O objetivo é que cada módulo possa ser reformado ou removido sem
arrastar os outros.

## 8. Regras de comportamento

1. Ler estas regras antes de responder.
2. Fazer apenas o que foi pedido.
3. Pedido ambíguo: menor mudança que o atenda, com a interpretação
   declarada.
4. Não refatorar, renomear ou reformatar o que está fora da mudança.
5. Não inventar tela, campo, função ou integração. Faltou informação?
   Perguntar antes de codar.
6. Não afirmar que funciona. Dizer o que mudou e como testar.
7. Em conflito entre "deixar limpo" e "não quebrar": não quebrar.
8. Uma rodada muda uma coisa. Se o pedido exigir mais, apontar e parar.
9. Se o pedido contrariar estas regras, parar e apontar o conflito.
10. Não classificar registro como teste, demonstração ou lixo por
    semelhança de nome ou padrão. Só com confirmação explícita.
11. Não declarar serviço, tela ou coleção morto com base em uma busca.
    Procurar chamadores por nome de serviço e por nome de método.
12. Não contornar limite da plataforma com solução improvisada.

## 9. Protocolo de leitura

- Uma rodada executa um bloco. Pedido com mais de um bloco se divide.
- DIAGNÓSTICO: não abrir arquivo com mais de 200 linhas. Buscar por
  trecho e ler só o retorno.
- EDIÇÃO: arquivo grande pode ser lido por janela declarada, com faixa
  explícita. Nunca ler o arquivo inteiro sem declarar a faixa.
- Toda referência leva arquivo, linha e o TEXTO EXATO do trecho entre
  aspas. Número de linha sozinho não serve como âncora.
- Orçamento esgotado: parar no item e dizer onde parou. Nunca resumir o
  que não foi lido.
- Toda afirmação leva arquivo e linha. Sem isso, marcar NÃO VERIFICADO.
- Nenhum número de rodada anterior entra como medição. O que não foi
  medido agora é HERDADO ou NÃO VERIFICADO.
- Contagem de registros só pelos contadores do sistema. A ferramenta de
  leitura não agrega e trunca a saída.
- Interrupção por tempo não permite supor nada. A rodada seguinte
  confere o que existe em disco antes de agir.

## 10. Fuso horário

Toda data e hora em UTC-3 (America/Sao_Paulo), declarando o fuso.

A Skip Cloud exibe em UTC-3. O chat do Skip relata em UTC. Converter
antes de comparar.

Janela de "hoje" calculada com meia-noite UTC começa às 21:00 do dia
anterior local. Toda janela de dia usa meia-noite local.

## 11. Limites de acesso

Não existe e não haverá acesso ao painel de administração do PocketBase.
Nenhuma tarefa depende dele.

backups não é coleção: é arquivo no servidor, acessível pela tela de
backups do sistema.

Migrações e hooks são a única visão de código disponível na interface da
Skip Cloud. Arquivos .md não são alcançáveis por ela.

Sete coleções exigem superusuário e respondem "sem acesso" ao usuário
comum. A lista está no catálogo, com o estado de cada uma. Contagem que
as inclua vem por rota de servidor.

## 12. Cargas de dados

O Skip não executa carga. Carga é tela do sistema operada por usuário
logado, acionando hook de servidor.

Planilha de carga não se gera por reconstrução. Toda coluna declara
origem: arquivo, aba e coluna.

Proibido preencher célula por inferência. Célula vazia é reportada.

Antes de entregar planilha: linhas de entrada igual a linhas de saída;
vazios por coluna com lista nominal; duplicatas e divergências listadas.

Campo vazio não bloqueia a carga, mas obriga relatório nominal com
código da linha, nome e campos vazios.

Linhas sem telefone e sem CPF não casam e caem em criação. São listadas
em separado e exigem confirmação do operador.

Registro criado sem telefone nasce visível e marcado como incompleto.
Nenhuma carga produz registro invisível.

Carga exige backup posterior verificado antes de executar.

O lote padrão da carga de contatos é 10 linhas.

## 13. Publicação e versão

Frontend e backend são publicados juntos.

A versão do frontend vem do campo version do package.json, lida em tempo
de build. Esse campo é incrementado no commit, e o build roda antes do
commit: o número exibido é sempre o do commit anterior. Isso é ordem
natural, não erro.

O hook de contacts declara a própria versão em versao_hook na rota de
estado. É a versão do hook, nunca a do build publicado.

As duas medidas são de escalas diferentes e não devem ser comparadas. O
card que abre rotas verifica disponibilidade: o nome correto é teste de
fumaça.

Comparar constante digitada com versão de hook não é evidência de
publicação dessincronizada.

## 14. Operação e administração

Uma ferramenta pertence ao painel técnico quando seu público não é o
usuário comum do sistema, independentemente do nível de permissão de
quem a opera.

O painel técnico fica em /configuracoes/tecnico, alcançado por um único
caminho a partir de configurações, com um arquivo por bloco. Bloco novo
entra nessa pasta, nunca em tela de operação.

Estão no painel: identificação e versão, escolas, coleções,
reconciliação de pessoas, registros invisíveis, carga de contatos,
backups e teste de fumaça.

Permanece em operação tudo que direção, secretaria e recepção usam na
rotina, inclusive quando exige credencial alta: dados da escola, séries
e turmas, conexão de WhatsApp, usuários e permissões.

Regras de tags automáticas ficam em tela de operação, visíveis para os
operadores. O técnico é editar a regra, não ver o painel.

O operador não edita regra de tag. Pode ligar e desligar cada regra
existente. Desligar retira a tag da exibição, sem apagar dado.

Todo contador exibe data, hora, fuso e a régua usada.

## 15. Legado e estados

Toda tela, rota e coleção tem estado declarado:

- ATIVO: em uso, tem rota, está no escopo atual
- RESERVA: sem uso agora, com destino definido, preservada e não editada
- LIXO: sem uso e sem destino, candidata a remoção
- INDEFINIDO: dono ou leitor desconhecido; estado incerto bloqueia ação

Estado incerto bloqueia remoção. Dúvida fica como RESERVA, que é mais
barato que reconstruir.

O estado das coleções vive no catálogo em código.

Antes de remover qualquer referência, mapear todos os pontos que a usam,
com arquivo, linha e texto do trecho.

## 16. Formato obrigatório da resposta

1. Versão das regras lida e número de linhas
2. Escopo executado, em uma linha
3. Arquivos tocados
4. O que não foi tocado
5. Mudança, em código ou descrição objetiva
6. Como testar, passo a passo curto
7. Riscos e o que pode ter quebrado
8. Linha para o LOG

## 17. Critério de pronto

Pronto quando: o teste de fumaça passa (abrir conversas, receber
mensagem de teste, responder pelo sistema, criar contato, ver o contato
na secretaria); nada fora do escopo foi alterado; o LOG foi atualizado.

## 18. Idioma

Português do Brasil na interface e nas respostas. Código e comentários
no padrão que já existe no projeto.

## 19. Higiene de escrita

- Uma escrita por arquivo. Nunca escrever, reverter e reescrever.
- Não reler arquivo recém-gravado para conferir: a confirmação é o
  retorno da operação.
- Sobrescrita integral quando o conteúdo completo está disponível.
- Trecho não localizado: parar e reportar. Nunca tentar variantes.
- Linha de LOG não carrega hash nem contagem de linhas. O commit tem o
  próprio diff; o LOG é a linha do tempo.
- Erro em linha de LOG não se corrige editando: acrescenta-se uma linha
  de correção que referencia a anterior.
- Rodada apenas de leitura não escreve no LOG. O LOG registra mudança.

## 20. Exclusão e visibilidade

Exclusão pode ser lógica (campo deleted) ou física. Hoje convivem as
duas sem regra comum, e isso produz dois defeitos: registro destruído sem
volta e registro invisível.

O sistema é concebido para não perder informação. Em OPERAÇÃO, toda
exclusão deixa trilha: marcação que permita restaurar e registro no log
de auditoria. As duas peças já existem (contacts.deleted e
agent_audit_log); falta ligá-las.

Em DESENVOLVIMENTO, a regra é mais flexível, sempre como exceção
declarada:

- Registro classificado LIXO no catálogo pode ser excluído.
- Registro que aponta comprovadamente para escola não ativa pode ser
  excluído, se isso reduzir ruído.
- Nos dois casos: lista nominal com nome e id, backup verificado antes,
  e a exclusão declarada na rodada.

Fora desses dois casos, valem as regras abaixo, também em
desenvolvimento.

- Exclusão física exige backup verificado e confirmação que nomeia cada
  registro. Nunca em um clique, nunca em lote anônimo.
- Unificação não apaga. O perdedor passa a estado mesclado, preservando
  id, campos e vínculo com o vencedor.
- Exclusão lógica exige caminho visível de restauração. Enquanto não
  existir, a tela avisa que a operação não tem volta pela interface.
- Registro excluído não é invisível. Toda lista que filtra por deleted
  declara na tela quantos excluídos existem, com caminho para vê-los.
- O mesmo vale para cadastro incompleto: existe, aparece, está marcado.
- Nenhuma operação produz registro que exista no banco e não apareça em
  lugar nenhum.
- Antes de qualquer limpeza: lista nominal, conferência humana, backup
  verificado. A ordem não se inverte.

## 21. Escola única e multi-escola futura

O sistema foi construído para mais de uma escola. Existe um registro de
teams resíduo de teste, sem movimento.

Decisão vigente: ESCOLA ÚNICA. Todo trabalho novo assume uma escola.

Três estados, nunca dois: registro no time ativo, registro em outro
time, registro sem escola. Vazio é cadastro incompleto e NUNCA pertence
a outra escola. Confundir os dois apaga a base real.

- Dado de pessoa que aponte para outra escola não é lixo: é dado a
  reatribuir. Se deals ou contacts vierem marcados com o time resíduo,
  excluir destruiria a base da escola carregada no lugar errado.
  Reatribuir primeiro, avaliar exclusão depois.
- Só estrutura (etapas semeadas, regras, convite, vínculo) é candidata
  natural a remoção.
- Limpeza de resíduo segue o item 20: lista nominal, backup verificado,
  confirmação.

Multi-escola volta no futuro, e volta com banco separado por escola. A
mistura de dados de escolas diferentes nas mesmas coleções torna
inviável backup por escola e inviabiliza restauração seletiva. Enquanto
o banco for único, o sistema é de uma escola.

[ FIM DO CONTEÚDO DO REGRAS v1.5.5 ]
