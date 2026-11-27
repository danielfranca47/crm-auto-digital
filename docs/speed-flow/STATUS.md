# STATUS · CRM Auto Digital · missão MVP (método Speed Flow)

Só a sessão orquestradora escreve neste ficheiro. Contexto e regras: [RETOMADA.md](RETOMADA.md).

## Ciclos

Um ciclo = uma sessão = uma entrega verificável. Estados: `por abrir` · `em curso` · `a verificar` ·
`concluído` · `à espera do utilizador`.

| # | Ciclo | Ramo | Estado | Sessão | Notas |
|---|---|---|---|---|---|
| 0 | Gaps, testes dos 3 agentes, decisão 01, plano | `claude/intelligent-bell-270199` | concluído 27/11 | orquestradora | plano aprovado |
| 1 | B1 fase 3: nada automático sai para quem pediu para parar + verificar lembretes | `feat/opt-out-e-avisos` | concluído 27/11 | `local_67335b5e-a64c-4937-91ca-8844b73fcfcd` | `dec7f3b`; testes repetidos pela orquestradora: CRM 336, executor 557 (2 falhas antigas). Sessão ainda a confirmar o número de destino (só leitura) |
| 2 | A: validar no ecrã e contar em produção | `fix/dossie-antecedencia` | em curso | `local_c7460476-5e05-4887-a127-4800ee781d21` | aberto 27/11, em paralelo ao 1 (ramos diferentes) |
| 3 | B1 fase 4: ecrã (avisos, reativar, cartão, aviso do Resumo) | `feat/opt-out-e-avisos` | à espera do utilizador | cartão `task_3438384a` | a app não deixa arrancar a partir de um aviso automático |
| 4 | B1 fase 5, validação, graduação e publicação | `feat/opt-out-e-avisos` | por abrir | - | publicar pede "sim" |
| 5 | B2: transferência para humano (plano próprio) | `fix/travoes-handoff` | por abrir | - | depois do 4 e das 3 implementações de agenda |
| 6 | C: texto por preencher (plano próprio) | `fix/marcador-abertura` | por abrir | - | por último |
| 7 | AI Profile + Fluxo de Venda: analisar e planear | - | por abrir | - | entregável da semana |
| 8 | Blocos 2 e 3 do MVP: verdade e conversa natural | - | por abrir | - | análise fundamentada + consultor |
| 9 | Documentos contra o código (77 por verificar) | - | por abrir | - | só leitura |
| 10 | Lembretes de marcação nunca são enviados (gap novo, fora do plano) | por decidir | por abrir | - | confirmado no código e em produção (2 de 2). Prova em `feat-opt-out-e-avisos.md`. Falta o número de destino; depois o consultor decide a prioridade e entra na planilha |

## Guardado até o utilizador autorizar

Não se volta a perguntar a cada relatório (pedido de 27/11); o resto avança sem confirmação.

| Fica por fazer | Porquê espera |
|---|---|
| Publicar as skills com commits locais | vai para o ramo principal e para o GitHub |
| Publicar A e B1, depois de validadas (em B1, CRM e executor juntos) | muda produção, envios e base de dados |
| Corrigir os valores de antecedência do dossiê já gravados | altera dados |
