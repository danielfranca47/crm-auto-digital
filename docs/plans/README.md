# docs/plans — Como usar

Este diretório é a **camada analítica** do processo de desenvolvimento. Aqui ficam os
planos de melhorias futuras e os sprints priorizados antes de entrar no ciclo de
implementação.

---

## Arquivos presentes

| Arquivo | O que é |
|---|---|
| `_guia-analise-planos.md` | Instrução interna para o Claude — como conduzir a análise |
| `_template-plano-semanal.md` | Exemplo preenchido de sprint plan — referência visual |
| `_versionamento-agent-local.md` | Regra do ciclo de versões vN do agent-local (única feature do repo com numeração própria) — empacotamento sempre como última fase de cada versão |
| `plano-sprint-YYYY-MM-DD.md` | Sprint plan gerado após análise (criado sob demanda) |
| `pos-checkout-efi-melhorias-futuras.md` | Pós-checkout Efí: página de boas-vindas, forçar troca de senha no 1.º login, email de confirmação em upgrade |
| `pipeline-configurable-fields.md` | Campos configuráveis do AI Profile ainda a implementar (Etapa J/J2: campos que o ecrã grava em `offer_pack` mas o motor lê da coluna de topo) |
| `google-calendar-melhorias-pos-etapa-10-2.md` | Google Calendar: M2 seleção de calendário, M3 publicação OAuth, M5 (BAIXA — verificar contas antigas sem permissão do calendário), M6 (BAIXA — datas dos eventos do Google em UTC) |
| `plans-subscriptions.md` | Modelo de planos e assinaturas — decisões pendentes |
| `scale-enterprise-roadmap.md` | Roadmap dos planos Scale e Enterprise |
| `ai-profile-instrucoes-por-fase.md` | Instruções de IA por fase — a implementar |
| `ai-profile-pagina-melhorias-futuras.md` | Página `/ai-profile`: selo verde com modelo de agente desconhecido (M2), horários do profissional com construtor estruturado (M3), escala tipográfica do Tipos de Agentes e do Debug (M4), aviso de rascunho por publicar ao sair (M5), rotas dentro das camadas (M6), emoji como ícones dos blocos da Camada 7 (M7, BAIXA) |
| `agentes-agenda-melhorias-futuras.md` | Multi-profissional por conta, closing seletivo, confiabilidade da confirmação de agendamento, error boundary, guards redundantes, badge de fuso, M4 (ALTA — respostas inválidas da IA, ~4% medido), M24 — duração da reunião incoerente entre a FAQ (45 min) e a marcação (30 min) |
| `cancelamento-reagendamento-melhorias-futuras.md` | Itens deixados de fora do M1 de cancelamento/reagendamento já graduado: handoff humano na janela pós-confirmação, janela de 30 dias, gap de autenticação, bug de status duplicado em follow-up; M4 — depois de marcado, o agente não responde a preço/dúvidas simples |
| `followup-auto-trigger-melhorias-futuras.md` | Itens deixados de fora do M2 (disparo automático/check-in de inatividade): falso-positivo de actividade, bug de trava do banco em `progress_followup_after_auto_send`, Agent 2 fora do check-in, worker sem isolamento de conta em testes locais |
| `agent-local-melhorias-futuras-V3.md` | Itens deixados de fora da graduação da v2 do agent-local (M1–M9) + M10 "Empacotamento v3", sempre a última fase — ver `_versionamento-agent-local.md` |
| `seguranca-melhorias-futuras.md` | Achados Altos/Médios/Baixos da auditoria de segurança de 2026-07-15 ainda não corrigidos (os 2 críticos já foram corrigidos e graduados) |
| `central-ajuda-usuario.md` | Central de Ajuda educativa para usuários (estilo Meta Ads Help) — nasce do gap de descoberta de `custom_instructions`/Fluxo de Venda como redes de segurança configuráveis |
| `email-cold-outreach-melhorias-futuras.md` | Itens deixados de fora da v1 do email cold outreach graduado: suporte Outlook/Microsoft 365 (OAuth), múltiplas contas SMTP por utilizador |
| `persistencia-dados-melhorias-futuras.md` | Item deixado de fora da correcção de persistência do backend-crm: aplicar a mesma checagem de arranque (recusar subir sem env var de persistência) ao backend-core |
| `qualificacao-score-generalizado-melhorias-futuras.md` | Fases 3-4 adiadas de `qualificacao-flexivel-score-generalizado.md` (score generalizado para campos custom, presets não-obrigatórios com risco a redesenhar) + didática/transparência de score na UI + gate de score pular checagem com reunião real confirmada |
| `qualificacao-race-condition-melhorias-futuras.md` | Item deixado de fora do fix de race condition em `upsert_qualification_state()` já graduado: TOCTOU similar em `increment_attempt()` |
| `fluxo-vendas-melhorias-futuras.md` | Itens deixados de fora da graduação do fix de fluxo de vendas sequencial e do guardrail de gatilhos pendentes (fases restantes): migrar instrução de agendamento para `consultivo`, detalhar marcos do Fluxo de Venda no modal do lead, bug `client-list` inalcançável, constante duplicada de templates agendadores, dessincronismo `perceived_category`/`route_to`; M14 (ALTA) — Pré-agendamento/Agendamento ignoram as orientações do Fluxo de Venda |
| `retry-llm-melhorias-futuras.md` | Itens deixados de fora da implementação das novas tentativas da Mãe/Filha: dizer à IA o erro na nova tentativa, tentativas no atalho pós-reunião (BAIXA) |
| `confiabilidade-integracoes-externas-melhorias-futuras.md` | Itens deixados de fora da graduação do fix de SMTP+webhook Efí do primeiro assinante: auditoria de falhas silenciosas em dependências externas, auditoria de efeitos de reentrega em todos os webhooks |
| `reembolso-melhorias-futuras.md` | Itens deixados de fora da graduação do botão de reembolso admin MVP: agente automático de reembolso dos 7 dias via email, inconsistência "7 dias" vs "30 dias" na copy da landing |
| `motor-llm-otimizacoes.md` | Achados da graduação de `prompt-engineering-principles`: temperature não configurada, Structured Outputs (json_schema+strict) da OpenAI, isolamento da mensagem do lead contra prompt injection, reordenação do prompt para prompt caching automático, validação semântica de `signals_structured` (checkout_sent+URL); M6 (ALTA) — o travão "não invente" não trava: medido a 18/12/2026, o agente inventou políticas de reembolso opostas com o bloco presente no prompt; M8 (ALTA) — a fase de gestão de reunião responde sem Base de Conhecimento (disse 30 min onde a FAQ diz 45); M9 — falha de configuração do LLM degrada em silêncio e parece decisão do agente; M7 — `max_questions_per_turn` que ninguém lê |
| `monitoramento-colaborador-melhorias-futuras.md` | Item deixado de fora da graduação da paginação do monitoramento de colaborador: contagem total ("Página N de M") nos pagers |
| `website-acessibilidade-melhorias-futuras.md` | Item deixado de fora da graduação do fix de contraste WCAG do website: verificação automática de contraste no build/CI |
| `assinatura-inativa-melhorias-futuras.md` | Itens deixados de fora da graduação do ecrã de renovação para conta sem plano activo: período de tolerância após o vencimento, preços nos cartões de plano, 401 do backend-crm por falha do core, faixa de expiração dentro da app, modo só-leitura, texto do botão de suporte, aviso de sessão expirada único |
| `diagnostico-agentes-melhorias-futuras.md` | Itens deixados de fora da graduação da documentação do diagnóstico de agentes: carrinho abandonado arranca com qualquer link, prompts contraditórios sobre o link de pagamento, modo do Agente 01 lido de duas formas, promessas da página Tipos de Agentes sem código, onboarding sem conversas de referência, exportação do agente sem a Base de Conhecimento, M7 (MÉDIA) — mudar o tipo de agente deixa as instruções do agente antigo |
| `modo-auto-melhorias-futuras.md` | Item deixado de fora da graduação do modo auto do Claude Code: sessões sem ecrã ignoram as regras `allow` do projeto em pasta não marcada como de confiança (pré-requisito do agente que executa a fila sozinho) |
| `fila-automatica-melhorias-futuras.md` | Itens deixados de fora da graduação do contrato da fila automática: pacotes novos passam a subir sempre (M1), reconhecer instruções da IA em ficheiros novos (M2), push só de documentação reinicia produção — configurar o Railway (M3); e do turno da noite: tranca do lado do GitHub contra escrita da cloud em `main` (M4), a noite não abrir pull requests (M5), recusa a mais em código com `git push` num comentário (M6) |
| `knowledge-base-melhorias-futuras.md` | Base de Conhecimento: dedup narrativo por uso/conteúdo/reengajamento (M1–M3), fontes duplicadas lidas em simultâneo (M4) e conversão assistida dos itens "Para mover" em blocos do Fluxo de Venda (M5) |
| `docs-qualificacao-campos-obrigatorios-melhorias-futuras.md` | Itens deixados de fora da graduação da correção dos documentos sobre campos obrigatórios de qualificação: frases soltas que ainda falam em campos mínimos por tipo de agente — `playground-parity.md` (M1), guias dos três agentes e guia de campos do perfil de IA (M2), exemplo do guia de conflitos e mapa de prompts (M3) |
| `plano-sprint-2026-06-11.md` | Sprint da API oficial da Meta (WhatsApp Cloud) para os planos Scale e Enterprise — nada implementado ainda; parado à espera de credenciais de teste da Meta |
| `plano-sprint-2026-10-26-agenda-sensi-vitae.md` | Sobra da bateria PROD07 da agenda: item C (agendamento ler o Fluxo de Venda) + configuração c14 |
| `admin-paginas-vazias.md` | As 3 páginas do painel admin que só têm título (Crescimento, Financeiro, Configurações): o que já há no backend para cada uma e o que falta; M2 (MÉDIA) — MRR/ARR e consumo excedente |
| `social-proof-landing.md` | Depoimentos reais na landing — bloqueio de conteúdo, não de código; inclui o formato técnico do array `testimonials` |
| `pesquisa-extensoes-agent-local.md` | Os 4 cartões de extensão de pesquisa vendem, mas nenhum módulo de coleta existe no `agent-local` |
| `whatsapp-connection-melhorias-futuras.md` | Conexão WhatsApp: pareamento no Agente Espião, reconexão remota por palavra-chave, aviso de sessão dupla, `upsert_connection()` fora da lógica de emails, job de 6h, validações ao vivo puladas |
| `whatsapp-inbound-melhorias-futuras.md` | Bloqueio proativo de números pessoais no inbound |
| `testes-backend-melhorias-futuras.md` | Testes de backend: teardown de SQLite no Windows, aviso de `ai_profile` sem campos de qualificação, correr no GitHub a cada envio, `pytest` fora do `requirements.txt` |
| `qualificacao-guardrails-testes-falhando-melhorias-futuras.md` | 23 testes de qualificação/guardrails que já falhavam em `main` em 23/08/2026 — investigar se é regressão ou teste desatualizado |
| `sales-flow-fire-once-repeticao-prosa-melhorias-futuras.md` | Ideia arquivada: nota de "ação já cumprida" quando um trigger `fire_once` é reavaliado |
| `kanban-melhorias-futuras.md` | Overflow horizontal residual do Toaster no app-shell |
| `indice-tipos-agentes-melhorias-futuras.md` | Barra do topo não fica fixa nas páginas Orion; índice não aparece abaixo de 1280px |
| `discovery-melhorias-futuras.md` | Rotina semanal automática de discovery (aprofundar investigações e verificar gatilhos de stand-by) |

Os arquivos sem prefixo `_` são os **planos concretos** — contêm melhorias identificadas
que ainda não foram implementadas.

---

## Como criar um novo arquivo de planos

Quando identificares melhorias futuras (ao fim de uma implementação, numa sessão de
análise, ou ao notar um gap no produto), cria um arquivo neste diretório.

> Se o item veio da secção "Ajustes Possíveis" / "Fora do Escopo" de um arquivo
> sendo graduado, este arquivo é criado como parte do **Passo 5b** de
> [`_processo-graduacao-implementacao.md`](../implementations/_processo-graduacao-implementacao.md) —
> só depois de o utilizador confirmar que o item é válido e não-urgente.

**Formato do nome:** `<tema-descritivo>.md`

**Estrutura mínima:**

```markdown
# Título do tema

> Contexto: de onde veio este documento (ex.: pós-graduação da etapa X).

## M1 — Nome da melhoria

**Prioridade: ALTA / MÉDIA / BAIXA**

[Descrição do problema e do que precisa mudar. Citar arquivos/comportamentos
relevantes se já souber.]
```

Não há formato obrigatório rígido — o importante é que cada item seja identificável
(M1, M2... ou por título) e tenha prioridade declarada.

**`Prioridade: por definir`** aparece em itens que a fila automática deixou aqui ao
graduar uma implementação sem o utilizador presente (ver
[`docs/ops/fila-automatica.md`](../ops/fila-automatica.md)). Estão à espera de triagem:
na análise de sprint, perguntar ao utilizador a prioridade de cada um (ou se é para
descartar). A fila automática só pega sozinha em itens `ALTA`.

---

## Como disparar uma análise de sprint

Quando quiseres priorizar o que implementar a seguir, diz ao Claude Code:

> **"Analisa os plans e monta o sprint"**

O Claude vai:
1. Ler todos os arquivos de planos deste diretório
2. Verificar o que já existe (ou não) no sistema actual
3. Mapear dependências entre os itens
4. Fazer perguntas sobre experiência desejada, produto ou estratégia quando precisar
   da tua decisão
5. Propor 2–3 itens priorizados (P1/P2/P3) com justificativa
6. **Aguardar a tua aprovação** antes de gerar o arquivo de sprint

Após a tua aprovação, é criado `docs/plans/plano-sprint-YYYY-MM-DD.md`.

> **Atalho em 3 comandos:** `/statusplans` (inventário + prioridade, sem ler
> código) → `/statusplans-verificar` (audita até 6 itens no código: já feito,
> obsoleto, parcial ou faltando) → `/statusplans-avancar` (limpa os
> confirmados de `plans/*` e gera o sprint plan). Os comandos estão em
> [`.claude/commands/`](../../.claude/commands/).

---

## O que contém um sprint plan

Cada sprint plan tem:
- **Diagnóstico** — tabela com todos os itens auditados e o estado no sistema
- **Perguntas respondidas** — decisões de produto/estratégia confirmadas por ti
- **P1 / P2 / P3** — os itens do sprint, cada um com contexto e prompt pronto
- **Tracking de absorção** — tabela de progresso, preenchida pelo Claude de implementations
- **Manutenção** — quais arquivos de planos deletar quando o sprint estiver completo

---

## Como iniciar uma implementação do sprint

Depende de como o sprint foi gerado:

- **Se foi via `/statusplans-avancar`:** cada item já existe como
  `docs/implementations/<slug>.md` com `Status: Aguardando Plan Mode` e a motivação
  preenchida — sem ter rodado Plan Mode ainda (de propósito, para não gastar tokens
  investigando código nos itens que talvez nem comeces já). Para começar um, diz por
  qual queres começar (ou abre o arquivo e pede para continuar) — só nesse momento o
  Claude entra em Plan Mode para aquele item.
- **Se foi via análise manual** ("Analisa os plans e monta o sprint"), ou queres
  continuar numa conversa/dispositivo diferente: cada item P1/P2/P3 tem um **prompt
  pronto** no arquivo — abre `plano-sprint-YYYY-MM-DD.md`, copia o prompt do item
  desejado e cola no Claude Code.

Em qualquer um dos dois casos, o Claude de implementations vai ao Plan Mode, investiga
o código e segue o processo normal de `docs/implementations/`.

---

## O que acontece com os arquivos após as implementações

O operacional (Claude de implementations) trata da limpeza automaticamente:

- A cada graduação de implementação, marca o item como ✅ no tracking do sprint plan
- Quando todos os itens do sprint estiverem ✅, deleta os arquivos de planos que
  ficaram vazios + o próprio sprint plan

**Não precisas de fazer nada manualmente** — o ciclo fecha sozinho ao graduar a última
implementação do sprint.

Os únicos arquivos que **nunca são deletados** são os prefixados com `_`
(`_guia-analise-planos.md`, `_template-plano-semanal.md`).
