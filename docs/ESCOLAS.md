# ESCOLAS — referência de séries e turmas por ano letivo

Material de consulta para rodadas futuras (atualizado na R3f, 04/12/2026).
Modelo aprovado pela escola: cada ano letivo tem seu próprio conjunto de turmas.
Nenhuma turma é compartilhada entre anos. Turma = ano letivo + série + letra + turno.
O campo `name` guarda apenas a letra. A exibição é "Série Letra - Turno".

Team de todas as classes e séries: `3oa9s5vp8qv4wsu`.

## Séries (school_grades) — 9 registros

| order | id              | name (aprovado)       | segmento      | capacidade |
| ----- | --------------- | --------------------- | ------------- | ---------- |
| 1     | j2oaubp6a0ubh5y | Infantil I            | Infantil      | 16         |
| 2     | uu2e3htawrceun2 | Infantil II           | Infantil      | 16         |
| 3     | 91ot93bll4ig32b | Infantil III          | Infantil      | 16         |
| 4     | 72xbukl6g5pe5s7 | Infantil IV           | Infantil      | 16         |
| 5     | wld18zx8wcdkp4m | Infantil V            | Infantil      | 18         |
| 6     | qu0olbzvwi8kolp | 1º ano do Fundamental | Fundamental 1 | 22         |
| 7     | kwgb64n6a6hymck | 2º ano do Fundamental | Fundamental 1 | 22         |
| 8     | anlo2y9e1b8f7k3 | 3º ano do Fundamental | Fundamental 1 | 22         |
| 9     | kft59ex2soxcqe7 | Contraturno           | Infantil      | 22         |

## Ano letivo 2026 — 16 turmas

| id              | série                 | letra | turno      | rótulo                               |
| --------------- | --------------------- | ----- | ---------- | ------------------------------------ |
| s1ah986kb1ylapz | Infantil I            | A     | matutino   | Infantil I A - Matutino              |
| 8o5uo8uh4t11uu8 | Infantil II           | A     | matutino   | Infantil II A - Matutino             |
| bioh9xnnaurrbqt | Infantil II           | B     | vespertino | Infantil II B - Vespertino           |
| 6dl8kxxb2s1b7h3 | Infantil II           | C     | vespertino | Infantil II C - Vespertino           |
| w4ygdtz0eow559m | Infantil III          | A     | matutino   | Infantil III A - Matutino            |
| qvv6vf3lmmci9cc | Infantil III          | B     | matutino   | Infantil III B - Matutino            |
| 9ueg5pxq2aq1aux | Infantil III          | C     | vespertino | Infantil III C - Vespertino          |
| ijx3la1anll78i7 | Infantil IV           | A     | matutino   | Infantil IV A - Matutino             |
| rub52chtq16j990 | Infantil IV           | B     | matutino   | Infantil IV B - Matutino             |
| pxthu3vb6ba2a8e | Infantil IV           | C     | vespertino | Infantil IV C - Vespertino           |
| mm0swg52wn454h5 | Infantil V            | A     | matutino   | Infantil V A - Matutino              |
| 3wgbzbnmvepatyi | Infantil V            | B     | vespertino | Infantil V B - Vespertino            |
| j50a50kvggpnmcw | 1º ano do Fundamental | A     | matutino   | 1º ano do Fundamental A - Matutino   |
| wvo9cttyz600iac | 1º ano do Fundamental | B     | vespertino | 1º ano do Fundamental B - Vespertino |
| hx11lq9yjf1qyer | 2º ano do Fundamental | A     | matutino   | 2º ano do Fundamental A - Matutino   |
| o6zcxg321ts9i3x | Contraturno           | A     | vespertino | Contraturno A - Vespertino           |

## Ano letivo 2027 — 16 turmas

| id              | série                 | letra | turno      | rótulo                               |
| --------------- | --------------------- | ----- | ---------- | ------------------------------------ |
| zjuqj0wapz31c1y | Infantil I            | A     | vespertino | Infantil I A - Vespertino            |
| r3f27i2am000001 | Infantil II           | A     | matutino   | Infantil II A - Matutino             |
| r3f27i2bv000002 | Infantil II           | B     | vespertino | Infantil II B - Vespertino           |
| r3f27i3am000003 | Infantil III          | A     | matutino   | Infantil III A - Matutino            |
| r3f27i3bm000004 | Infantil III          | B     | matutino   | Infantil III B - Matutino            |
| r3f27i3cv000005 | Infantil III          | C     | vespertino | Infantil III C - Vespertino          |
| r3f27i3dv000006 | Infantil III          | D     | vespertino | Infantil III D - Vespertino          |
| r3f27i4am000007 | Infantil IV           | A     | matutino   | Infantil IV A - Matutino             |
| r3f27i4bm000008 | Infantil IV           | B     | matutino   | Infantil IV B - Matutino             |
| r3f27i4cv000009 | Infantil IV           | C     | vespertino | Infantil IV C - Vespertino           |
| r3f27i5am000010 | Infantil V            | A     | matutino   | Infantil V A - Matutino              |
| r3f27i5bv000011 | Infantil V            | B     | vespertino | Infantil V B - Vespertino            |
| r3f27f1am000012 | 1º ano do Fundamental | A     | matutino   | 1º ano do Fundamental A - Matutino   |
| r3f27f1bv000013 | 1º ano do Fundamental | B     | vespertino | 1º ano do Fundamental B - Vespertino |
| f45mg6ngbohdcf0 | 2º ano do Fundamental | A     | vespertino | 2º ano do Fundamental A - Vespertino |
| idzd7c3d8dmnr2r | 3º ano do Fundamental | A     | matutino   | 3º ano do Fundamental A - Matutino   |

Observação: as 13 turmas de 2027 criadas na R3f têm ids explícitos `r3f27...` e capacidade
copiada da turma de 2026 da mesma série (Infantil II 16, Infantil III 16, Infantil IV 16,
Infantil V 18, 1º ano 22). Infantil III D e Infantil IV C seguem a capacidade da série.

## Matrículas canceladas de 2027 re-apontadas na R3f

| aluno (matrícula)               | turma nova (2027)                          |
| ------------------------------- | ------------------------------------------ |
| Isabela (75fvpty25rmo7f3)       | r3f27i5am000010 (Infantil V A - Matutino)  |
| Marcos (k18fchl0zihmk5c)        | r3f27i4am000007 (Infantil IV A - Matutino) |
| Maria Heloisa (m2h7w5v950pnp80) | r3f27i2am000001 (Infantil II A - Matutino) |

A turma anterior de cada uma está registrada no `historico` (coleção enrollments, campo turma).
