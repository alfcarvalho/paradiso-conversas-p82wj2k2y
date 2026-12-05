# R4d — Casamento por telefone e fecho da conta (2026-12-05)

Leio `docs/REGRAS.md` no início de toda rodada e o relatório declara a leitura (regra 11).

## O que mudou nesta rodada (nada gravado)

1. **Regra nova de telefone (decisão da escola):** a comparação agora é pelo
   **número assinante** — reduz a dígitos, descarta DDI 55 e nono dígito quando
   existirem, e compara os **ÚLTIMOS 8 DÍGITOS** dos dois lados (arquivo e
   banco), de forma simétrica. A chave antiga era assimétrica: banco com 10
   dígitos e arquivo com 11 não convergia e o contato virava "novo".
2. **CPF continua a primeira chave; telefone a segunda; nome normalizado a
   última.**
3. **Colisões (bloqueante):** duas linhas do arquivo casando com o MESMO
   contato do banco → reportado em `colisoes`, a segunda linha é parada, e a
   rodada fica marcada `bloqueante: true` (a segunda escrita apagaria a
   primeira).
4. **Bloqueio de telefone repetido:** antes de criar, se o telefone normalizado
   da linha já existir em um contato do banco DIFERENTE do casado, a linha é
   parada e reportada em `bloqueios` (duas pessoas com o mesmo telefone é erro
   de dado). Também bloqueia DUAS LINHAS do arquivo com o mesmo telefone
   normalizado.
5. **Casos confirmados pela escola:**
   - **CON100** Francisca Gisele Alves dos Santos = contato `7z8k6507db9dvcd`
     "Gisele Alves dos Santos" (nome social) — casa por telefone (banco grava
     `99186091`; arquivo `(61) 99186-090?`) e ATUALIZA, nunca cria. O nome do
     contato recebe o nome COMPLETO do arquivo e o nome curto vai para o
     `historico` (campo `canonical_name`).
   - **CON231** Niágara Barbosa Souza Bomtempo = contato `xym17t409xcfmel`
     "Niágara" — mesmo tratamento (banco grava `83182099`).
   - Se o telefone do arquivo NÃO coincidir com o do banco em algum dos dois, a
     linha é PARADA e reportada em `casos_escola` com status `bloqueado` —
     divergência de telefone precisa de decisão, não de criação.
6. **Campos escritos, exatamente estes:** categorias, vinculo_familiar, cpf,
   email, email_2, sexo, nivel_cadastro, notes, canonical_name (SÓ nos dois
   casos escola, para o nome completo). familia_fundadora e faixa_fundadora
   NÃO são escritos nesta rodada (ficam para a R6). Um registro por campo
   alterado no `historico`, origem "R4 carga v7".
7. **total_contatos_banco** agora faz parte do relatório do card, pelo mesmo
   caminho que o card usa (o hook lê contacts do banco na hora da análise).

## Provas tiradas do banco (db_query, rodada de diagnóstico)

- Total de contatos criados em 04/12 pelo módulo de conversas: **5**, exatamente
  os 5 nominais que a R4c provou: Kamilla (5gbeb7884w8r4jh), Gustavo
  (3qrls02v4jpl2qy), Gardênia Reis (ukbr1ifsk4yh1c2), Fani Caroline
  (bivwjcjdoazgcno), Enf Elaine Campos (c0m4ajivszjh7um). Isso explica o
  399 + 5 = 404 da última análise (406 − 2 casos escola que passam a casar
  agora: CON100 e CON231 eram contados como "sem par" na regra antiga).
- "Gisele Alves dos Santos": id 7z8k6507db9dvcd, phones `["99186091"]` (8
  dígitos no banco, sem DDD) — com a chave antiga nunca casaria com o arquivo;
  com a chave dos 8 últimos dígitos casa.
- "Niágara": id xym17t409xcfmel, phones `["83182099"]` — idem.
- CON070 Daniel Marcus Ribeiro e CON266 Rhandyson Clynt Dantas Matos: NÃO
  existe contato com nome correspondente no banco (busca por vários trechos do
  nome, 0 linhas) — pendência herdada da R4c, reaberta aqui como divergência.

## Pendências

- A análise final roda com sessão admin no card "Carga de contatos (R4)" em
  `/configurações` (botão **Analisar**), com o XLSX v7 anexado — o relatório
  JSON completo (total_contatos_banco, atualizar, criar, sem par, colisões,
  bloqueios, regra_nova, casos_escola) sai do card; nada é gravado.
- Colisões e bloqueios que a análise apontar voltam ao desenvolvedor antes de
  qualquer execução (nunca acomodar).
