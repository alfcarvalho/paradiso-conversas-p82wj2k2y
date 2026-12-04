# REGRAS — CRM de Matrículas (regras de ouro)

Versão 1.2 — 04/12/2026 (R3f: turmas por ano letivo, regras 13 a 15).

Regras vigentes do projeto. Qualquer run nova começa lendo este arquivo.

## 1. Bases canônicas

- O sistema vive de **contatos, alunos e conversas** (contacts, students, conversas).
- **/familias redireciona para /alunos**. Não existe tela de funil no sistema.
- **Deals/CRM em standby**: não desenvolver funil, pipeline, negócios nem follow-ups.
  As telas /painel, /pipeline, /negocios e /followups foram removidas de vez
  (24/11/2026) e não voltam.

## 2. Students — 1 registro por pessoa

- Uma pessoa = **um registro** em students, sempre.
- Tags são **só admin** (não saem de carga automática sem aprovação).
- Busca **sem acento é permanente** (normalizarTexto / compararNome em src/lib/texto.ts).

## 3. Datas de nascimento

- **PROIBIDO cruzar/casar datas de nascimento por nome** (risco de data errada — caso Paula).
- Nunca casar registros por data de nascimento; **telefone é a chave de fallback**
  (chaveTelefone / chavesCasam em src/lib/telefone.ts).
- Datas entram **só por carga específica** enviada pelo usuário.

## 4. Tags

- Tags são de **pessoas** (contatos/alunos), nunca de conversa.
- **Conversas apenas EXIBEM** as tags do contato — nunca gravam tags novas.
- Ficha de contato mantém o **espelho rotulado das tags dos filhos** ("Tags dos
  alunos", opção B), e toda tag exibida na ficha aparece também na conversa.
- Tags automáticas: **desligadas, só 2 exceções** — não reativar nenhuma outra.

## 5. Intocáveis

Não mexer sem aprovação explícita do usuário:

- dedup de contatos, familia_relacoes (exceto o espelho de tags),
- crons funcionais (acompanhamento_visitas, automation_followups,
  automation_reengajamento), pausas, bot, agente de IA,
- bases de conhecimento, tags automáticas (exceto as 2 exceções),
- enrollments, permissões, demais telas/coleções.

## 6. Cargas de planilhas

- Carga é **rota sob demanda** (ex.: /backend/v1/recarga-matriculas), **NUNCA cron**.
- Hooks/arquivos temporários (`*_temp.js`) devem ser **APAGADOS ao fim da run** —
  nunca acumular; o histórico de commit preserva o conteúdo.

## 7. Backend / PocketBase (JSVM)

- **Migrations**: nunca editar migration já aplicada — criar uma **corretiva nova**.
- `dbx` Query: `.all()` **exige slice** (`.all(20)`), sem argumento lança erro.
- Migrations JSVM usam `findRecordsByFilter` (não SQL cru).
- Filtro relacional com `!=''` em findRecordsByFilter **lança erro**.
- **Sem spread de objeto** (`{...a, ...b}`) no JSVM — usar `Object.assign`.
- Filtro relacional de lista (`parents ?=`, `=`) não casa em leitura na API —
  espelhos de tags fazem query única e casam em memória.
- **A corretiva resolve na origem.** Se precisou de uma migration de `prova`
  para confirmar, a corretiva estava incompleta — não criar prova/prova2.

## 8. Contatos

- 1 registro por pessoa em contacts, nome canônico único, 1+ telefones.
- Normalização de telefone ignora o 9 e prefixos; WhatsApp prevalece para
  conversas não mescladas; nome do CRM prevalece no merge do frontend.
- Emails: family_email no student (canônico), contato nunca é apagado por dedup
  sem revisão (tela /contatos/revisao).

## 9. Ajustes manuais

- Inserção manual de aluno, responsável ou matrícula é **ajuste de migração**
  decidido pela escola, **não via operacional**.
- Enquanto não existir tela de matrícula, **toda matrícula nova passa pelo
  desenvolvedor**.

## 10. Tela de matrícula

- O sistema ainda **não tem tela** para a secretaria registrar matrícula;
  escopo futuro, fora desta migração.

## 11. Rodadas

- **Toda rodada começa lendo docs/REGRAS.md** e o relatório declara a leitura.

## 13. Turma é oferta do ano letivo

- Turma é oferta do ano letivo. Cada ano tem seu próprio conjunto de turmas e nenhuma turma é compartilhada entre anos. A letra é sequencial por série dentro do ano, na ordem de criação daquele ano, sem continuidade entre anos. Série é permanente. Turno é sempre matutino ou vespertino.

## 14. Matrícula aponta para turma do próprio ano

- Toda matrícula aponta para a turma do próprio ano letivo. Matrícula de 2027 nunca aponta para turma de 2026.

## 15. Nome da turma e exibição

- O campo name da turma guarda apenas a letra. A exibição é por extenso, no formato Série Letra - Turno. Abreviações, se necessárias, são decisão de tela, não do dado.
