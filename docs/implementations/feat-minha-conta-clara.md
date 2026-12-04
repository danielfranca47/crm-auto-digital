# Minha conta: página clara e profissional

**Branch:** `feat/minha-conta-clara`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

A página **Minha conta** (`frontend-crm/src/pages/MinhaConta.tsx`) é para onde levam os botões "Ver limites"
da página Assinatura e do aviso de limite atingido (`RateLimitModalContext.tsx`). Mostrava o plano e os limites
como o sistema os guarda: nome do plano em código, estado em inglês e as 17 chaves de limite do core com o nome
técnico. O pedido foi deixá-la mais profissional e fácil de entender para os clientes, sem mexer no backend.

---

## Problemas Identificados (estado anterior)

1. **Nome do plano em código:** "Crm_start", o `plan_code` com `capitalize` (`MinhaConta.tsx:157-159`).
2. **Estado em inglês e texto técnico:** selo "active"/"indefinido" (`:161-163`), "Produto: CRM", "Detalhes do
   produto CRM" e "Valores diretamente do backend" (`:177`).
3. **Limites com nomes de código e valores crus:** `formatLimitLabel` (`:14-19`) dava "Max Ia Conversas
   Monthly", e os campos sim/não saíam como "true"/"false". Das 17 chaves de `UserLimits`
   (`backend-core/app/api/subscriptions.py:45`), 8 não correspondem a nada que o cliente use:
   `max_pesquisa_selenium_daily`, `max_pesquisa_turbo_monthly`, `max_prospec_monthly`, `ia_memory_advanced` e
   `require_agent_local_activation_fee` (nenhum código as aplica), e `max_prospects_daily`,
   `max_maps_search_daily` e `max_maps_enrich_daily` (só em `POST /api/pesquisa/executar`, que nenhuma tela chama).
4. **Sem a data até quando o plano vale:** a página Assinatura mostra-a, esta não.
5. **Google Calendar incompleto e contraditório:** explicava só um dos três efeitos da ligação; com `last_error`
   mostrava ao mesmo tempo o aviso "acesso retirado" e "Conectado" com visto verde (`:238-262`); se a consulta
   do estado falhava (503 quando o Google não está configurado no servidor), o esqueleto ficava para sempre
   (`:60-67`, `:250-251`).
6. **Língua misturada:** os textos do Google em português de Portugal ("Ligue de novo", "ligação"), quando o
   resto da app fala com o cliente em português do Brasil ("você", "contatos").
7. **Botão de atualizar só com ícone e sem nome** (`:145-147`), e nenhum e-mail da conta numa página chamada
   "Minha conta".

---

## Abordagem

```
Minha conta
contato@empresa.com.br
───────────────────────────────────────────────────────────────────
Seu plano             │ Growth                     [Gerenciar assinatura]
                      │ ● Ativo até 3 de janeiro de 2027
───────────────────────────────────────────────────────────────────
O que o plano inclui  │ Agente de IA                       (faixa de grupo)
                      │   Conversas atendidas pela IA            500 por mês
                      │   Follow-up automático                   Incluído
                      │   Envios de materiais ao agente          10 por semana
                      │   Testes no Playground                   Ilimitado
                      │ Contatos e prospecção
                      │   Contatos no CRM, WhatsApp e e-mails na Prospecção,
                      │   Assistente IA, Gerador de Leads
                      │ Quer saber quanto já usou?         [Ver uso do plano]
───────────────────────────────────────────────────────────────────
Google Calendar       │ ● Conectado / e-mail                     [Desconectar]
                      │ Com o Google Calendar conectado: 3 efeitos
```

- **Três perguntas, três secções:** qual é o meu plano, o que ele inclui, e a ligação ao Google. Título e
  explicação à esquerda a partir de 1280 px (`xl`); abaixo disso, o título fica por cima do cartão. Em 1024 px
  com o menu aberto as duas colunas apertavam a lista.
- **Lista curada:** cada limite tem nome, explicação do que conta e o sítio onde o cliente o usa. O valor diz o
  período ("500 por mês"); `null` é "Ilimitado", `0` e `false` são "Não incluído". Chaves sem texto não
  aparecem.
- **Estado com ponto colorido**, como no modal do lead: a cor fica no ponto e o texto diz o estado.
- **Dados novos com React Query:** e-mail (`["auth-me"]`, `api.auth.me`) e nome comercial do plano
  (`["core-plans","crm"]`, `api.core.getPlans`). Se falharem, não há linha de e-mail e o nome sai do código
  ("crm_growth" → "Growth").
- **Google com a mesma lógica:** mesmos pedidos e o mesmo tratamento de `?google_connected` / `?google_error`.
  Acrescenta-se o estado "Não foi possível verificar a conexão" com "Tentar de novo". Com `last_error`, o estado
  passa a "Sem acesso ao calendário" (ponto amarelo). O aviso de erro de ligação nunca repete um botão que já
  está no ecrã: desligada, o botão principal "Conectar Google Calendar" já liga; com o aviso de acesso perdido,
  o "Conectar de novo" está nele.
- **Textos em português do Brasil**, como o menu, com o mesmo sentido dos anteriores.
- Sem cores, letras ou componentes base novos: tokens do tema, `src/components/ui/` e `quietButtonClass`.

---

## Plano de Implementação

### Fase 1 — Página Minha conta reorganizada

**Objetivo:** layout, textos e estados novos, com os botões a fazer o mesmo.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/pages/MinhaConta.tsx` | JSX e textos. Lista `INCLUDED_GROUPS` e `describeLimit`; ajudantes locais `AccountSection`, `StatusLine` e `GoogleCalendarPanel` (a lógica do Google passa para dentro dele sem mudar). Duas consultas novas de leitura. |
| `docs/architecture/plans-limits.md` | Subsecção "Página Minha conta": chaves mostradas, chaves de fora e onde dar texto a um limite novo |
| `docs/architecture/google-calendar.md` | Secção "MinhaConta — frontend-crm" com os estados e os textos novos |

Notas de implementação:
- Antes de aprovar, o layout foi montado num protótipo fora do projeto (Vite próprio com a página trocada e a
  API simulada), com capturas de antes e depois.
- `/api/usage` também é pedido pelo layout (`UsageAlertBanner`, `useAgentStatus`), cada um com o seu
  `useUsage`. O "Tentar de novo" do plano refaz só o pedido da página.

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `pendente` | feat: página Minha conta clara e profissional |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** a página mostrava o plano e os limites como o sistema os guarda: "Crm_growth", um selo "active" em
inglês e 17 linhas com nomes de código ("Max Ia Conversas Monthly") e valores "true"/"false", quase metade de
coisas que o cliente não usa. Não dizia até quando o plano vale. No Google Calendar, com o acesso perdido
aparecia ao mesmo tempo "Conectado" e o aviso de acesso retirado; se a consulta falhasse, ficava a carregar
para sempre.

**Agora:** a página tem três blocos, cada um com um título que diz para que serve. "Seu plano" mostra o nome
(Growth), "Ativo até 3 de janeiro de 2027" e o botão "Gerenciar assinatura". "O que o plano inclui" lista 9
recursos em dois grupos (Agente de IA; Contatos e prospecção), cada um com uma frase sobre o que conta e o valor
com o período ("500 por mês", "Incluído", "Ilimitado"), e acaba no botão "Ver uso do plano". "Google Calendar"
mostra o estado com o e-mail, o que a ligação faz e, se houver problema, um aviso que diz o que aconteceu com o
botão "Conectar de novo". Se algo não carregar, a página diz o quê e oferece "Tentar de novo". O e-mail da
conta fica no topo, e os textos estão em português do Brasil, como o resto do CRM.

**Para validar:** Cenários P1 a P6 (já feitos com o Chrome automatizado) e C1, abaixo.

---

## Checks de Validação

### Cenário P1 — Plano Growth com Google ligado
- [x] Nome "Growth", "Ativo até 3 de janeiro de 2027", 9 itens em 2 grupos com os valores do plano, e-mail da
  conta no topo; temas claro e escuro em 1440, 1024 e 375 px, sem transbordo nem erros na consola
- **Validado em:** 04/12/2026, Chrome automatizado com API simulada: os 9 valores conferidos um a um, nenhum
  texto técnico ("Max …", "true", "active", "Crm_"); 12 capturas (6 situações, os dois temas, 1440, 1024 e
  375 px), sem transbordo; na consola, só os 500/503 simulados no cenário de falhas

### Cenário P2 — Plano Start com Google desligado
- [x] Follow-up "Não incluído", "5 por mês" no Playground, "3 por semana" nos materiais; "Não conectado" com o
  botão "Conectar Google Calendar"
- **Validado em:** 04/12/2026, Chrome automatizado com API simulada: os 9 valores do plano Start conferidos

### Cenário P3 — Google com acesso perdido
- [x] `last_error = token_revoked`: aviso amarelo com "Conectar de novo" e estado "Sem acesso ao calendário"
  (nunca "Conectado" com ponto verde)
- **Validado em:** 04/12/2026, Chrome automatizado com API simulada: "Conectar de novo" pede o URL e segue
  para a Google

### Cenário P4 — Regresso da Google com erro
- [x] `/minha-conta?google_error=missing_calendar_scope`: aviso vermelho com o motivo, a URL fica limpa e o
  botão principal liga de novo
- [x] Conta já ligada (`?google_error=denied`): um só botão "Conectar de novo", com e sem o aviso amarelo
- **Validado em:** 04/12/2026, Chrome automatizado com API simulada

### Cenário P5 — Falhas a carregar
- [x] `/api/usage` com 500 e estado do Google com 503: "Não foi possível carregar o seu plano." e "Não foi
  possível verificar a conexão com o Google.", cada um com "Tentar de novo", que volta a pedir os dados
- **Validado em:** 04/12/2026, Chrome automatizado com API simulada: cada "Tentar de novo" fez 1 pedido novo e
  a secção carregou; nenhum pedido que muda dados

### Cenário P6 — Os botões fazem o mesmo que antes
- [x] O mesmo roteiro em `main` e na branch, gravando os pedidos que mudam dados: desligar o Google, conectar
  (pede o URL e segue para a Google), e os links para Assinatura e Uso do plano
- **Validado em:** 04/12/2026, Chrome automatizado com API simulada: o mesmo `DELETE` ao desligar, o mesmo
  pedido do URL e o mesmo destino ao conectar, o mesmo pedido a `/api/usage` no "Tentar de novo"; ao abrir,
  nenhum pedido que muda dados e uma só leitura nova (`/plans`, para o nome do plano). "Gerenciar assinatura"
  abre `/assinatura` e "Ver uso do plano" abre `/uso-do-plano`

### Cenário C1 — Conta real
- [ ] Abrir Minha conta numa conta verdadeira: nome do plano, data e limites batem com as páginas Assinatura e
  Uso do plano; ligar e desligar o Google Calendar funciona

---

## Ajustes Possíveis Pós-Implementação

- A página Uso do plano ainda usa rótulos técnicos ("Conversas Conversational AI do mês", "Prospects do dia") e
  agrupa por período (`PlanLimitsCard.tsx`): pode usar a mesma lista desta página.
- As três páginas de conta (Minha conta, Uso do plano, Assinatura) repetem o cartão "Plano atual"; podiam
  juntar-se.
- A página Assinatura mistura português de Portugal ("O teu plano", "Activo") com o do Brasil.
- Os limites diários recomeçam às 00:00 UTC (21:00 em Brasília); a página diz só que recomeçam a cada período.
- A verificar: alguns envios automáticos (mídia do fluxo de venda em `routes/executor.py`, briefing em
  `services/briefing_service.py`) criam jobs `whatsapp.send.local`, o mesmo tipo que a Prospecção, e entram na
  contagem do limite diário de WhatsApp (`rate_limit_service._count_jobs_for_today`).
- "Alterar senha" na página (hoje só por "Esqueci a senha").
