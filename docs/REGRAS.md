# REGRAS — Paradiso Conversas v1.5.4

Atualizado em 06/12/2026 (UTC-3). v1.5.4: escola única, catálogo no
código, referência ancorada por texto, régua declarada em todo contador,
limite de arquivos por rodada. v1.5.3: coleções, deals e exclusão.
v1.5.2: economia de créditos. v1.5.1: vocabulário e marcação de meta.
Substitui integralmente a v1.2 de 04/12/2026.

Toda rodada começa declarando, na primeira linha da resposta:
"REGRAS v1.5.4 — N linhas lidas". Sem essa linha, a rodada é inválida e
deve ser repetida.

## 0. Vocabulário e tipos de regra

Neste documento, "Skip" significa o agente que executa rodadas e produz
código. Não significa o código de servidor que ele escreve. Quando a
regra se referir ao código em execução, dirá "hook", "servidor" ou "tela
do sistema".

"Escola" e "time" são a mesma coisa: um registro de teams. O sistema
nasceu para mais de uma escola; hoje opera com uma.

Este documento contém dois tipos de afirmação:

[INVARIANTE] — vale hoje. Violação é defeito e deve ser corrigida.
[META] — estado desejado, ainda não alcançado. A diferença entre a meta
e o presente é dívida registrada no ESTADO, não divergência do
documento. O Skip não deve propor mudar a regra para adequá-la ao
projeto.

Afirmação sem marcação é invariante.

## 1. O que é o sistema

Sistema de conversas de WhatsApp e base de pessoas da Escola Paradiso,
rodando na Skip sobre PocketBase. Três populações distintas:

- pessoas com vínculo escolar (pais, responsáveis, colaboradores,
  fornecedores), em contacts
- alunos, em students, carregados do sistema de matrículas
- base histórica importada do sistema antigo (RD Station), em deals

Cada população tem origem própria e papel próprio. Elas não são cópias
uma da outra.

## 2. Escopo atual

Receber e administrar conversas de WhatsApp. Manter a base de pessoas
com vínculos de família. Apoiar rotinas de secretaria, recepção e
comercial. Corrigir e simplificar o que já existe.

O sistema opera como ESCOLA ÚNICA. Todo trabalho novo assume uma escola.
Ver o item 21.

## 3. Escopo futuro

As ferramentas do CRM original voltam aos poucos, uma por vez. Cada
retorno é um módulo isolado, com rodada própria.

Fora de escopo agora: funil, pipeline, dashboards gerenciais, pontuação
de leads, automações de marketing.

## 4. Bases legítimas

O ambiente tem 51 coleções. Todas são coleções do sistema: nenhuma é
interna do PocketBase. Nenhuma é desconhecida.

A lista canônica, com o estado de cada coleção, vive em
src/pages/configuracoes/tecnico/catalogoColecoes.ts. Este documento não
repete a lista, para não criar duas fontes que divergem.

Distribuição atual: 23 ATIVO, 23 RESERVA, 1 LIXO, 4 INDEFINIDO.

LIXO declarado: diag*carga_tmp (resíduo de diagnóstico da carga).
INDEFINIDO: deal_children e as três base_aux*\* (matricula_2026,
cancelamento, contratos_2027).

Criar coleção exige decisão explícita registrada no LOG. Campo novo vai
em coleção existente; não justifica coleção nova.

Nenhuma base auxiliar pode existir sem que o sistema a leia em algum
ponto declarado. Base invisível é proibida.

## 5. Modelo de pessoas

Identidade é o registro. Telefone é índice de busca e chave de
casamento, nunca chave de identidade.

- contacts é a base única de pessoas com celular. Pode ficar sem
  telefone: é cadastro incompleto, visível e sinalizado, jamais
  invisível. O campo deleted existe desde a migration 0150; hoje há 0
  registros marcados.
- students é base separada porque aluno não tem celular. Ligada por
  children e pelo responsável.
- deals é base congelada, importada do RD Station. Não recebe escrita de
  dado de pessoa: a única escrita existente em deals está dentro de
  createActivity, função sem chamador. [META] O destino é que deals vire
  fila de triagem, com estado por registro e nada apagado.
- categorias diz quem a pessoa é na relação com a escola. Vínculo
  escolar é campo próprio e independente. Não se cria categoria para
  resolver falta de campo.
- [META] Nenhuma lista de pessoas é montada a partir de deals. Hoje
  /contatos lê deals e exibe seus registros, com contacts entrando
  apenas como mapa de tags. A lista mistura base congelada e conversas
  novas, e por isso o total muda sozinho.
- [META] Quando houver mais de uma escola, o modelo de pessoas precisa
  ser por escola. Hoje não é.

## 6. Invariantes técnicos

- Todo acesso a dados passa pela camada de dados. Nenhuma chamada
  direta de coleção fora dela. [META]
- Uma tela declara de qual coleção lê. Duas telas do mesmo assunto não
  podem ler bases diferentes para o mesmo dado. [META]
- Todo contador declara a régua que usa: total do banco, filtrado pela
  escola ativa, ou filtrado por outra condição. Número sem régua
  declarada não é informação.
- Credenciais só em variáveis de ambiente.
- Nenhuma dependência nova sem pedido explícito.
- Manter nomes de tabelas, campos e funções existentes. Não traduzir,
  não renomear.
- Reorganizar arquivos só dentro do módulo da rodada, com o mapa de
  leitura em mãos.
- Alguns arquivos são gerenciados pela plataforma e recusam escrita
  (vite.config.ts é um deles). Ao encontrar essa recusa: parar, reportar
  e não tentar contorno.

## 7. Módulos

Módulo é: uma pasta em src/pages, uma rota, um serviço próprio e leitura
exclusiva pela camada de dados.

Módulo novo não cria coleção. Módulo novo não lê coleção de outro módulo
por fora da camada de dados.

Toda tela tem um dono único: uma rota ou uma aba, nunca as duas. Quando
existir duplicação, declarar qual é o caminho canônico e qual é atalho.

O objetivo é que cada módulo possa ser reformado, corrigido ou removido
sem arrastar os outros.

## 8. Regras de comportamento

1. Ler estas regras antes de responder.
2. Fazer apenas o que foi pedido. Nada além.
3. Pedido ambíguo: fazer a menor mudança que o atenda e declarar a
   interpretação adotada.
4. Não refatorar, renomear ou reformatar o que não faz parte da mudança.
5. Não inventar tela, campo, função ou integração. Faltou informação?
   Perguntar antes de codar.
6. Não afirmar que funciona. Dizer o que mudou e como testar.
7. Em conflito entre "deixar mais limpo" e "não quebrar": não quebrar.
8. Uma rodada muda uma coisa. Se o pedido exigir mais, apontar e parar.
9. Se o pedido contrariar estas regras, parar e apontar o conflito.
10. Não classificar registro como teste, demonstração ou lixo por
    semelhança de nome ou de padrão. Só com confirmação explícita.
11. Não classificar serviço, tela ou coleção como morto com base em uma
    única busca. Antes de declarar morto, procurar chamadores por nome
    de serviço e por nome de método.
12. Não contornar limite da plataforma com solução improvisada. Se um
    comando for recusado, reportar e parar.

## 9. Protocolo de rodada

- Uma rodada executa um bloco. Pedido com mais de um bloco é dividido,
  não executado pela metade.
- DIAGNÓSTICO: não abrir arquivo com mais de 200 linhas. Usar busca por
  trecho e ler só o retorno.
- EDIÇÃO: arquivo grande pode ser lido por janela declarada, com faixa
  de linhas explícita. Nunca ler o arquivo inteiro sem declarar a faixa.
- Toda referência a trecho de código leva arquivo, linha e o TEXTO EXATO
  do trecho entre aspas. Número de linha sozinho envelhece na primeira
  edição do arquivo e não serve como âncora.
- Orçamento esgotado: parar no item e dizer onde parou. Nunca resumir o
  que não foi lido.
- Toda afirmação leva arquivo e linha. Sem isso, marcar NÃO VERIFICADO.
- Nenhum número de rodada anterior entra como medição. O que não foi
  medido agora é HERDADO ou NÃO VERIFICADO.
- Contagem de registros só pelos contadores do próprio sistema. A
  ferramenta de leitura não agrega e trunca a saída: nunca pedir
  contagem por ela. Se o contador não existir, a contagem é declarada
  indisponível.
- Contagem feita no navegador usa a permissão de quem está logado e
  esconde o que a regra de acesso esconde. Contagem que precisa ser
  total vai em rota de servidor, não no cliente.
- Interrupção por tempo não permite supor nada. A rodada seguinte
  confere o que existe em disco antes de agir, inclusive quando o
  relatório anterior afirma que nada foi gravado.

## 10. Fuso horário

Toda data e hora é reportada em UTC-3 (America/Sao_Paulo), declarando o
fuso.

A Skip Cloud exibe em UTC-3. O chat do Skip relata em UTC. Converter
antes de comparar horários de fontes diferentes.

Janela de "hoje" calculada com meia-noite UTC começa às 21:00 do dia
anterior em UTC-3. Toda janela de dia é calculada com meia-noite local.

## 11. Limites de acesso

Não existe e não haverá acesso ao painel de administração do PocketBase.
Nenhuma tarefa pode depender dele.

backups não é coleção. Backup é arquivo no servidor, acessível pela
tela de backups do sistema.

Migrações e hooks são a única visão de código disponível na interface da
Skip Cloud. Arquivos .md do projeto não são alcançáveis pela interface.

Sete coleções exigem superusuário e respondem "sem acesso" ao usuário
comum: whatsapp_settings, whatsapp_webhook_seen, config_carga,
diag_carga_tmp, base_aux_matricula_2026, base_aux_cancelamento,
base_aux_contratos_2027. Contagem que as inclua vem por rota de
servidor.

## 12. Cargas de dados

O Skip não executa carga de dados. A carga é sempre uma tela do sistema
operada por usuário logado, acionando hook de servidor. Nenhuma rodada
pode pedir ao agente que execute, agende ou grave carga.

Planilha de carga não pode ser gerada por reconstrução. Toda coluna
declara origem: arquivo, aba e coluna.

Proibido preencher célula por inferência. Célula vazia é reportada, não
adivinhada.

Antes de entregar planilha de carga: linhas de entrada igual a linhas de
saída, vazios por coluna com lista nominal, duplicatas e divergências
listadas.

Campo vazio não bloqueia a carga. Campo vazio obriga relatório nominal.

A carga reporta, para cada linha sem telefone ou sem CPF, o código da
linha, o nome e quais campos estão vazios. Esse relatório acompanha a
carga e não pode ser omitido.

Essas linhas não casam por telefone nem por CPF: caem sempre em criação.
Por isso são listadas em separado e exigem confirmação explícita do
operador antes de criar — não porque o dado é inválido, mas porque o
resultado é previsível e precisa ser assumido.

Registro criado sem telefone nasce visível e marcado como cadastro
incompleto. Nenhuma carga pode produzir registro invisível.

Carga exige backup posterior verificado antes de executar.

O tamanho padrão do lote da carga de contatos é 10 linhas.

## 13. Publicação e versão

Frontend e backend são publicados juntos.

A versão do frontend vem do campo version do package.json, lida em tempo
de build. Esse campo é incrementado no commit, e o build roda antes do
commit: o número exibido é sempre o do commit anterior. Isso é ordem
natural e não é erro.

O hook de contacts declara a própria versão no campo versao_hook da rota
de estado. É a versão do hook, nunca a do build publicado.

As duas medidas são de escalas diferentes e não devem ser comparadas. O
card de saúde abre rotas e verifica disponibilidade: chamar isso de
"saúde da publicação" é nome errado, e o nome correto é teste de fumaça.

Comparar constante digitada com versão de hook não é evidência de
publicação dessincronizada e não justifica republicar.

## 14. Operação e administração

Critério de separação: uma ferramenta pertence ao painel técnico quando
seu público não é o usuário comum do sistema, independentemente do nível
de permissão de quem a opera.

O painel técnico existe em /configuracoes/tecnico, alcançado por um
único caminho a partir de configurações. Nasceu como pasta, com um
arquivo por bloco. [META] Bloco novo entra nessa pasta, nunca em tela de
operação.

Estão no painel técnico: identificação e versão, escolas, coleções,
reconciliação de pessoas, registros invisíveis, carga de contatos,
backups e teste de fumaça.

Permanece em tela de operação: tudo que direção, secretaria e recepção
usam na rotina, inclusive quando exige credencial alta — dados da
escola, séries e turmas, conexão de WhatsApp, usuários e permissões, e
os contadores da própria operação.

Regras de tags automáticas permanecem em tela de operação, visíveis para
os operadores. O que é técnico é editar a regra, não ver o painel.

O operador não edita regra de tag automática. Ele pode ligar e desligar
cada regra existente. Desligar retira a tag da exibição, sem apagar
dado.

Todo contador exibe data, hora, fuso e a régua usada.

## 15. Legado e estados

Toda tela, rota e coleção tem estado declarado:

- ATIVO: em uso, tem rota, está no escopo atual
- RESERVA: sem uso agora, com destino definido, preservada e não editada
- LIXO: sem uso e sem destino, candidata a remoção
- INDEFINIDO: dono ou leitor desconhecido; estado incerto bloqueia ação

Estado incerto bloqueia remoção. O que for dúvida fica como RESERVA, que
é mais barato que reconstruir.

O estado das coleções vive no catálogo em código, não neste documento.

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
8. Linha para o LOG: data, rodada, item, resultado

## 17. Critério de pronto

Pronto quando: o teste de fumaça passa (abrir conversas, receber
mensagem de teste, responder pelo sistema, criar contato, ver o contato
na secretaria); nada fora do escopo foi alterado; o LOG foi atualizado.

## 18. Idioma

Português do Brasil na interface e nas respostas. Código e comentários
no padrão que já existe no projeto.

## 19. Economia e tamanho da rodada

No modo agente, rodada com qualquer escrita custa 10 créditos; rodada
apenas de leitura custa 1. No modo chat, 1 crédito por rodada e sem
escrita. O custo é por tentativa, não por tamanho do texto.

- Escritas se acumulam e entram numa rodada só. Leitura nunca carrega
  escrita: um único item de escrita transforma uma rodada de 1 crédito
  em 10.
- Dentro de uma rodada de escrita, leituras já estão pagas. Descobrir
  antes de escrever, na mesma rodada, custa zero.
- Rodada de escrita toca no máximo 5 arquivos. Pedido que exija mais é
  dividido ANTES de começar, nunca no meio. Rodada grande não é rodada
  ambiciosa: é rodada que falha por tempo e não grava nada.
- Rodada apenas de leitura não escreve linha no LOG. O LOG registra
  mudança, não diagnóstico.
- Uma escrita por arquivo. Nunca escrever, reverter e reescrever.
- Não reler arquivo recém-gravado para conferir. A confirmação é o
  retorno da operação de escrita.
- Preferir sobrescrita integral a localizar/substituir sempre que o
  conteúdo completo estiver disponível.
- Trecho não localizado: parar e reportar. Nunca tentar variantes em
  sequência.
- Linha de LOG não carrega hash de commit nem contagem de linhas. O
  commit tem o próprio diff; o LOG é a linha do tempo, não o índice do
  git.
- Erro em linha de LOG não se corrige editando. Acrescenta-se uma linha
  de correção que referencia a anterior. Isso vale para erro de
  conteúdo, não para valor que só existe depois da escrita — esse valor
  simplesmente não entra.
- Rodada interrompida por tempo não é repetida igual. A seguinte é
  menor.

## 20. Exclusão e visibilidade

Exclusão pode ser lógica (campo deleted) ou física (registro apagado).
Hoje convivem as duas sem regra comum, e isso produz dois defeitos:
registro destruído sem volta e registro invisível.

- Exclusão física exige backup verificado e confirmação que nomeia cada
  registro a ser apagado. Nunca em ação de um clique, nunca em lote
  anônimo.
- Unificação de registros não apaga. O perdedor passa a estado mesclado,
  preservando id, campos e vínculo com o vencedor.
- Exclusão lógica exige caminho visível de restauração. Enquanto esse
  caminho não existir, a tela que exclui avisa que a operação não tem
  volta pela interface.
- Registro excluído não é registro invisível. Toda lista que filtra por
  deleted declara na própria tela quantos registros excluídos existem,
  com caminho para vê-los.
- O mesmo vale para cadastro incompleto: existe, aparece, está marcado.
- Nenhuma operação do sistema produz registro que exista no banco e não
  apareça em lugar nenhum.
- Antes de qualquer limpeza: lista nominal do que sai, conferência
  humana, backup verificado. A ordem não se inverte.

## 21. Escola única e multi-escola futura

O sistema foi construído para mais de uma escola. Existe um registro de
teams resíduo de teste, sem movimento.

Decisão vigente: o sistema opera como ESCOLA ÚNICA. Todo trabalho novo
assume uma escola.

- Dado de pessoa que aponte para outra escola não é lixo: é dado a
  reatribuir. Só estrutura (etapas semeadas, regras, convite, vínculo)
  é candidata a remoção.
- Limpeza de resíduo segue o item 20 na íntegra: lista nominal, backup
  verificado, confirmação.
- Nenhuma rodada apaga registro de escola sem lista nominal aprovada.

Multi-escola volta no futuro, e volta com banco separado por escola. A
mistura de dados de escolas diferentes nas mesmas coleções torna
inviável backup por escola e inviabiliza restauração seletiva. Enquanto
o banco for único, o sistema é de uma escola.
