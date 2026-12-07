# Retomada · CRM Auto Digital · missão MVP

Escrito a 27/11/2026. Quem retoma lê este ficheiro e o [STATUS.md](STATUS.md); não precisa da conversa
anterior. Todos os caminhos são deste computador. `$P` =
`C:\crm-auto-digital\.claude\worktrees\intelligent-bell-270199\docs\speed-flow`.

## Missão (pedida a 26/11)

Usar o método Speed Flow (repo `danielfranca47/speed-flow`, não instalado) em vez de otimizações soltas:
mapear gaps antes de mexer em código e entregar o MVP. Entregáveis: (1) AI Profile claro e a funcionar,
com o **Fluxo de Venda** como foco; (2) agentes testados por API, sem soar a robô e com respostas que
fazem sentido.

## Missão seguinte (pedida a 30/11)

Base de conhecimento em camadas com busca semântica. Começar por
[05-base-de-dados/parecer-inicial.md](05-base-de-dados/parecer-inicial.md) e pelo fecho da semana no
[STATUS.md](STATUS.md).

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

**B1 · `feat/opt-out-e-avisos`** (`2f99329` fase 1, `c5e2813` fase 2, `dec7f3b` fase 3): registo, regra,
entrada das mensagens, Playground e bloqueio dos envios automáticos; CRM 336 testes a passar, executor 557
(2 falhas anteriores). CRM e executor publicam-se juntos. Falta fase 4 (ecrã), P2, fase 5, C1 e C2.
Ficheiro: `docs/implementations/feat-opt-out-e-avisos.md`.

Fase 4 feita (`7b0f18e`): CRM 346 testes. Números acima atualizados pelo `STATUS.md`.

### Gaps novos de envios e agenda (G35-G39, 27/11)
Lembrete e dossiê nunca são enviados, hora em UTC, destino errado latente e envios do Fluxo de Venda por
verificar. Provas, ordem nova e âmbito: `$P\02-gaps\decisao-02-envios-agenda.md`. Planilha mais recente:
`$P\02-gaps\gaps-crm-auto-digital-v6.xlsx` (G01-G52). Inventário: `$P\02-gaps\inventario-envios.md`.

## Ordem seguinte
A do `STATUS.md` (`$P\02-gaps\decisao-04-ai-profile.md`, que substitui a ordem das decisões 02 e 03, com os
ajustes de `$P\02-gaps\decisao-05-transferencia-e-carrinho.md`, `$P\02-gaps\decisao-06-aviso-ao-dono.md` e
`$P\02-gaps\decisao-07-invencoes.md`).
Análise e plano do AI Profile + Fluxo de Venda: `$P\03-plano\ai-profile-fluxo-de-venda.md`. Cada ramo novo tem plano próprio antes de código. Antes do resto de B2:
fechar `fix-data-dia-semana-agendamento`, `fix-duracao-conhecida-nao-gravada` e
`fix-horario-livre-recusado`.
