# Legibilidade da página AI Profile — tipografia, contraste e hierarquia

**Branch:** `fix/ai-profile-legibilidade`
**Status:** Em andamento
**Autonomia:** manual *(está a ser feito à mão nesta conversa — a fila noturna não deve pegar nele)*

---

## Motivação

O utilizador reportou que a página `/ai-profile` é difícil de ler: *"a tipografia e
a informação da página do AI Profile é difícil de ler, pois a tipografia e cores de
texto e fundo dificultam isso"*. O pedido é melhorar a UI de **todas as camadas** da
página.

Medi o problema antes de desenhar. São três causas somadas, duas delas falhas
objetivas e não questão de gosto.

---

## Problemas Identificados (estado anterior)

### 1. `--o-dim` falha o mínimo de contraste WCAG, nos dois temas

Rácio de contraste de cada token contra os quatro fundos Orion (`--o-bg`, `--o-s1`,
`--o-s2`, `--o-s3`), medido com script próprio:

| token | tema escuro | tema claro | AA exige |
|---|---|---|---|
| `--o-text` | 13.60–14.89 ✅ | 14.88–16.73 ✅ | 4.5 |
| `--o-sub` | 5.96–6.52 ✅ | 5.73–6.45 ✅ | 4.5 |
| **`--o-dim`** | **2.14–2.35 ❌** | **2.17–2.44 ❌** | 4.5 |
| `--o-active` | 9.98–10.93 ✅ | 5.55–6.24 ✅ | 4.5 |
| `--o-warn` | 9.88–10.82 ✅ | 4.72–5.31 ✅ | 4.5 |
| `--o-hot` | 6.32–6.92 ✅ | 4.55–5.12 ✅ | 4.5 |
| `--o-cold` | 6.28–6.88 ✅ | 5.64–6.35 ✅ | 4.5 |
| `--o-purple` | 5.22–5.71 ✅ | 6.33–7.12 ✅ | 4.5 |

Só `--o-dim` falha — e fica abaixo até do piso de 3.0 para texto grande. O agravante
é *onde* é usado (`src/styles/orion.css`): `.o-card-label` (o nome de **todos** os
campos de **todos** os cards), `SectionTag`, `.o-edit-arrow`, e o breadcrumb da
topbar em `AiProfile.tsx`. **As etiquetas que dizem o que cada valor significa são o
texto menos legível do ecrã.**

### 2. A escala tipográfica não tem meio e toca em 7px

Declarações de tamanho em `src/components/agente/` + `src/pages/AiProfile.tsx`:

| tamanho | ocorrências |
|---|---|
| 7px | 9 |
| 8px | 32 |
| 9px | 25 |
| 10px | 60 |
| 11px | 155 |
| 12px | 118 |
| **≤ 12px (total)** | **399** |
| ≥ 14px | ~40 |

Nas classes de `orion.css` o padrão repete-se: `.o-card-label` 8px, `.o-badge` 8px,
`.o-num-badge` 8px, `.o-btn` 9px, `.o-eyebrow` 9px, `.o-panel-eyebrow` 9px. Os
botões da topbar em `AiProfile.tsx` estão a `fontSize: 8`.

Não há degrau entre "etiqueta de 8px" e "valor de 13px": 11px e 12px fazem sozinhos
o trabalho de etiqueta, corpo, legenda e valor. A hierarquia desaparece porque não
há diferenciação.

### 3. Esses tamanhos mínimos estão em serifada/mono, maiúsculas e entreletra larga

`.o-card-label`, `.o-eyebrow`, `.o-panel-eyebrow`, `.o-badge` e `SectionTag` somam
`font-mono-orion` + `text-transform: uppercase` + `letter-spacing: 2–3px`. A 8px de
corpo, 2–3px de entreletra é 25–37% do em — as palavras deixam de se ler como
palavras. E a modulação de traço da Literata desaparece abaixo de ~12px.

---

## Abordagem

O trabalho deste ecrã é **auditar**: o utilizador vem responder a "o que é que o meu
agente está configurado para fazer, e o que é que me falta acabar?". O desenho atual
faz o contrário — a decoração recebe o destaque e o dado que se veio ler sussurra a
13px.

**Princípio único: inverter isso. O dado passa a ser o herói; o cromado recolhe.**

```
EditCard — ANTES                        EditCard — DEPOIS
┌──────────────────────────────┐        ┌──────────────────────────────┐
│ N O M E  D O  A G E N T E   ›│        │ Nome do agente              ›│
│   8px mono CAPS +2px         │        │   12px sans, caixa normal    │
│   #4a4a68  → 2.25:1  ✗       │        │   #8a8aa8  → 5.73:1  ✓       │
│                              │        │                              │
│ Lara                  13px   │        │ Lara          16px peso 500  │
│                              │        │                              │
│ Como o agente se apresenta   │        │ Como o agente se apresenta   │
│   11px                       │        │   13px Literata              │
│                              │        │                              │
│ [C O N F I G U R A D O] 8px  │        │ [Configurado]          12px  │
└──────────────────────────────┘        └──────────────────────────────┘

SectionHeader — ANTES                   SectionHeader — DEPOIS
C A M A D A  1 — I D E N T I D A D E    Camada 1 — Identidade e estratégia
  9px mono CAPS, entreletra 2.5px         16px sans peso 500, caixa normal
```

### Cor — corrigir um token, não repintar

As cores semânticas passam todas AA e codificam estado real: ficam como estão.

```
--o-dim   escuro  #4a4a68 → #8a8aa8   (2.14–2.35 → 5.10–5.97)  ✅ AA nos 4 fundos
--o-dim   claro   #a4a4bc → #64647e   (2.17–2.44 → 4.71–5.73)  ✅ AA nos 4 fundos
--o-faint novo    recebe os valores antigos de --o-dim
```

`--o-faint` existe só para o que é decorativo e não carrega informação (a seta `›`,
separadores). **Nenhum texto com significado volta a usá-lo** — é essa regra que
impede o problema de regressar.

### Tipografia — uma face a menos, não uma a mais

Decidido com o utilizador: trocar a mono por uma sans nas etiquetas, selos e botões.
Retipar a página toda foi posto de lado (a Playfair a 26px lê-se bem e não faz parte
do problema medido).

| face | papel | muda? |
|---|---|---|
| Playfair Display | só o título do painel, 26px | **fica** |
| Literata | prosa: descrições de painel, texto de ajuda | **fica** |
| DM Mono | etiquetas, selos, botões, contagens | **sai** |
| IBM Plex Sans | tudo o que é dado e controlo | **entra** |

A mono sai porque não acrescenta nada a uma etiqueta e é parte do problema a 8px. A
IBM Plex Sans entra por quatro razões deste ecrã: cobertura de diacríticos
portugueses a 12–14px, algarismos tabulares para as contagens ("3 de 7 preenchidas"),
pesos 300–600 para fazer hierarquia sem aumentar corpo, e desenho para interface de
produto técnico. **Famílias carregadas: 3 → 3** — sem crescimento de payload.

### Escala — piso rígido de 12px

```
--o-fs-display  26px   título do painel (um por ecrã)
--o-fs-xl       19px   reservado
--o-fs-lg       16px   valor do card + título de secção
--o-fs-base     14px   corpo, descrições, etiqueta de interruptor
--o-fs-sm       13px   linha secundária (sub)
--o-fs-xs       12px   PISO: selos, tags. Nada abaixo disto.
```

Piso atual: 7px. É a mudança isolada de maior efeito.

### O que não entra

Sem sombras novas, sem gradientes, sem raios uniformes, sem cards adicionais, sem
animações novas. A `o-fade-in` fica (responde a uma ação do utilizador) mas passa a
respeitar `prefers-reduced-motion`, que hoje ignora.

> **Âmbito de ecrãs:** `orion.css` tem escopo `.orion-shell`. Afeta **só três**
> páginas: `AiProfile.tsx`, `TiposAgentes.tsx` e `DebugAiProfile.tsx`. O Kanban, o
> Dashboard e o resto do CRM usam `src/index.css` e não são tocados.

---

## Plano de Implementação

### Fase 1 — `orion.css`: tokens, escala e classes

**Objetivo:** corrigir o contraste e a escala na raiz, onde isso resolve as 10
camadas de uma vez (são classes, não estilos inline).

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/styles/orion.css` | `--o-dim` corrigido nos dois temas; `--o-faint` novo; variáveis de escala; família das classes de dado → IBM Plex Sans; ~25 classes passam a usar a escala; sai `text-transform: uppercase` e a entreletra larga; bloco `prefers-reduced-motion` |
| `frontend-crm/index.html` | `DM+Mono` → `IBM+Plex+Sans` no link do Google Fonts |
| `frontend-crm/tailwind.config.ts` | alias `orion-mono` → `orion-data` (não havia uso no código) |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `bec17e5f` | escala tipográfica e contraste AA na base do Orion |

**Detalhes do commit `bec17e5f`:** 29 edições em `orion.css`, aplicadas e validadas
por script. Além do planeado, apareceu uma falha que o diagnóstico inicial não
tinha medido — ver abaixo.

#### Achado durante a Fase 1: os selos do tema claro também falhavam

O diagnóstico inicial mediu o contraste contra três fundos (`--o-bg`, `--o-s1`,
`--o-s2`) e concluiu que só `--o-dim` falhava. Ao medir também o caso real dos
selos — texto sobre o seu **próprio fundo translúcido** composto sobre o card —
apareceram três falhas no tema claro:

| selo | sobre `s1` | sobre `s2` (hover do card) |
|---|---|---|
| `badge-warn` "Parcial" | 4.63 | **4.16 ❌** |
| `badge-miss` "Pendente"/"Crítico" | **4.44 ❌** | **3.98 ❌** |

Agravante: `.o-edit-card:hover` muda o fundo para `--o-s2`, portanto **passar o
rato por cima do card tornava o selo menos legível**.

Correção: `--o-warn` `#8f6309` → `#855c08` e `--o-hot` `#c1432a` → `#b03d26` no
tema claro, com os respetivos `-dim` e `-b`. Matiz e saturação mantidas — só mais
fundos. É o mínimo que passa AA; valores intermédios foram testados e não chegam.
Resultado: todos os pares passam, mínimo 4.56.

> `--o-s3` ficou fora da verificação por não ser superfície de texto: só pinta a
> calha do `.o-slider` e o fundo do `.o-toggle`, e nenhum componente o usa.

### Fase 2 — primitivas partilhadas (`src/components/agente/ui/`)

`EditCard.tsx` (valor 13→16px, peso 500), `SectionHeader.tsx` (`SectionTag` 8→12px,
sai de `--o-dim`), `PanelChrome.tsx` (descrição 12.5→14px), `ToggleRow.tsx`
(13→14px / 11→13px), `OptCard.tsx`, `SliderField.tsx`, `TagField.tsx`,
`ModalBase.tsx`, `DrawerBase.tsx`.

### Fase 3 — `src/pages/AiProfile.tsx`

Topbar (botões `fontSize: 8` → 12px; breadcrumb sai de `--o-dim`), `SpyAgentCTA`
(11–12px → 13–14px), mensagem de carregamento, e a grelha `repeat(3,1fr)` →
`repeat(auto-fit, minmax(260px, 1fr))`.

### Fase 4 — as três camadas pesadas

`CamadaQualificacao.tsx` (81), `CamadaFluxoVenda.tsx` (80),
`CamadaConhecimento.tsx` (72) — 233 dos 399 tamanhos.

### Fase 5 — camadas e painéis restantes

`KnowledgeIngestPanel` (21), `CamadaIdentidade` (15), `AgentExportImportPanel` (15),
`ServicePricingTables` (14), `ConexaoNumero` (14), `BusinessInfo` (14),
`CustomVariablesManager` (12), `CamadaConhecimentoWizard` (11), `VariablePicker` (7),
`CamadaPipeline` (7), `CamadaFollowup` (5), `VariableTextarea` (4),
`CamadaOferta` (4), `FieldHelp` (2), `CamadaApresentacao` (2).

---

## Checks de Validação

### Cenário A1 — Nenhum texto abaixo de 12px
- [ ] `grep -rn 'fontSize: \(7\|8\|9\|10\|11\)\b' src/components/agente/ src/pages/AiProfile.tsx` devolve zero
- [ ] `grep -n 'font-size: \([0-9]\|1[01]\)px' src/styles/orion.css` devolve zero

### Cenário A2 — Contraste AA em todos os pares de texto
- [ ] Script de contraste relido contra os tokens finais: zero pares abaixo de 4.5
- [ ] `--o-faint` não aparece em nenhuma regra de texto com significado

### Cenário A3 — Build e tipos sem erro novo
- [ ] `npx tsc --noEmit` sem erros
- [ ] `npm run build` conclui

### Cenário P1 — Os 10 painéis legíveis nos dois temas (ecrã)
- [ ] Capturar Resumo + ①–⑧ + Conexão, tema escuro e claro, em `main` e na branch
- [ ] Confirmar nas capturas: etiqueta legível em todos os cards, valor dominante,
      selos de estado como única cor saturada

### Cenário P2 — Grelha reflui em janela estreita
- [ ] Reduzir a janela a ~700px no painel Resumo
- [ ] Confirmar: os cards refluem em vez de espremer em 3 colunas fixas

### Cenário M1 — Leitura confortável (manual, com o utilizador)
- [ ] Percorrer os 8 separadores de camada + Resumo + Conexão nos dois temas
- [ ] Confirmar que se lê tudo sem esforço

---

## Ajustes Possíveis Pós-Implementação

- `--o-fs-xl` (19px) fica declarado mas sem uso — só ganha dono se aparecer um nível
  intermédio de título.
- O `o-fade-in` dispara a cada troca de painel; se incomodar, encurtar de 0.25s.
