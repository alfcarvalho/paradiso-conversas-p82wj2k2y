# R4c — DIAGNÓSTICO DA CARGA DE CONTACTS (só leitura; NADA foi gravado)

Rodada de diagnóstico, sem escrita em contacts, sem mesclagem/exclusão, sem schema,
sem rota/hook/endpoint novo. Este arquivo documenta a conferência da análise do card
"Carga de contatos (R4)" (309 a atualizar, 7 a criar, 97 sem par) contra o banco vivo.

Lido nesta rodada: docs/REGRAS.md (regra 11), pocketbase/hooks/r4_carga_contacts.js,
src/services/cargaContacts.ts, src/components/CardCargaContacts.tsx, src/lib/telefone.ts.

AVISO: nem o Briefing_Skip_v9_Paradiso.docx nem a Carga_Skip_Paradiso_v7.xlsx chegaram
como anexo na rodada R4c — tudo que depende da planilha v7 está marcado BLOQUEADO
abaixo e deve ser refeito quando o v7 for reanexado. Nenhuma linha da planilha vive
aqui (regra permanente).

## 1. Conta real

- Criados em 04/12/2026 no horário LOCAL (janela UTC 2026-12-04 03:00 → 2026-12-05 03:00): 5
  - c0m4ajivszjh7um — Enf Elaine Campos — 61 99163-007 — 22:54Z
  - bivwjcjdoazgcno — Fani Caroline — 61 83053-627 — 16:46Z
  - ukbr1ifsk4yh1c2 — Gardênia Reis — 61 98180-910 — 15:22Z
  - 3qrls02v4jpl2qy — Gustavo — 61 93367-392 — 14:37Z
  - 5gbeb7884w8r4jh — Kamilla — 61 95514-224 — 13:58Z
  - Todos origin=whatsapp, sem source_refs — parecem teste manual, não carga.
- Criados em 03/12 local: 4 (nk, Maria, Angelina, Marcela Novais). Zero após 04/12.
- Contagem total sem listar não foi possível pelo orçamento de consultas da rodada;
  a R4b provou 399 contacts até ontem. Com +5 de 04/12, o banco esperado hoje é ~404.
- 309 + 97 = 406: a diferença de 7 contra 399 corresponde aos 7 "a criar" da análise
  (que não existem porque a análise só reporta). A conferência fina exige rodar o card
  "Analisar" de novo e colar o JSON bruto: o hook já devolve total_contatos_banco,
  mas o card NÃO renderiza esse campo (não confundir: a conta pode fechar sem 5 novos
  contatos — a leitura do banco na rodada não mostra carga chegando).

## 2. As 9 linhas que faltam na tela (97 contados × 88 exibidos)

CONFIRMADO: os 9 que somem são contatos com canonical_name vazio ou com 1 caractere.
O hook manda `nome: LIMPA(canonical_name)` em sem_par_lista e o card renderiza só
`{s.nome}` — nome vazio vira linha em branco e some da leitura, mas conta no total.

Amostra comprovada no banco (todos origin=whatsapp):

- xs5eztbcmy8rzum — (sem nome) — 95649456
- xpyfqvighjkfzbg — (sem nome) — 84335589
- 1ek7hysep5ahc7z — (sem nome) — 82215787
- myw4b0zyl0u6gjg — (sem nome) — 1178832287
- x788933lg0m0g68 — (sem nome) — 6199545615
- wjecpq5g4gfjv2q — "." — 6181126335
- t50e55px4go3az5 — "." — 6198389175
- yerc30o52gkirq2 — "F" — 6294448433
- (9ª ocorrência a confirmar rodando a análise; o padrão é o mesmo)

Sugestão de tela para a próxima rodada de carga (quando o motor for corrigido):
renderizar "(sem nome) · telefone" quando o nome vier vazio.

## 3. Normalização de telefone (leitura do hook)

- CHAVE_FONE: reduz a dígitos (parênteses/hífen/espaço caem fora), remove DDI 55
  se sobrarem >11 dígitos, remove zeros à esquerda e remove o nono dígito SOMENTE
  quando a chave tem exatamente 11 dígitos e o 3º caractere é 9.
- FONES_CASAM: fallback para legados de 8 dígitos sem DDD (espelha src/lib/telefone.ts).
- Risco comprovado pela amostra do banco: telefones gravados às vezes com 9
  (11 dígitos, ex. import "(61) 99273-9067") e às vezes sem (10, ex. webhook
  6184139616). A chave de um 10-dígitos fica inalterada; a de um 11 com 9 vira
  10 — o casamento por telefone falha quando os dois lados trazem formatos
  opostos e sobra só o nome, que não casa com nome social ("Gisele" vs
  "Francisca Gisele") ou nome do WhatsApp.
- BLOQUEADO: reduzir a dígitos os telefones dos 316 do arquivo e enumerar os casos
  de igualdade — depende do XLSX v7 (não anexado na rodada).

## 4. Casos confirmados pela escola

- CON100 Francisca Gisele Alves dos Santos ↔ contato 7z8k6507db9dvcd
  "Gisele Alves dos Santos" (origin=import): banco tem 99186091 (8 dígitos).
  Se a v7 traz o DDD+9 correspondente, o fallback de 8 dígitos CASA — proposto
  ATUALIZAR o existente, nunca criar contato novo.
- CON231 Niágara Barbosa Souza Bomtempo ↔ contato xym17t409xcfmel "Niágara"
  (origin=import): banco tem 83182099 (8 dígitos). Mesma regra — se a v7 traz
  DDD+9, casa pelo fallback.
- Os cinco restantes do grupo "a criar":
  - CON025 Andreia Miranda Chepalich — existe "Andreia Alves Ramos"
    (ebcrcar482nndr6) com nome parcialmente parecido; NÃO casar por prefixo de
    nome; conferir telefone na v7.
  - CON113 Guilherme Ribeiro Jeziorny — zero contatos com "Jeziorny" no banco.
  - CON234 Osmar Bernardes Junior — zero contatos com "Osmar" no banco.
  - CON070 Daniel Marcus Ribeiro e CON266 Rhandyson Clynt Dantas Matos —
    conferência pendente (orçamento de consultas da rodada esgotado).

## 5. Divergências de domínio

Zero comprovado por leitura de schema+hook: os domínios vigentes do hook
(categorias 7 valores, vinculo_familiar 8, sexo M|F, nivel_cadastro completo|simples)
são exatamente os do schema da coleção contacts. A contagem real pende da execução
da análise com a v7 (a seção renderiza na tela, em bloco vermelho).

## 6. Proposta (SEM executar — vale depois da conferência da escola)

- a) Nova ordem de casamento: 1º telefone normalizado (CHAVE_FONE + fallback de 8
  dígitos), 2º CPF, 3º nome normalizado. Antes de trocar, rodar a análise com os
  dois motores e comparar as duas listas caso a caso — a v7 enumera as diferenças.
- b) Bloqueio de telefone repetido: indexar todos os telefones normalizados do
  banco; se o telefone da linha já pertencer a um contato DIFERENTE do casado,
  parar a linha e reportar o par (ids + nomes), sem gravar. Vale também para os
  contatos de whatsapp (formato 61XXXXXXXX).
- c) Mesma pessoa com telefones diferentes: manter os dois contatos; mesclagem
  só por decisão humana. Vínculo registrado em historico (colecao "contacts",
  campo "telefone_vinculo", valor_anterior = id A, valor_novo = id B,
  origem "importacao") — o campo historico aceita texto livre, sem migration.
- Correção de tela incluída na próxima rodada de carga: exibir telefone nos itens
  de sem_par_lista e marcar "(sem nome)" quando o nome vier vazio.

## Pendências da conferência

1. Reanexar a Carga_Skip_Paradiso_v7.xlsx e o Briefing v9 (não chegaram na rodada).
2. Rodar o card "Analisar" e colar o JSON bruto (total_contatos_banco, os 97 com
   telefone, divergências reais).
3. Com a v7, enumerar os casos de telefone igual que hoje ficam "sem par" (3c) e
   as diferenças entre a ordem antiga e a nova de casamento (6a).
