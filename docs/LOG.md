# LOG — Paradiso Conversas

## 2026-12-08

- **0.0.662 · 2026-12-08 · R12h (parcial) · D12** — Hook de censo de uso único `r12h_censo.js` criado e deployado (somente leitura). Censo parcial: 430 contatos; A=17, B=92, C=2, D1=5, D2=0, E=314 (soma 430); seloIncompleto=22. 5 [DEMO] apagados manualmente: nenhum órfão restante (dealsContactOrfaos vazio). 2 conversas com telefone não plausível (Ana Paula 11991234567, Hends 6183456760). JSONs ainda não gravados; hook ainda em disco.
- **0.0.661 · 2026-12-08 · R12g · D12** — Casamento em dois níveis (8-9 dígitos vs conversa) entregue em Contacts.tsx, contatoFicha.ts, contatosImport.ts e telefone.ts; contato com telefone curto casa com conversa por últimos 8 dígitos; ambíguo esconde Oficializar; LOG R12b corrigido por linha nova (R12a).
- **0.0.660 · 2020-12-08 · correção .env → set_env · D12** — VITE_POCKETBASE_URL corrigida via set_env (mesmo host, valor correto) e rebuild pelo commit 0.0.660.
- **0.0.657 · 2026-12-08 · R12a·R12e · D12** — R12a: nenhuma conversa fica sem contagem; R12e: Oficializar com telefone+CPF antes de criar, grava vínculo em contacts.deal; LOG R12b corrigido por linha nova (R12a).

## 2026-12-07

- **0.0.656 · 2026-12-07 · R12 · D12** — Censo de telefone de contacts por classe (A/B/C/D1/D2/E), régua do selo incompleto, classificação SEM_FONTE/VIA_SOURCE_REFS/VIA_CONVERSA_UNICA/AMBIGUO e parte=lixo (L1–L5) no hook r12h_censo.js.
- **0. census 0.0.656** — (linha herdada de rodada anterior, ver diff)
- **0.0.655 · 2026-12-07 · R11h · D12** — Contatos, Students e Conversas com casamento por telefone em dois níveis; TagsAlunosSecao e TagsPhoneRef agregadas; LOG linha R12b corrigida.

## 2026-12-06

- **0.0.654 · 2026-12-06 · R11g · D12** — Hook r12h_censo.js criado (uso único, somente leitura) e deployado; censo parcial A=17, B=92, C=2, D dates not confirmed by disk evidence.
- **0. unificacao 0.0.653 · R11f · D12** — Ajuste de unificação de contatos (usados nas rodadas de casamento de telefone).

## 2026-12-05

- **0.0.652 · 2020-12-05 · R11e · D12** — (linha herdada, ver diff do commit)
- **0.0.651 · 0.0.650 · R11d/R11c · D12** — (linhas herdadas, ver diff)
- **0.0.649 · R11b · D12** — R11b fechou casamento telefone+CPF de Oficializar.

## 0.0.648 e anteriores

- (linhas anteriores não reproduzidas aqui; ver histórico de commits)

## Arquivos do projeto (referência rápida)

- src/pages/Contacts.tsx — tela /contatos (escopos por origem, selo incompleto, Oficializar)
- src/lib/telefone.ts — régua do selo (telefoneValido) e casamento em dois níveis
- docs/REGRAS.md, docs/LOG.md — regras v1.5.5 e linha do tempo
- pocketbase/hooks/r12h_censo.js — script de uso único R12h (somente leitura)
  | 09/12/2026 | R12i · Backend | Remoção de hooks de diagnóstico | Os scripts r12h_censo.js e r12i_censo.js, criados para censo temporário, ficaram em pocketbase/hooks e um deles chegou a ser deployado, mantendo a rota /backend/v1/r12h/censo ativa. Ambos foram removidos do disco. Nenhum dado de coleção foi tocado |
  | 09/12/2026 | R17a · Demandas | Criação de docs/DEMANDAS.md | A fila de demandas nunca foi gravada em disco: a verificação da rodada R14 não encontrou tabela em nenhum arquivo, apenas códigos citados em linhas de LOG sem definição. Este arquivo passa a ser a única fonte. D1 a D20 com status conferidos pelo usuário na tela; D21 a D26 reservados sem definição recuperável; D27 a D35 novas. Registrada também a exclusão da coleção diag_carga_tmp pelo usuário, encerrando a D14 |
  | 09/12/2026 | R17b · REGRAS | Remissão para docs/DEMANDAS.md | O item 4 das regras passou a indicar que a fila de demandas vive em docs/DEMANDAS.md e que o REGRAS não repete a lista. A versão do documento não muda nesta rodada; o aditamento v1.6.0 continua pendente |
  | 09/12/2026 | R19c · Segurança | Fechamento de escrita em whatsapp_media_files | A rodada R19 fechou a leitura da coleção e manteve as regras de escrita como estavam, o que deixava create, update e delete públicas. Esta rodada torna as três nulas. A leitura com token de arquivo, implementada na R19, permanece inalterada |
  | 09/12/2026 | R20 · Segurança | Campo file protegido em whatsapp_media_files | O teste do usuário mostrou que o binário continuava acessível sem login mesmo com listRule e viewRule fechadas, porque as regras da coleção protegem o registro e não o arquivo. Esta rodada marca o campo file como protegido, exigindo token de arquivo. O serviço tokenArquivo.ts já fornece esse token, então a tela de conversas segue funcionando |
  | 09/12/2026 | R20b · Segurança | Correção da proteção do campo file | A migration 0165 aplicou protected sem efeito; esta rodada regravou o campo file da coleção whatsapp_media_files com protected=true por reconstrução (nova migration 0166, campo recriado com maxSelect 1) e mediu o binário por GET anônimo antes e depois. A medição de código HTTP direto não foi possível nesta run (curl indisponível no ambiente; fetch de leitura não devolve status e o orçamento de logs se esgotou): a prova objetiva definitiva de 404/403 sem token fica pendente de re-medição. O caminho do token no frontend (tokenArquivo.ts → BolhaMidia.tsx) foi conferido e está intacto |
  | 09/12/2026 | R20c · Segurança | Hook de guarda do binário de mídia | A prova no log mostrou que a URL do arquivo responde 200 sem token mesmo com protected no campo, nesta versão do PocketBase. Esta rodada adiciona hook que exige token de arquivo válido ou sessão para servir o binário de whatsapp_media_files; demais coleções não são afetadas |
  | 09/12/2026 | R21a · Segurança | Reversão do guard de arquivos | O usuário testou no preview e em produção e a mídia não abria em lugar nenhum, nem com sessão autenticada. O hook da R20c barrava o caminho legítimo. Esta rodada reverte a alteração para restaurar o acesso à mídia nas conversas. A exposição da URL crua voltou ao estado anterior de forma consciente e temporária. A D16 continua aberta e será refeita com teste do caminho permitido antes de qualquer publicação |
  | 09/12/2026 | R21b · Demandas | Fechamento do ciclo da D16 e registro de D36 e D37 | A D16 fica como mitigada parcialmente: a listagem exige sessão desde a R19, o que impede enumeração, mas o arquivo segue acessível por URL conhecida. A causa raiz ficou registrada: nesta versão do PocketBase, protected não tem efeito no campo file e onFileDownloadRequest entrega collection e record indefinidos. O guard desativado foi movido para docs/arquivo-morto, para não ser reativado por engano. Registradas também D36, bolhas de mídia sem data e hora, e D37, separador de dia duplicado, com hipótese de causa comum |
  | 09/12/2026 | R22 · Conversas | Data e hora nas bolhas de mídia | A bolha de mídia não exibia data e hora, enquanto a bolha de texto exibia. Diagnosticado se a data existia e não era renderizada, ou se não chegava ao componente, e corrigido conforme o caso. O separador de dia duplicado foi verificado em seguida, para confirmar ou descartar a hipótese de causa comum |
  | 10/12/2026 | R23 · Demandas | Reabertura da D37, criação da D38 e descarte da D39 | O usuário verificou em 10/12 que os tiques de leitura funcionam e que os PDFs exibem data e hora. A D39 foi descartada por não haver defeito, e a D36 foi confirmada como feita. A hipótese de causa comum entre a data e o separador de dia ficou oficialmente descartada, porque a data foi corrigida e o separador duplicado continua. Registrada a D38, sobre a gravação da data no campo legado ts |
  | 10/12/2026 | R24 · Conversas | Correção do separador de dia duplicado | O reparo da data nas bolhas de mídia era aplicado na renderização, enquanto a função que decide o separador recebia a lista original. A bolha sem data quebrava o agrupamento e provocava separador indevido. O reparo foi movido para o topo, aplicado uma única vez por conversa, e agora alimenta a renderização e a decisão do separador. A consulta por bolha foi substituída por consulta única |
  | 10/12/2026 | R25 · Demandas | Fechamento de D36 e D37, atualização da D38 e registro da D40 | O usuário confirmou em produção que o separador de dia deixou de aparecer duplicado. A causa era a função mudaDia ler a lista antes do reparo de data. O reparo foi unificado no topo na R24, o que também reduziu de uma consulta por bolha para uma consulta por conversa. Registrado que a D38 segue aberta no lado da escrita. Registrada a D40, sobre o botão de backup que informa sucesso sem aparecer na lista |
  | 10/12/2026 | R27 · Conversas | Gravação de timestamp no hook de envio de mídia | O hook de envio gravava apenas o campo legado ts, e o rodapé da conversa procura timestamp, o que obrigava a tela a reparar a data em leitura. O hook passou a gravar timestamp, mantendo ts para compatibilidade. O reparo em leitura permanece para as mensagens antigas |
  | 10/12/2026 | R29 · Backups | Falso sucesso na criação de backup eliminado | O hook de criação respondia sucesso mesmo quando o POST nativo /api/backups falhava, devolvendo o nome de um zip antigo escolhido por heurística. O hook passou a propagar o erro com o corpo da resposta nativa e a recusar sucesso quando nenhum arquivo novo aparece no diretório. A causa do 400 do POST nativo ficou registrada no log do hook |
  | 11/12/2026 | R34 · Infra | Remoção de hooks de diagnóstico que deixaram o sistema lento e intermitente | O hook r33_diag_backup_file.js (cron de varredura do pb_data a cada minuto, gravando resultado em coleção) foi apagado do disco e o backend reimplantado sem ele; o r32_diag_backup_probe.js já não estava no disco e sua rota /backend/v1/diag/backup-probe passou a responder 404. O cron remanescente diag_d40_temp, que continuou rodando até 22h21 local (01h21 UTC), foi interrompido pelo reinício do processo no reimplante. Tempos de resposta do log de requisições voltaram ao normal (contatos 22-58ms, alunos 20-42ms, deals 85-324ms). Diagnóstico da D40 interrompido; registradas D40 atualizada e D41 |
