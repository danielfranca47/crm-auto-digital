# Retomada · CRM Auto Digital · missão MVP

Escrito a 27/11/2026. Quem retoma lê este ficheiro e o [STATUS.md](STATUS.md); não precisa da conversa
anterior. Todos os caminhos são deste computador. `$P` =
`C:\crm-auto-digital\.claude\worktrees\intelligent-bell-270199\docs\speed-flow`.

## Missão (pedida a 26/11)

Usar o método Speed Flow (repo `danielfranca47/speed-flow`, não instalado) em vez de otimizações soltas:
mapear gaps antes de mexer em código e entregar o MVP. Entregáveis: (1) AI Profile claro e a funcionar,
com o **Fluxo de Venda** como foco; (2) agentes testados por API, sem soar a robô e com respostas que
fazem sentido.

## Como o utilizador trabalha

- Não é programador, escreve do telemóvel: relatórios curtos, linguagem simples, links.
- **Quem decide soluções e negócio é o agente consultor** (`C:\projetos\modelos-agents`; comando em
  `.claude/skills/analise-fundamentada/consultor.md`). O utilizador vê e corrige.
- Antes de perguntar: skill `verificar-no-sistema` (ler a legenda "?" do campo e confirmar o que o motor lê).
- Os "sim" do `CLAUDE.md` (merge de envios, base de dados, instruções da IA, pagamento) são dele.
- Plano Claude Pro: poupar sessões e testes.

## Orquestração

A sessão orquestradora não implementa. Abre **uma sessão por ciclo**, uma de cada vez por ramo, e:

1. dá-lhe um briefing com o ciclo, a pasta de trabalho e o que é "pronto";
2. quando ela acaba, confirma no disco (commits, testes, ficheiro de implementação);
3. atualiza o `STATUS.md`, resume ao utilizador e pede para arquivar a sessão;
4. só então abre o ciclo seguinte.

Cada sessão de ciclo: entra na pasta do ramo (`EnterWorktree` com `path`); segue `CLAUDE.md` e o ficheiro
em `docs/implementations/`; um commit por fase; relatório no ficheiro de implementação; **sem push, sem
produção além de contagens só de leitura, sem editar o STATUS.md**; termina com um resumo cuja primeira
frase diz se ficou pronto.

## Onde está cada coisa

| O quê | Onde |
|---|---|
| Plano aprovado (travões) | `C:\Users\Daniel França\.claude\plans\vivid-brewing-stream-of-12fe17b2-5331-4372-b068-e5fc2dbd2ce8.md` |
| Decisão 01 (travões), com provas | `$P\02-gaps\decisao-01-travoes.md` |
| Planilha de gaps (mais recente) | `$P\02-gaps\gaps-crm-auto-digital-v3.xlsx` (G01-G34, D01-D05) |
| Caso do consultor (4 rondas) | `C:\projetos\modelos-agents\briefings\2026-11-26-travoes-agente-whatsapp.md` (sem commit); sessão `46ae612b-91aa-4886-968e-d0360528fb6e` |
| Bancada dos 3 agentes | `C:\crm-auto-digital\.claude\agentes\mvp-3-agentes\` (cópia sem `ambiente/`; a completa está na pasta `.claude\agentes` da worktree `intelligent-bell-270199`) |
| Parte A | `C:\crm-auto-digital\.claude\worktrees\fix\dossie-antecedencia` |
| Parte B1 | `C:\crm-auto-digital\.claude\worktrees\feat\opt-out-e-avisos` |

Skills do projeto: `analise-fundamentada` está em `main` (`bad536d`); `verificar-no-sistema` e as
atualizações estão só em commits locais de `claude/intelligent-bell-270199` (`638958e`, `c70ee69`,
`6a5c769`, `47f97c1`). Não fazer push deste ramo `claude/*`: a fila automática apanharia-o.

## Aprovações já dadas (27/11, ao aprovar o plano)

- Tabela nova `contact_opt_outs`.
- Consultas só de leitura em produção antes de cada publicação, só contagens.

## Estado do código (nada publicado)

**A · `fix/dossie-antecedencia`** (`161d124`, `8a21f8f`): fase 1 feita; 307 testes do CRM passam; tipos do
frontend sem erros novos. Falta: Cenário P2 (ecrã local), C1 (contar em produção valores 1-24), "sim",
publicar, C2. Ficheiro: `docs/implementations/fix-dossie-antecedencia.md`.

**B1 · `feat/opt-out-e-avisos`** (`2f99329` fase 1, `c5e2813` fase 2): registo, regra, entrada das
mensagens e Playground; 319 testes do CRM passam. Ficheiro:
`docs/implementations/feat-opt-out-e-avisos.md` (falta registar o hash e o relatório depois da fase 3).

### Fase 3 de B1: análise feita, sem código
- **Ponto central do envio principal:** `backend-crm/routes/executor.py` `register_outbound`
  (`/whatsapp/outbound`, ~1306). O executor só envia com `status` `reserved`/`reserved_exists`
  (`runners/whatsapp.py:970`); outro estado (ex.: `opted_out`) conclui sem enviar.
- **Envios que não passam por aí:** `runners/whatsapp.py:823` (correção de conflito de marcação) e `:882`
  (ações do Fluxo de Venda com `suppress_llm_response`). Precisam de verificação própria.
- **Fila:** uma função única (ex.: `skip_opted_out_jobs`) chamada em `get_next_job_internal`
  (`routes/executor.py:153`) e em `jobs_service.fetch_next_job`, que feche como ignoradas as tarefas de
  `is_automatic_contact_job` cujo destino está em opt-out.
- **Prospeção:** `jobs_service.enqueue_whatsapp_jobs` salta com motivo `opt_out` (o select do lead tem de
  trazer `user_id`).
- Passam: dossiê para o operador e envios manuais do dono (`source=followup_send_now`; confirmar o payload
  de `routes/agents.py` `/jobs/manual-whatsapp`).

### Hipótese grave por verificar (antes de mais)
O caminho do **lembrete de marcação** (`runners/whatsapp.py:496-600`) só chama
`register_whatsapp_outbound` e `complete_job`; não vi nenhuma chamada de envio, e as únicas no executor
estão em 363, 383, 823, 1056, 1161 e 1216. **Pode ser que os lembretes nunca sejam enviados.** Confirmar
(quem envia os `outbound_events` `reserved`? `git log -S` sobre a função; só leitura em produção:
contagem de lembretes com `outbound_events.status='sent'`). Se confirmar, é um gap novo e fora do plano:
registar e levar ao consultor, sem corrigir dentro da fase 3.

## Depois de B1
B2 (transferência para humano) e C (texto por preencher) têm plano próprio. Antes de B2: fechar
`fix-data-dia-semana-agendamento`, `fix-duracao-conhecida-nao-gravada` e `fix-horario-livre-recusado`.
Fica também: AI Profile + Fluxo de Venda (gaps G02-G15), blocos 2 e 3 do MVP (G18-G27) e 77 documentos
por verificar.
