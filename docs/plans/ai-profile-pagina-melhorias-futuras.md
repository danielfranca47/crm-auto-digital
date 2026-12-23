# Página AI Profile — melhorias futuras

> Contexto: itens deixados de fora da graduação de
> `feat-ai-profile-revisao-camadas.md` (revisão camada por camada da página
> `/ai-profile` do `frontend-crm`: primitivas partilhadas, selos honestos e o
> controlo certo em cada campo).

## M3 — Horários de atendimento do profissional com construtor estruturado

**Prioridade: MÉDIA**

`professional_availability` continua a ser uma caixa de texto livre (ex.:
`"Seg a Sex: 14h, 16h, 18h"`) porque o valor é injetado tal e qual no prompt da
filha de agendamento, como "DISPONIBILIDADE DO PROFISSIONAL" — ver
[`docs/architecture/agenda.md`](../architecture/agenda.md). Um construtor de
horários (dias × faixas) seria mais fácil de preencher e impossível de escrever
mal, mas muda o formato que a LLM recebe.

Exige decidir primeiro, com o backend, se a serialização do construtor é
convertida para a mesma frase em texto, ou se o prompt passa a receber uma
estrutura — e medir o efeito nas respostas antes de trocar a UI.

## M5 — Aviso ao fechar o separador com rascunho por publicar

**Prioridade: MÉDIA**

Entre camadas o rascunho já sobrevive: o painel ativo passou a vir da rota e o
componente deixou de desmontar ao trocar de aba. O que continua sem rede é
fechar o separador do browser, ou sair do CRM, com alterações por publicar —
desaparecem sem um aviso.

Um `beforeunload` enquanto `isDirty` em
`frontend-crm/src/pages/AiProfile.tsx` resolve. Cuidado óbvio: desligar o aviso
assim que a configuração é publicada, para não perguntar a quem já guardou.

## M6 — Rotas dentro das camadas que têm navegação própria

**Prioridade: BAIXA**

`/ai-profile/:secao` chega ao nível da camada. Dentro de algumas — a Base de
Conhecimento é a mais visível — há navegação própria que continua só em
estado, com exatamente o problema que a página tinha antes: o voltar do browser
salta a camada inteira em vez de recuar um passo lá dentro.

Só vale a pena se alguém sentir mesmo essa falta — esse é o gatilho. O padrão
a seguir é o mesmo: `SLUG_BY_PANEL`/`PANEL_BY_SLUG` e um nível a mais na rota,
documentado em [`docs/architecture/agents.md`](../architecture/agents.md),
secção "UI de `/ai-profile`".

## M8 — Dois modelos de gravação no mesmo painel (Informações gerais do negócio)

**Prioridade: BAIXA**

No painel "Informações gerais do negócio", no fim da Camada 4, o horário de
funcionamento grava-se sozinho a cada alteração, enquanto telefone, e-mail,
morada, redes sociais e campos personalizados esperam pelo botão **Salvar
informações**. São dois comportamentos no mesmo ecrã.

Hoje a diferença está escrita numa linha de texto por baixo do horário, e a
gravação automática foi confirmada a funcionar contra o backend real. Não é um
defeito — é uma inconsistência que o utilizador tem de aprender.

Unificar (tudo automático, ou tudo pelo botão) é mudança de comportamento, não
de apresentação, e por isso ficou fora do redesenho. Ver
[`docs/architecture/knowledge-base.md`](../architecture/knowledge-base.md),
secção "Painel Informações gerais do negócio".

> Este item surgiu como "Ajuste possível" na graduação de
> `feat-info-negocio-apresentacao.md`.

## M9 — Ecrãs do Agente escritos com estilos em linha, não com as classes do sistema

**Prioridade: BAIXA** · fatias 1 e 2 de N **feitas** (22 e 23/12/2026)

Os painéis de `/ai-profile` e a página Tipos de Agentes são construídos com objectos de
estilo em linha, em vez das classes `.o-*` do Orion — que já trazem borda, raio, transição,
`:focus-visible` e as cores dos dois temas de graça (ver
[`docs/architecture/orion-design-system.md`](../architecture/orion-design-system.md)).

É essa escolha que permitiu o problema que deu origem a este item: nomes de token inventados
espalhados por dez ficheiros, a apagar declarações em silêncio durante meses, sem erro na
consola nem aviso do TypeScript. Numa classe do sistema o engano não acontece, porque não há
nome a escrever.

### O que a fatia 1 corrigiu, e a correcção ao diagnóstico deste item

Este item dizia *«hoje não há defeito a correr»*. **Era falso** — as varreduras de então só
olhavam para os nomes de **tokens**, e o que estava partido era uma camada acima. Três classes
estavam escritas em 18 sítios **sem existirem em lado nenhum**:

| Classe | Onde | O que se via |
|---|---|---|
| `o-btn-sm` | Qualificação (10×), Variáveis (5×), Conexão (2×) | com a base `o-btn` presente, o botão existia mas não encolhia; **sem** a base, nos 5 das Variáveis, não se aplicava regra nenhuma |
| `o-btn-ghost` | Variáveis (3×), Conexão (2×) | borda sempre visível onde devia ser discreta |
| `o-input-error` | Follow-up (1×) | **a cadência com valor inválido ficava igual a uma válida** |

Os cinco botões sem base — Salvar, Cancelar, Editar, Remover, Adicionar, na gaveta «Variáveis
personalizadas» — não ficavam com o aspecto nativo do browser: o *preflight* do Tailwind põe
`border: 0` e `padding: 0` no `button`, por isso ficavam a **Literata** (a serifa do corpo de
texto), sem borda, sem espaçamento e em `display: block`. Pareciam texto.

Feito na fatia 1: as três classes passaram a existir; os cinco botões receberam a base; os 25
valores de recurso mortos (`var(--o-sub, #888)`) saíram do trio das variáveis e da Qualificação;
e o `✕` do cancelar passou a ícone `lucide-react`.

**Duas varreduras passaram a dar zero e valem para toda a área**, não só para a fatia:

```bash
node frontend-crm/tests/visual/classes-em-falta.mjs          # classe o-* usada e não definida
grep -rnE "var\(--o-[a-z0-9-]+," frontend-crm/src --include=*.tsx   # recurso que esconde o erro
```

### A rede que as fatias seguintes usam

[`frontend-crm/tests/visual/`](../../frontend-crm/tests/visual/README.md) lê o **estilo
calculado** de cada elemento dentro da `.orion-shell`, nos dois temas, e compara com uma
referência tirada da `main` — diz qual é o elemento e qual é a propriedade que mudou. Começar
cada fatia por acrescentar o seu ecrã a `alvos.json` e tirar a referência **na `main`**.

Comparação píxel a píxel foi tentada primeiro e abandonada: nesta máquina o
`Page.captureScreenshot` esgotava o tempo e dava capturas em branco, e dois alvos diferentes
chegaram a produzir o mesmo PNG sem o guião dar por isso.

### O que a fatia 2 corrigiu

`TiposAgentes.tsx` e `DebugAiProfile.tsx`, as duas páginas que o antigo M4 cobria. **Não foi
uma conversão para classes** — os objectos de estilo em linha continuam lá, porque um diagrama
de pipeline tem geometria própria. O que mudou foram os **valores**: 123 tamanhos para a
escala (nenhum abaixo do piso de 12px, contra 79 antes), as 27 referências a uma fonte que
nunca foi carregada, e as 105 cores escritas à mão para tokens. A `.font-mono-orion`, duplicado
exacto da `.font-data-orion`, foi apagada do `orion.css`.

Isso fechou o M4. A decisão sobre as maiúsculas forçadas foi **deixá-las** — está registada em
[`docs/architecture/agents.md`](../architecture/agents.md) como escolha, não como pendência.

**O que a fatia 2 provou, e vale para todo o produto:** uma cor escrita à mão não sabe em que
tema está. As quatro cores do Tailwind da Debug estavam **todas abaixo do mínimo legível no
tema claro** (2,03 · 3,01 · 2,15 · 3,55, contra 4,5), e o ecrã parecia correcto a quem
trabalhava no tema escuro. Nenhuma varredura de nomes apanha isto — ver M12.

### O que falta, por ordem de ganho

Medido por objectos de estilo que **pintam** (cor, fundo, borda, sombra, raio, contorno)
contra o número de classes `o-*` **distintas** escritas num `className` literal:

| Ecrã | Pinta | Classes | Linhas |
|---|---|---|---|
| `CamadaFluxoVenda.tsx` | 120 | 9 | 1920 |
| `TiposAgentes.tsx` | 114 | **2** | 1016 |
| `CamadaQualificacao.tsx` | 105 | 21 | 1665 |
| `DebugAiProfile.tsx` | 91 | 14 | 809 |
| `CamadaConhecimento.tsx` | 80 | 13 | 1590 |
| `CamadaConhecimentoWizard.tsx` | 30 | 6 | 525 |
| `AgentExportImportPanel.tsx` | 29 | 9 | 518 |
| `KnowledgeIngestPanel.tsx` | 27 | 4 | 540 |
| `ConexaoNumero.tsx` | 26 | 10 | 414 |

São 743 em 36 ficheiros. **`CamadaFluxoVenda.tsx` é o próximo maior ganho.**

> **Correcção a este item.** A tabela anterior dizia que `TiposAgentes.tsx` usava **10**
> classes do sistema. Era falso: o número vinha de uma expressão que contava `o-b1` dentro de
> `var(--o-b1)` — **tokens contados como classes**. O ficheiro usa **duas** (`o-btn` ×3,
> `o-topbar` ×1) em 1016 linhas, e continua a ser o ecrã que mais reconstrói à mão o que o
> Orion já tem. Os totais de "pinta" também mudaram, por serem medidos com um método diferente
> do que produziu a tabela antiga; o método está escrito acima para que a próxima medição seja
> comparável.

### Pendências que as fatias deixaram em aberto

- **`.o-menu` não existe, e por isso o `VariablePicker` não tem classe que usar.** Era para
  entrar na fatia 1 e **ficou de fora**: não consegui abrir o menu por guião de forma fiável, e
  sem isso não havia como provar que a conversão não o partia. Quem pegar nisto confirma à mão.
  (Pista: parte da instabilidade vinha do `·` do rótulo a ser estropiado na passagem pela
  consola, não do menu em si.)
- **Dois `style={{ fontSize, padding }}` manuais** em `CamadaQualificacao.tsx` compensavam à
  mão a `o-btn-sm` que não existia. Agora são redundantes — saem na fatia desse ecrã.
- **Os 10 botões `-sm` da Qualificação e 2 da Conexão encolheram** ao definir a classe, que é o
  que quem escreveu `-sm` queria. Os da Conexão estão medidos; os da Qualificação vivem em
  gavetas que o alvo não abre, por isso **o encolhimento deles não está provado**.
- **Glifos de texto ainda por trocar por ícones**, vistos de passagem fora do âmbito: `✦` em
  `SpyAgentCTA` e `↕ ? ←` em `AiProfile.tsx`.
- **A medição não vê larguras nem alturas**, de propósito, por isso não apanha texto a mudar
  de linha quando uma fatia faz os tamanhos crescer — isso confirma-se à vista. A captura de
  página inteira também não é fiável nesta máquina (`Page.captureScreenshot timed out` em
  páginas longas); na janela funciona.
- **A `DebugAiProfile.tsx` só é medida em 91 dos ~250 elementos**: a gaveta de edição e o
  painel do JSON estão atrás de cliques. O alvo no `alvos.json` não os abre.

> Este item surgiu como "Ajuste possível" na graduação de
> `fix-tokens-orion-inexistentes.md`. A fatia 1 foi `fix-m9-botoes-sem-classe.md`
> (graduada a 22/12/2026) e a fatia 2 foi `fix-m4-escala-tipos-agentes-debug.md`
> (graduada a 23/12/2026), que também fechou o antigo M4.

---

## M11 — Cartão do meio da Tipos de Agentes assenta mais abaixo que os outros dois

**Prioridade: BAIXA**

Os três cartões de agente no topo de `/agentes-info` são `<button>` dentro de uma grelha que
os estica à mesma altura. Um `<button>` centra verticalmente o seu conteúdo, e o cartão do
meio tem uma linha a menos de exemplos de uso — por isso o texto dele assenta ~11px mais
abaixo que o dos vizinhos.

Pré-existente; ficou mais visível depois de os tamanhos subirem para a escala do Orion.
Resolve-se com `display: flex; flex-direction: column` nos três, em
`frontend-crm/src/pages/TiposAgentes.tsx`.

> Este item surgiu como "Ajuste possível" na graduação de
> `fix-m4-escala-tipos-agentes-debug.md`.

---

## M12 — Nenhum ecrã fora da Área do Agente foi medido para contraste no tema claro

**Prioridade: MÉDIA**

Na graduação de `fix-m4-escala-tipos-agentes-debug.md` descobriu-se que as quatro cores
escritas à mão na `DebugAiProfile.tsx` estavam **todas abaixo do mínimo legível no tema
claro** — 2,03 · 3,01 · 2,15 · 3,55, contra 4,5 — e que o botão de um interruptor estava a
2,15 nos dois temas. Ninguém tinha reparado porque o desenvolvimento é feito no tema escuro,
onde as mesmas cores passavam.

O defeito não é de token inventado nem de classe em falta: a cor é válida e a declaração
aplica-se. **Nenhuma das varreduras existentes o apanha.** Só medir o contraste calculado,
nos dois temas, o mostra.

O Kanban, o Dashboard, a Prospecção e os restantes ecrãs do `frontend-crm` nunca foram medidos
assim, e usam a paleta do Tailwind onde o problema nasceu. Proposta: um guião que percorra os
ecrãs principais nos dois temas, leia a cor calculada de cada texto e o fundo em que assenta,
e liste tudo abaixo de 4,5. A base para o fazer já existe em
[`frontend-crm/tests/visual/`](../../frontend-crm/tests/visual/README.md), que já abre cada
ecrã nos dois temas e lê estilo calculado.

> Este item surgiu como "Ajuste possível" na graduação de
> `fix-m4-escala-tipos-agentes-debug.md`.

---

## M13 — O assistente de primeiros passos está feito mas desligado

**Prioridade: MÉDIA**

A rota `/onboarding` está montada em `frontend-crm/src/App.tsx` (dentro de
`<Protected>`) e o `OnboardingWizard` funciona: 7 passos a recolher empresa, serviço
ou produto, nicho, ticket médio, preços, oferta e público. Faltam-lhe duas coisas:

1. **Nada no produto lhe aponta.** Procurar `/onboarding` em todo o repositório
   devolve só a definição da rota.
2. **Não grava o tipo de agente.** O `handleFinish` manda `brand_name`, `niche`,
   `offer_description`, `target_audience` e `offer_pack` por
   `PATCH /ai-profiles/me`, e mais nada — quem o acabasse continuava sem tipo
   escolhido.

A graduação de `fix-m13-primeiro-passo-tipo-agente.md` resolveu o **sintoma**: o
Resumo de uma conta nova abre com a escolha do tipo como primeiro passo, e o
Dashboard e o selo da Camada 1 passaram a contá-lo. Já não há indicador falso, e
já há por onde começar. O que fica por fazer é o fluxo guiado de verdade — um só
sítio que recolha o tipo **e** os dados de negócio, em vez de a pessoa ter de
percorrer as camadas.

Prioridade desceu de ALTA para MÉDIA por causa disso: enquanto o estado era
mentiroso era urgente; agora é uma melhoria de experiência.

Quem lhe pegar decide primeiro se liga o assistente que existe (acrescentando-lhe
o passo do tipo e um desenho que acompanhe o resto da Área do Agente — hoje está
no estilo antigo, fora do Orion) ou se faz outra coisa. Como há decisão de produto
em aberto, passa por `docs/discovery/` antes do Plan Mode.

> Este item surgiu como "Ajuste possível" na graduação de
> `fix-m13-primeiro-passo-tipo-agente.md`.

---

## M14 — Os testes de comportamento da Área do Agente vivem fora do repositório

**Prioridade: MÉDIA**

O guião de regressão (`frontend-crm/tests/visual/orion-regressao.mjs`) mede estilo calculado
por elemento. Não prova o **texto** que está no ecrã, a **ausência** de um elemento, nem o
**corpo de um pedido** que a página manda — e foi exactamente isso que a correcção do M2
precisou de verificar (o cartão dizer "Escolha o tipo de agente", não ter selo nenhum, e o
`PUT /ai-profiles/me` não levar `template_key`).

Esses testes foram feitos num guião à parte, que **teve de copiar a API simulada** do guião
oficial para a página sequer desenhar, e ficou no rascunho da sessão em vez de entrar no
repositório. Sem isso, a próxima pessoa que mexa nestes ecrãs repete o trabalho do zero.

Repetiu-se logo a seguir, na correcção do M13: mais três guiões de rascunho — um para as
asserções de comportamento (o Dashboard dizer `Falta: Tipo de agente`, o painel «Comece por
aqui» existir só sem tipo escolhido, e o corpo do `PUT` ao publicar), e dois para medir
contraste, que a fotografia também não cobre quando o elemento só existe num estado que
nenhum alvo semeia.

Proposta: o `orion-regressao.mjs` exportar a sua API simulada (o `corpo()` e a semente
`perfil` por alvo, já documentada no `README.md` da pasta) para um módulo próprio, e um
segundo guião ao lado dele fazer as asserções de comportamento usando-a. O medidor de
contraste pode ser um terceiro, sobre a mesma peça — tem de compor fundos translúcidos
(`color-mix`) sobre o primeiro ancestral opaco e saber ler `color(srgb …)`, cujos canais vêm
em 0–1 e não em 0–255.

> Este item surgiu como "Ajuste possível" na graduação de
> `fix-m2-sem-tipo-de-agente.md`, e voltou a aparecer na de
> `fix-m13-primeiro-passo-tipo-agente.md`.
