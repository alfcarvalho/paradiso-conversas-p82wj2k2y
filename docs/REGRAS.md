# REGRAS — Paradiso Conversas v1.5.3

Atualizado em 06/12/2026 (UTC-3). v1.5.3: declara as coleções
identificadas, corrige o papel de deals e cria a regra de exclusão.
v1.5.2: economia de créditos. v1.5.1: vocabulário e marcação de meta.
Substitui integralmente a v1.2 de 04/12/2026.

Toda rodada começa declarando, na primeira linha da resposta:
"REGRAS v1.5.3 — N linhas lidas". Sem essa linha, a rodada é inválida e
deve ser repetida.

## 0. Vocabulário e tipos de regra

Neste documento, "Skip" significa o agente que executa rodadas e produz
código. Não significa o código de servidor que ele escreve. Quando a
regra se referir ao código em execução, dirá "hook", "servidor" ou
"tela do sistema".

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

## 3. Escopo futuro

As ferramentas do CRM original voltam aos poucos, uma por vez. Cada
retorno é um módulo isolado, com rodada própria.

Fora de escopo agora: funil, pipeline, dashboards gerenciais, pontuação
de leads, automações de marketing.

## 4. Bases legítimas

O ambiente tem 51 coleções. Trinta e duas estão identificadas e
declaradas. As 19 restantes não estão identificadas e entram na triagem
de estados do item 15. Parte delas pode ser interna do PocketBase
(\_collections, \_migrations, \_superusers e afins), que não conta como
coleção do sistema — a confirmar.

Em uso de operação (16): contacts, students, enrollments, school_grades,
school_classes, whatsapp_conversations, historico, tags, tags_regras,
teams, team_members, users, invitations, message_templates,
template_categories, whatsapp_templates.

Base histórica congelada (1): deals.

Acessadas apenas por serviços sem chamador, preservadas (15):
pipeline_stages, activities, notifications, referrals, interactions,
occurrences, events, event_attendance, satisfaction_surveys,
knowledge_base, knowledge_base_items, founding_families, birthdays,
wallets, agent_audit_log.

Criar coleção nova exige decisão explícita registrada no LOG. Campo novo
vai em coleção existente; não justifica coleção nova.

Nenhuma base auxiliar pode existir sem que o sistema a leia em algum
ponto declarado. Base invisível é proibida.

## 5. Modelo de pessoas

Identidade é o registro. Telefone é índice de busca e chave de
casamento, nunca chave de identidade.

- contacts é a base única de pessoas com celular. Pode ficar sem
  telefone: é cadastro incompleto, visível e sinalizado, jamais
  invisível.
- students é base separada porque aluno não tem celular. Ligada por
  children e pelo responsável.
- deals é base congelada, importada do RD Station. Não recebe escrita de
  dado de pessoa: a única escrita existente em deals (last_activity_at,
  crm.ts:693) está dentro de createActivity, função sem chamador.
  [META] O destino é que deals vire fila de triagem, com estado por
  registro (pendente, importado, mesclado, descartado) e nada apagado.
- categorias diz quem a pessoa é na relação com a escola. Vínculo
  escolar é campo próprio e independente. Não se cria categoria para
  resolver falta de campo.
- [META] Nenhuma lista de pessoas é montada a partir de deals. Hoje
  /contatos lê deals e exibe seus registros (Contacts.tsx:175), com
  contacts entrando apenas como mapa de tags.

## 6. Invariantes técnicos

- Todo acesso a dados passa pela camada de dados. Nenhuma chamada
  direta de coleção fora dela. [META]
- Uma tela declara de qual coleção lê. Duas telas do mesmo assunto não
  podem ler bases diferentes para o mesmo dado. [META]
- Credenciais só em variáveis de ambiente.
- Nenhuma dependência nova sem pedido explícito.
- Manter nomes de tabelas, campos e funções existentes. Não traduzir,
  não renomear.
- Reorganizar arquivos só dentro do módulo da rodada, com o mapa de
  leitura em mãos.

## 7. Módulos

Módulo é: uma pasta em src/pages, uma rota, um serviço próprio e
leitura exclusiva pela camada de dados.

Módulo novo não cria coleção. Módulo novo não lê coleção de outro
módulo por fora da camada de dados.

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

## 9. Protocolo de rodada

- Uma rodada executa um bloco. Pedido com mais de um bloco é dividido,
  não executado pela metade.
- Não abrir arquivo com mais de 200 linhas. Usar busca por trecho, com
  número de linha, e ler só o retorno.
- Orçamento esgotado: parar no item e dizer onde parou. Nunca resumir o
  que não foi lido.
- Toda afirmação leva arquivo e linha. Sem isso, marcar NÃO VERIFICADO.
- Nenhum número de rodada anterior entra como medição. O que não foi
  medido agora é HERDADO ou NÃO VERIFICADO.
- Contagem de registros só pelos contadores do próprio sistema. A
  ferramenta de leitura não agrega e trunca a saída: nunca pedir
  contagem por ela. O agente não tenta contornar essa limitação com
  paginação nem com consultas repetidas ao banco; se o contador não
  existir, a contagem é declarada indisponível.

## 10. Fuso horário

Toda data e hora é reportada em UTC-3 (America/Sao_Paulo), declarando o
fuso.

A Skip Cloud exibe em UTC-3. O chat do Skip relata em UTC. Converter
antes de comparar horários de fontes diferentes.

## 11. Limites de acesso

Não existe e não haverá acesso ao painel de administração do PocketBase.
Nenhuma tarefa pode depender dele.

backups não é coleção. Backup é arquivo no servidor, acessível pela
tela de backups do sistema.

Migrações e hooks são a única visão de código disponível na interface da
Skip Cloud. Arquivos .md do projeto não são alcançáveis pela interface.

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

## 13. Publicação e versão

Frontend e backend são publicados juntos.

O card de saúde compara uma constante digitada à mão com a versão do
backend em execução. Enquanto for assim, o resultado dele não é
evidência de publicação dessincronizada e não justifica republicar.

A versão do frontend deve vir do build, não de constante editada por
pessoa. [META]

## 14. Operação e administração

Critério de separação: uma ferramenta pertence ao painel técnico quando
seu público não é o usuário comum do sistema, independentemente do nível
de permissão de quem a opera.

Vai para o painel técnico: carga de dados, backup, teste de fumaça,
versão e build, contadores de desenvolvimento, schema, migrations,
hooks e ferramentas de diagnóstico.

Permanece em tela de operação: tudo que direção, secretaria e recepção
usam na rotina, inclusive quando exige credencial alta — dados da
escola, séries e turmas, conexão de WhatsApp, usuários e permissões, e
os contadores da própria operação.

Regras de tags automáticas permanecem em tela de operação, visíveis para
os operadores. O que é técnico é editar a regra, não ver o painel.

O operador não edita regra de tag automática. Ele pode ligar e desligar
cada regra existente. Desligar retira a tag da exibição, sem apagar
dado.

Toda ferramenta técnica vive em uma tela única, alcançada por um único
caminho a partir de configurações. Essa tela nasce como pasta, com um
arquivo por bloco, nunca como arquivo único. [META]

Ferramenta técnica nova entra nessa tela, nunca em tela de operação.

Todo contador exibe data, hora e fuso.

## 15. Legado e estados

Toda tela, rota e coleção tem estado declarado:

- ATIVO: em uso, tem rota, está no escopo atual
- RESERVA: sem uso agora, com destino definido, preservada e não editada
- LIXO: sem uso e sem destino, candidata a remoção

Estado incerto bloqueia remoção. O que for dúvida fica como RESERVA, que
é mais barato que reconstruir.

Antes de remover qualquer referência, mapear todos os pontos que a usam,
com arquivo e linha.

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

## 19. Economia de créditos

No modo agente, rodada com qualquer escrita custa 10 créditos; rodada
apenas de leitura custa 1. No modo chat, 1 crédito por rodada e sem
escrita. O custo é por tentativa, não por tamanho do texto.

- Escritas se acumulam e entram numa rodada só. Leitura nunca carrega
  escrita: um único item de escrita transforma uma rodada de 1 crédito
  em 10.
- Rodada apenas de leitura não escreve linha no LOG. As descobertas
  ficam no ESTADO; o LOG registra mudança, não diagnóstico.
- Uma escrita por arquivo. Nunca escrever, reverter e reescrever.
- Não reler arquivo recém-gravado para conferir. A confirmação é o
  retorno da operação de escrita.
- Preferir sobrescrita integral a localizar/substituir sempre que o
  conteúdo completo estiver disponível.
- Trecho não localizado: parar e reportar. Nunca tentar variantes em
  sequência.
- Linha de LOG nunca contém valor que só existe depois da escrita.
  Contagem de linhas e hash de commit entram na rodada seguinte, em
  linha própria.
- Erro em linha de LOG não se corrige editando. Acrescenta-se uma linha
  de correção que referencia a anterior.

## 20. Exclusão e visibilidade

Exclusão pode ser lógica (campo deleted) ou física (registro apagado).
Hoje convivem as duas sem regra comum, e isso produz dois defeitos:
registro destruído sem volta e registro invisível.

- Exclusão física exige confirmação explícita que nomeia o registro a
  ser apagado. Nunca em ação de um clique.
- Unificação de registros não apaga. O perdedor passa a estado mesclado,
  preservando id, campos e vínculo com o vencedor.
- Exclusão lógica exige caminho visível de restauração. Enquanto esse
  caminho não existir, a tela que exclui avisa que a operação não tem
  volta pela interface.
- Registro excluído não é registro invisível. Toda lista que filtra
  deleted=true declara na própria tela quantos registros excluídos
  existem, com caminho para vê-los.
- O mesmo vale para cadastro incompleto: existe, aparece, está marcado.
- Nenhuma operação do sistema produz registro que exista no banco e não
  apareça em lugar nenhum.
