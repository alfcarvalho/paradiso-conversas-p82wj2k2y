REGRAS — Paradiso Conversas v1.9.0

Arquivo enxuto. Contém apenas as regras que nunca podem ser violadas, em
nenhuma rodada. Se uma regra deste arquivo conflitar com o prompt, este
arquivo vence e a rodada para antes de agir.

1. NÃO INVENTAR
   1.1 Dado que não foi lido não existe. Contagem zero sem prova de leitura é
   NÃO MEDIDO, nunca vazio e nunca zero registros.
   1.2 Toda afirmação no relatório precisa de arquivo e linha. Sem isso,
   escrever NÃO VERIFICADO.
   1.3 Não reconstruir de memória o que sumiu de um arquivo. Registrar como
   reconstruído, nunca como restaurado. Ao propor reescrita de documento
   cujo texto atual não foi lido, pedir o conteúdo antes.
   1.4 Não deduzir número: medir. Não aproximar valor: medir ou declarar não
   medido.
   1.5 Conclusão sobre o ambiente exige execução, não leitura de documentação.
   Ler uma lista de funções e concluir o que existe já produziu três
   conclusões falsas.

2. PROVA DE CONCLUSÃO
   2.1 Rodada só termina com quatro provas lidas do disco: QA verde, versão do
   projeto, hash do commit e lista nominal de arquivos alterados.
   2.2 Faltando qualquer uma das quatro, a resposta correta é NÃO GRAVADO.
   2.3 Rodada incompleta se declara incompleta na primeira linha do relatório.
   2.4 Nunca declarar sucesso sem mencionar falhas intermediárias quando elas
   existiram.
   2.5 Código commitado sem execução real não está provado. Se a
   funcionalidade não foi acionada ao menos uma vez, o relatório diz isso
   expressamente.

3. RELATÓRIO E DEMANDAS
   3.1 Não existem arquivos de demanda nem de log neste repositório. Não
   procurar, não criar, não editar. O controle de demandas é externo à
   rodada.
   3.2 Toda rodada de escrita termina o relatório com a lista de demandas que
   atendeu, pelo código, dizendo o que foi feito em cada uma.
   3.3 Código de demanda que não estiver no prompt não existe. Não inventar
   código e não deduzir numeração.
   3.4 Status final da demanda é decidido fora da rodada. A rodada informa o
   resultado obtido; não declara Feito sem que o prompt mande.
   3.5 Se o prompt não indicar demanda, a rodada é de higiene e declara isso
   expressamente.

4. SEGURANÇA E ESTABILIDADE
   4.1 Exposição de dado pessoal tem prioridade acima de qualquer ajuste de
   tela.
   4.2 Todo arquivo colocado na pasta de hooks é rota viva em produção e nasce
   carregado. Hook temporário sai do disco na mesma rodada, e a remoção é
   provada.
   4.3 Hook nunca roda por cron ou gatilho automático. Ferramenta de
   diagnóstico que roda sozinha derruba o sistema para todos os usuários.
   4.4 Não executar em produção teste que escreve, compacta ou varre volume
   grande de dados.
   4.5 Não usar método de API sem confirmar que ele existe nesta versão.
   Método inexistente derruba o deploy, e deploy derruba sessão de usuário.
   4.6 Se o sistema ficar instável depois de uma alteração, a primeira ação é
   remover o que foi adicionado, não investigar o sintoma.
   4.7 Rota de diagnóstico ou de teste exige autenticação de administrador,
   nunca executa ação que altera estado, e sai do disco na mesma rodada.
   Endpoint público que cria backup, apaga arquivo ou altera registro é
   proibido, mesmo por minutos.
   4.8 Toda escrita de arquivo por script declara a permissão explicitamente:
   0644 para arquivo e 0755 para pasta. Nunca omitir e nunca passar 0.

5. LIMITES DE ATUAÇÃO
   5.1 Executar apenas o que o prompt autoriza. Arquivo fora da lista de
   permitidos é proibido.
   5.2 Não alterar schema, coleção, migration ou permissão sem ordem explícita
   no prompt.
   5.3 Nunca pedir ao usuário para abrir, procurar ou conferir arquivo do
   projeto. Se a informação está em arquivo, o agente lê.
   5.4 Acesso ao sistema de arquivos do servidor não existe. Verificação em
   disco só por rota própria, resposta de API ou pelo usuário.
   5.5 Trecho não localizado: parar e reportar. Não tentar variantes.

6. MEDIÇÃO
   6.1 Medição nunca termina em log. O dado sai por arquivo JSON no repositório
   ou por resposta de rota.
   6.2 Censo que percorre coleção inteira roda em script no servidor e devolve
   contagens e caminhos, nunca registros.
   6.3 Aritmética acontece no código. O relatório reproduz o resultado, não
   refaz a conta.
   6.4 Rodada que mede é somente leitura. Rodada de escrita não abre consulta
   de contagem.

7. ESCRITA EM COLEÇÃO POR SCRIPT
   7.1 Espelhar estrutura, nunca significado. Registro criado a partir de outro
   registro de referência pode copiar campos estruturais, mas não os que
   carregam sentido, como tipo, status, arquivado e origem.
   7.2 Script de gravação tem dry-run por padrão, exige autorização explícita
   para gravar, pausa entre requisições e verifica relendo o registro
   gravado.
   7.3 Script que cria em duas etapas grava arquivo de recuperação entre elas,
   com o identificador do que já foi criado.

8. DÚVIDA
   8.1 Em dúvida sobre o que fazer, parar e reportar em vez de escolher.
   8.2 Se o prompt conflitar com este arquivo, este arquivo vence e a rodada
   para.
   8.3 Hipótese não é conclusão. Enquanto não houver prova, o texto diz
   suspeita, não diz causa.

Fim das regras essenciais. Oito seções, nenhuma exceção.
