# Agent-Local — Melhorias Futuras

**Versão-alvo: v3.** A v2 do agent-local está documentada em
[`docs/architecture/agent-local-app.md`](../architecture/agent-local-app.md).
Os itens abaixo, quando implementados, formam a v3.

> Contexto: itens deixados de fora na graduação de `agent-local-v2-app-standalone.md`
> e `agentlocal-assistente-ia.md` (ver `docs/architecture/agent-local-app.md` para a
> arquitectura actual). Nenhum destes itens é bloqueante — todos os cenários de teste
> das duas implementações originais foram validados.

## M3 — Falta de debounce/cancelamento de pedidos ao navegar entre painéis

**Prioridade: MÉDIA**

Navegação rápida entre painéis (Pesquisar → Assistente IA → Prospectar →
Histórico, em sequência) dispara múltiplos pedidos HTTP concorrentes sem
cancelar os anteriores, causando timeouts de rede reais
(`HTTPConnectionPool ... Read timed out`) e glitches visuais transitórios
(nomes de leads em branco, contadores cobertos, colunas ausentes por alguns
segundos, auto-corrigindo-se sozinhos). Cancelar/descartar requests obsoletos
ao trocar de painel em `main_screen.py`.

## M4 — Botão "Guardar todos no CRM" cortado no tamanho padrão da janela

**Prioridade: MÉDIA**

No tamanho de janela por omissão (793px de largura), o botão "💾 Guardar todos
no CRM" no header dos resultados de Pesquisa fica cortado/invisível — só
aparece depois de maximizar. É um problema de layout responsivo em
`agent-local/app/ui/main_screen.py`, não de lógica (o botão funciona quando
visível).

## M5 — Integração directa com resultados do agente Instagram/Maps

**Prioridade: MÉDIA**

Hoje o fluxo de importação exige exportar/importar ficheiro entre agentes.
Uma integração directa com os resultados dos agentes de Instagram/Maps
eliminaria esse passo manual no painel Assistente IA.

## M6 — Checkbox "Gerar copys com IA" não se activa sozinho quando o canal já vem pré-marcado

**Prioridade: BAIXA**

O fix da Fase 5.1 (`_ai_sync_generate_copys_with_channels`) só liga
automaticamente `_ai_generate_copys_var` quando o utilizador *marca* um canal
manualmente — não cobre o caso em que um canal (ex.: WhatsApp) já vem
pré-marcado por defeito no primeiro render do Passo 4 e o utilizador nunca
toca nele. Risco baixo, mas pode levar a processar sem gerar copy sem o
utilizador perceber.

## M7 — Gaps gramaticais na copy gerada quando o AI Profile está vazio

**Prioridade: BAIXA**

Com `brand_name`/`niche`/`offer_description` vazios, o texto gerado por
`generate-copy` (backend-crm) fica com gaps gramaticais tipo "Sou da ." ou
"Obrigado, , ." — não insere placeholders (correcto), mas também não omite
separadores (vírgulas/pontos) quando o campo está vazio. Condicionar a
inclusão de pontuação de fecho à presença do valor.

## M8 — Badge "WhatsApp Conectado/Desconectado" nunca implementado

**Prioridade: BAIXA**

O plano original da Fase 10 (automação do Kanban) previa um badge de estado
da sessão WhatsApp Web (verde "Conectado" / vermelho "Desconectado") na barra
de estado do Kanban. Só os badges "Agente Online/Offline" e "Pendentes: N"
foram construídos. Decidir se vale implementar o badge de conexão WA ou
remover definitivamente do escopo.

## M9 — Pré-preencher tom de voz a partir do AI Profile do utilizador

**Prioridade: BAIXA**

No painel Assistente IA (Passo 4 — opções de processamento), o campo "Tom de
voz" é um entry livre em vez de vir pré-preenchido a partir de
`GET /ai-profiles/me` (backend-core), como já acontece com nicho/oferta na
geração de copy.

## M10 — Empacotamento v3 (.exe)

**Prioridade: MÉDIA — sempre a última fase do ciclo desta versão**

Ver [`_versionamento-agent-local.md`](_versionamento-agent-local.md): o
empacotamento PyInstaller é sempre o último item do ciclo de cada versão do
agent-local — só fica pronto para sair daqui e virar arquivo de
implementação depois de todos os cenários de teste da v3 (M1–M9 acima, mais
o que mais for planeado para a v3) estarem validados. O mecanismo de build já
está documentado (e não muda entre versões, só o conteúdo empacotado) em
[`agent-local-app.md`](../architecture/agent-local-app.md#empacotamento-e-distribuição-exe)
— usar essa secção como ponto de partida.

## M11 — README.md do agent-local desatualizado

**Prioridade: ALTA**

`agent-local/README.md` (linhas 62-68) ainda descreve o worker antigo
(`python main.py`, `.env`, jobs de polling) — não menciona a GUI v2
(CustomTkinter) nem o `.exe`/instalador já existentes. Reescrever para
reflectir o estado actual da app desktop.

## M12 — Atraso de arranque do `--onefile`

**Prioridade: BAIXA**

`agent-local.spec` usa `--onefile`, que extrai tudo para uma pasta temp a
cada execução — alguns segundos de atraso no arranque, aceito como
trade-off na v2. Avaliar migrar para `--onedir` (arranque mais rápido, troca
por distribuir uma pasta em vez de um único arquivo) se o atraso se tornar
um problema relatado por clientes.

## M13 — Ícone gerado por CSS, sem logo vetorial oficial

**Prioridade: BAIXA**

`agent-local/assets/icon.ico` foi gerado programaticamente (Pillow) a 512×512
a partir do mark CSS simples do site (gradiente + `rounded-xl`), não de um
logo vetorial oficial. Se a Digital Pro criar um logo vetorial no futuro,
substituir `assets/icon.ico` por uma versão com mais detalhe/qualidade nos
tamanhos maiores (128/256px).

## M14 — Favicons genéricos do Lovable em website/frontend-crm/frontend-admin

**Prioridade: ALTA**

`website/public/favicon.ico` e `frontend-crm/public/favicon.ico` são o mesmo
arquivo (hash idêntico) — o "coração" colorido genérico do template Lovable,
não a marca Digital Pro. `frontend-admin/public/favicon.svg` é outro ícone
genérico do Lovable (fragmento/raio abstrato roxo-azul). Trocar os três pelo
mark real "Lara by DigitalPro" (mesmo desenhado em
`website/src/pages/CRMLandingV2.tsx:266-269` e já replicado como imagem em
`agent-local/assets/icon.ico`, ver
[`agent-local-app.md`](../architecture/agent-local-app.md#empacotamento-e-distribuição-exe)).
`frontend-admin` usa `.svg` (não `.ico`) — decidir se mantém o formato ou
migra para `.ico`/`.png`, o que for mais simples de gerar a partir do novo
asset. Afecta `website/`, `frontend-crm/` e `frontend-admin/`, não o
`agent-local/` em si.

## M17 — Ligação HTTP aberta de novo a cada chamada

**Prioridade: BAIXA**

`crm_client.py` chama `requests.request(...)` solto por operação, por isso cada
chamada paga o aperto de mão TLS outra vez. Numa `requests.Session` partilhada a
ligação é reutilizada — nota-se em lotes grandes (ex.: guardar 20 leads de
seguida). Afinação de desempenho; não há queixa do utilizador.

## M18 — Nome do utilizador falha em silêncio no login

**Prioridade: BAIXA**

`agent-local/app/auth.py::_get_user_name` já repete em falha de rede, mas se
mesmo assim estourar o login continua e o utilizador entra sem nome no cabeçalho,
sem aviso nenhum de que aquilo é uma leitura falhada e não uma conta sem nome.
Dava para tentar outra vez em segundo plano depois de entrar, ou marcar o
cabeçalho como por carregar. Detectado na implementação do M16; ninguém se
queixou.

## M19 — Lote de "Guardar todos no CRM" não dá para cancelar

**Prioridade: MÉDIA**

O popup de progresso tem um botão "Fechar" que só esconde o progresso: a thread
continua a gravar lead a lead até ao fim, e não há forma de parar. Num lote de 60
leads com o backend lento, o utilizador fica sem saída. O `BulkProspectDialog` já
tem cancelamento a sério (`_cancel_flag`, um `threading.Event` lido a cada volta
do ciclo) — aplicar o mesmo padrão a `_save_all_to_crm` em
`agent-local/app/ui/main_screen.py`, e trocar o "Fechar" por "Cancelar" enquanto
o lote corre. Detectado na implementação do M15.

## M20 — Teste do envio em lote vermelho em `main`

**Prioridade: BAIXA**

`agent-local/tests/test_bulk_prospect.py::test_subscriber_crm_saved_on_success`
falha em `main` (`crm_saved` dá 0, esperava 1) e já falhava antes da branch do
M15. Ou o teste ficou desactualizado em relação ao `_run_bulk`, ou o registo no
CRM deixou mesmo de acontecer no envio em lote do assinante — a primeira coisa a
fazer é descobrir qual dos dois. Que ninguém tenha reparado sugere que esta
pasta de testes não é corrida de propósito.
