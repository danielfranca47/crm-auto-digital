# Página AI Profile — melhorias futuras

> Contexto: itens deixados de fora da graduação de
> `feat-ai-profile-revisao-camadas.md` (revisão camada por camada da página
> `/ai-profile` do `frontend-crm`: primitivas partilhadas, selos honestos e o
> controlo certo em cada campo).

## M2 — Selo verde quando o modelo de agente é desconhecido

**Prioridade: MÉDIA**

O card "Seções críticas" do painel Resumo conta quantas seções críticas da Base
de Conhecimento estão preenchidas. Quando a conta tem um `template_key` que a
página não conhece, não há seções críticas nenhumas e o card mostra
"0 de 0 preenchidas" com o selo de completo — diz que está tudo bem sobre uma
conta que o ecrã não sabe ler.

Decidir o que mostrar nesse caso: ou um aviso ("modelo de agente não
reconhecido"), ou nenhum selo. O contrário — um selo verde — é exatamente o
tipo de indicador falso que a revisão veio tirar da página.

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

## M4 — Tipos de Agentes e Debug ficaram a meio da escala tipográfica

**Prioridade: MÉDIA**

`frontend-crm/src/pages/TiposAgentes.tsx` e `DebugAiProfile.tsx` são as outras
duas páginas montadas sobre o `OrionShell`, logo partilham
`frontend-crm/src/styles/orion.css`. Quando `/ai-profile` passou para a escala
com piso de 12px, estas herdaram a parte que vem das classes — `.o-btn` nas duas
e `.o-field-label` no Debug — mas os tamanhos escritos inline continuam como
estavam: 10–11px no Tipos de Agentes e 8–9px no Debug, com `letterSpacing` de
1.5–3px e `textTransform: 'uppercase'`.

É o mesmo trabalho já feito em `/ai-profile`, e no mesmo mapa:

```
7  8  9  9.5  10  10.5   ->  --o-fs-xs    (12px)  PISO: selos, tags, contagens
11  11.5                 ->  --o-fs-sm    (13px)  linha secundária, rótulo, botão
12  12.5  13  13.5       ->  --o-fs-base  (15px)  corpo, valores
14 e acima               ->  inalterado
```

A escala mudou depois de isto ter sido escrito (graduação de
`feat-tipografia-icones-agente.md`): `--o-fs-base` passou de 14px para 15px,
`--o-fs-display` de 26 para 28, o `--o-fs-xl` deixou de estar sem uso (18px) e
há `--o-fs-nav` (14px) para navegação. O piso de 12px ficou só com selos, tags e
contagens — um rótulo ou um botão sobe para `--o-fs-sm`. Há também tokens de
entrelinha (`--o-lh-tight/snug/body/long`); um controlo de caixa de altura fixa
declara o seu, senão a entrelinha global cresce-lhe a caixa.

Mais: trocar `.font-mono-orion` por `.font-data-orion` nos 8 sítios (2 no Tipos
de Agentes, 6 no Debug) e tirar as maiúsculas forçadas — os textos de origem já
estão em caixa normal, é só a CSS que os converte.

**Quando isto fechar, apagar o bloco `.font-mono-orion` de `orion.css`:** existe
só porque estas duas páginas ainda o chamam. As regras de tipografia e cor estão
em [`docs/architecture/agents.md`](../architecture/agents.md), secção "UI de
`/ai-profile` — primitivas partilhadas e regras de campo".

> Atenção ao mexer no Tipos de Agentes: o CLAUDE.md obriga a rever
> `docs/architecture/agentes/` e as skills `agente-0X-*` sempre que essa página
> muda. Uma alteração só de tipografia não muda o comportamento de nenhum
> agente, mas convém confirmar que nenhum doc descreve o aspeto da página.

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

**Prioridade: BAIXA** · fatia 1 de N **feita** (22/12/2026)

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

### O que falta, por ordem de ganho

Medido por objectos de estilo que **pintam** (cor, fundo, borda, sombra, raio) contra classes
`o-*` distintas já usadas:

| Ecrã | Pinta | Classes | Linhas |
|---|---|---|---|
| `CamadaFluxoVenda.tsx` | 209 | 20 | 1920 |
| `TiposAgentes.tsx` | 206 | **10** | 1021 |
| `CamadaQualificacao.tsx` | 169 | 35 | 1665 |
| `CamadaConhecimento.tsx` | 137 | 27 | 1590 |
| `AgentExportImportPanel.tsx` | 54 | 22 | 518 |
| `CamadaConhecimentoWizard.tsx` | 49 | 17 | 525 |
| `ConexaoNumero.tsx` | 40 | 26 | 414 |

São ~1080 em 41 ficheiros. **`TiposAgentes.tsx` é o próximo maior ganho**: quase tanto estilo
em linha como o maior de todos, e só 10 classes do sistema em 1021 linhas — é o ecrã que mais
reconstrói à mão aquilo que o Orion já tem.

### Pendências concretas desta fatia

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

> Este item surgiu como "Ajuste possível" na graduação de
> `fix-tokens-orion-inexistentes.md`. A fatia 1 foi
> `fix-m9-botoes-sem-classe.md` (graduada a 22/12/2026).
