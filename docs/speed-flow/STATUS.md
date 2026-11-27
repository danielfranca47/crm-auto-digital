# STATUS · CRM Auto Digital · missão MVP (método Speed Flow)

Só a sessão orquestradora escreve neste ficheiro. Contexto e regras: [RETOMADA.md](RETOMADA.md).

## Ciclos

Um ciclo = uma sessão = uma entrega verificável. Estados: `por abrir` · `em curso` · `a verificar` ·
`concluído` · `à espera do utilizador`.

| # | Ciclo | Ramo | Estado | Sessão | Notas |
|---|---|---|---|---|---|
| 0 | Gaps, testes dos 3 agentes, decisão 01, plano | `claude/intelligent-bell-270199` | concluído 27/11 | orquestradora | plano aprovado |
| 1 | B1 fase 3: nada automático sai para quem pediu para parar + verificar lembretes | `feat/opt-out-e-avisos` | concluído 27/11 | `local_67335b5e-a64c-4937-91ca-8844b73fcfcd` | `dec7f3b`; testes repetidos pela orquestradora: CRM 336, executor 557 (2 falhas antigas). Número de destino: 0 de 4 ligações preenchidas, hoje não acontece |
| 2 | A: validar no ecrã e contar em produção | `fix/dossie-antecedencia` | concluído 27/11 | `local_c7460476-5e05-4887-a127-4800ee781d21` | P2 passou; C1 = 1 de 4 perfis. O dossiê nunca é enviado: A fica guardada (decisão 02) |
| 3 | B1 fase 4: ecrã (avisos, reativar, cartão, aviso do Resumo) | `feat/opt-out-e-avisos` | concluído 27/11 | `local_a18c38f6-981d-47cf-8da1-f0b0339f3d79` | `7b0f18e`; repetido pela orquestradora: CRM 346, tipos 66 (iguais ao ramo principal), capturas vistas |
| 4 | B1 fecho: "Retomar todos" salta quem pediu para parar; Playground nos 3 agentes; contagem da prospeção em massa | `feat/opt-out-e-avisos` | à espera do utilizador | cartão (27/11) | falta depois o envio real num telemóvel de teste |
| 5 | Inventário dos envios (só leitura) + 3 contagens da decisão 02 | - | por abrir | - | depois do 4; primeira parte da análise do Fluxo de Venda |
| 10 | Envios de agenda: fuso, destino, lembrete, tarefas antigas, esconder dossiê (plano próprio) | `fix/envios-de-agenda` | por abrir | - | depois do 5; a parte A fica guardada, não se publica sozinha |
| 11 | Transferência por engano: tirar as palavras soltas do atalho (plano próprio) | por criar | por abrir | - | depois do 10 |
| 7 | AI Profile + Fluxo de Venda: analisar e planear | - | por abrir | - | entregável da semana; em sequência, usa o inventário |
| 12 | Os 3 agentes passam a bancada por API | - | por abrir | - | entregável da semana |
| 5b | Resto de B2: transferência para humano | `fix/travoes-handoff` | por abrir | - | depois das 3 implementações de agenda; cai se faltar tempo |
| 6 | C: texto por preencher (plano próprio) | `fix/marcador-abertura` | por abrir | - | por último; cai se faltar tempo |
| 8 | Blocos 2 e 3 do MVP: verdade e conversa natural | - | por abrir | - | análise fundamentada + consultor |
| 9 | Documentos contra o código (77 por verificar) | - | por abrir | - | só leitura |

Ordem e razões: [decisão 02](02-gaps/decisao-02-envios-agenda.md) (consultor, 27/11). Planilha mais recente:
`02-gaps/gaps-crm-auto-digital-v4.xlsx` (G01-G39).

**Condição:** nenhum cliente novo liga o WhatsApp antes de publicada a correção do destino (G36).

## Guardado até o utilizador autorizar

Não se volta a perguntar a cada relatório (pedido de 27/11); o resto avança sem confirmação.

| Fica por fazer | Porquê espera |
|---|---|
| Publicar as skills com commits locais | vai para o ramo principal e para o GitHub |
| Publicar B1, depois de validada (CRM e executor juntos) | muda produção, envios e base de dados |
| Envio real do opt-out num telemóvel de teste | precisa de um WhatsApp ligado (as 4 ligações em produção estão desligadas) e envia mensagem real |
| Dossiê: esconder no MVP (seguido por omissão) em vez de corrigir | escolha de negócio do utilizador |
| Corrigir valores, fusos ou reuniões já gravados | altera dados, conta a conta |
