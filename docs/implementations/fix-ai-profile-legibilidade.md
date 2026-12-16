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

`AgentExportImportPanel` (28), `KnowledgeIngestPanel` (24), `BusinessInfo` (21),
`ConexaoNumero` (17), `CamadaConhecimentoWizard` (15), `ServicePricingTables` (15),
`CamadaIdentidade` (15), `CustomVariablesManager` (12), `CamadaPipeline` (8),
`VariablePicker` (7), `CamadaFollowup` (5), `CamadaOferta` (4),
`VariableTextarea` (4), `CamadaApresentacao` (3).

### O mapa de tamanhos das Fases 4 e 5

Aplicado por script, preservando a hierarquia que o autor já tinha:

```
7  8  9  9.5  10  10.5   ->  --o-fs-xs    (12px)  rótulos, selos
11  11.5                 ->  --o-fs-sm    (13px)  linha secundária
12  12.5  13  13.5       ->  --o-fs-base  (14px)  corpo
14 e acima               ->  inalterado
```

Antes, 11px e 12px faziam sozinhos o trabalho de rótulo, corpo e valor — daí
não haver hierarquia. Agora são três níveis distintos, e os títulos de 15–20px
que já existiam ficam como estão, no topo.

---

## Commits

| Fase | Commit | O que foi implementado |
|---|---|---|
| 1 | `bec17e5f` | tokens, escala e ~25 classes em `orion.css`; fontes no `index.html` |
| 2 | `ecdb34ff` | as 9 primitivas partilhadas de `ui/` + `FieldHelp` |
| 3 | `638f26cc` | topbar, CTA, carregamento e as 6 grelhas de `AiProfile.tsx` |
| 4 | `b1a7fe2a` | Qualificação, Conhecimento e Fluxo de Venda (271 alterações) |
| 5 | `d4ce790b` | as 14 camadas e painéis restantes (210 alterações) |
| 6 | `2e2268d0` | maiúsculas forçadas e entreletra larga, achadas pelo teste de ecrã |

Total: **481 declarações de tamanho mapeadas**, 54 usos de classe renomeados e
**56 maiúsculas forçadas removidas**.

### Fase 6 — o que o teste de ecrã apanhou

As capturas mostraram a correção a meio. A Fase 1 tinha tirado as maiúsculas e a
entreletra de 2–3px **das classes**, mas sobravam **56 declarações inline** que o
mapa de tamanhos não tocava. Rótulos como `COMO O AGENTE COLETA INFORMAÇÕES` e
`FILTRO 1 · PERFIL E FIT` continuavam esticados a 12px — a 2px de entreletra num
corpo de 12px, as palavras deixam de se ler como palavras.

Os textos de origem já estavam em caixa normal: era só a CSS que os punha em
maiúsculas, por isso tirar o `textTransform` devolveu a caixa certa sem mexer no
texto. Exceções: `KnowledgeIngestPanel` tinha as maiúsculas na própria string
(`EXTRAINDO → CLASSIFICANDO → GRAVANDO`), reescrita em caixa normal, e
`BusinessInfo` usava `'uppercase' as const`, que o primeiro regex não apanhou.

**Mantidos de propósito:** o logotipo "Orion CRM" da topbar (é marca, não rótulo)
e a entreletra de 4px do código de emparelhamento do WhatsApp, que existe para se
conseguir transcrever caractere a caractere.

Ainda na Fase 6, duas correções que vieram da mesma leitura das capturas:

- **A grelha ficara com 4 colunas no desktop.** `minmax(260px, 1fr)` é pequeno
  demais para o painel de 1128px — cabiam 4 onde o original tinha 3. Passou a
  `minmax(300px, 1fr)`: 3 colunas no desktop, 2 a 700px, 1 em ecrã estreito.
- **O valor do card estava a herdar a serifada.** Passou a `.font-data-orion` —
  é o dado principal da página e ganha algarismos tabulares, que alinham as
  contagens. A linha `sub` por baixo fica na serifada, por ser explicação.
  Regra que daqui resulta: **o dado é sans, a explicação é serifada.**

---

## Checks de Validação

### Cenário A1 — Nenhum texto abaixo de 12px
- [x] `fontSize` inline abaixo de 12px em `src/components/agente/` + `AiProfile.tsx`: **0**
- [x] `font-size` abaixo de 12px em `src/styles/orion.css`: **0**
- **Validado em:** 16/12/2026 — contado por `grep`, era 399 antes

### Cenário A2 — Contraste AA em todos os pares de texto
- [x] Script lê os tokens do próprio `orion.css` e mede os 8 tokens de texto
      contra `--o-bg`/`--o-s1`/`--o-s2`, mais o texto dos 4 selos sobre o seu
      fundo translúcido composto: **zero pares abaixo de 4.5** (mínimo 4.56)
- [x] `--o-faint` só aparece em `.o-edit-arrow` — nenhuma regra de texto
- **Validado em:** 16/12/2026

### Cenário A3 — Build e tipos sem erro novo
- [x] `npx tsc --noEmit` — sem erros
- [x] `npm run build` — conclui em 12s; os dois avisos (importação do
      `admin-token` e tamanho do chunk) já existiam em `main`
- **Validado em:** 16/12/2026

### Cenário P1 — Os 10 painéis legíveis nos dois temas (ecrã)
- [x] 40 capturas: Resumo + ①–⑧ + Conexão, nos dois temas, nos dois modos de
      agente (`sdr_scheduler` mostra o painel ⑤, `direto` mostra o ⑥)
- [x] **Medição em runtime:** o teste lê `getComputedStyle().fontSize` de cada nó
      com texto próprio e visível, depois da CSS resolver. **0 textos abaixo de
      12px**, nos 10 painéis e nos dois temas. Distribuição aplicada pelo
      browser: 12px (642), 13px (174), 14px (282), 16px (156), 18px (2),
      20px (2), 22px (8), 26px (20)
- [x] Etiqueta legível em todos os cards; valor a 16px em sans com peso; selos de
      estado como única cor saturada
- **Validado em:** 16/12/2026 — puppeteer-core com API simulada e Chrome local

### Cenário P2 — Grelha reflui em janela estreita
- [x] 1440px → **3 colunas** (igual ao original)
- [x] 700px → **2 colunas**, card de 327px
- **Validado em:** 16/12/2026 — na primeira volta deu 4 colunas no desktop, o que
      levou à correção de `minmax` descrita na Fase 6

### Cenário M1 — Leitura confortável (manual, com o utilizador)
- [ ] Percorrer os 8 separadores de camada + Resumo + Conexão nos dois temas
- [ ] Confirmar que se lê tudo sem esforço
- **Pendente:** é o único check que exige o olho do utilizador

### Como repetir o teste de ecrã

O script foi temporário e não ficou no repo. Para o reconstruir, o que custou a
descobrir:

- `puppeteer-core` com o Chrome local (`C:/Program Files/Google/Chrome/...`),
  instalado com `npm i --no-save` para não sujar o `package.json`.
- Vite próprio na porta **5199** (5173, 8000 e 8001 são do utilizador), com
  `hmr: false` e a pasta atual em `frontend-crm`.
- `localStorage`: `crm_token` e `crm-theme`.
- **CORS:** `api-client.ts` faz `fetch` com `credentials: "include"`. Nesse modo o
  Chrome **recusa** `Access-Control-Allow-Origin: *` — tem de vir a origem exata
  mais `Access-Control-Allow-Credentials: true`, e o preflight só passa com
  `Access-Control-Allow-Headers: Authorization,Content-Type`.
- **`/me/entitlements` tem de devolver um produto `crm` com `status: "active"`**,
  senão `pickCrmSubscription` devolve `"none"` e a app mostra o ecrã de escolher
  plano em vez da página.

---

## Prompt de retomada

Para validar noutra conversa, colar isto:

```
Na branch fix/ai-profile-legibilidade (worktree
.claude/worktrees/fix/ai-profile-legibilidade) estão feitas as 5 fases de
docs/implementations/fix-ai-profile-legibilidade.md: a página /ai-profile foi
toda passada para uma escala tipográfica com piso de 12px e o contraste já
passa AA. Faltam os checks P1, P2 e M1 — as capturas de ecrã dos 10 painéis
nos dois temas, a grelha a refluir em janela estreita, e a leitura manual.
Testei e <o que aconteceu>. Marca os checks ou abre nova fase conforme o
resultado.
```

---

## Ajustes Possíveis Pós-Implementação

- **`TiposAgentes.tsx` e `DebugAiProfile.tsx` ficaram a meio.** Partilham o
  `orion.css`, por isso já herdaram a escala nas classes, mas os tamanhos inline
  delas continuam a 8–11px e ainda chamam `.font-mono-orion`. Ficaram de fora por
  serem outras páginas, não camadas desta. A exposição às classes que mudei é
  pequena e toda a favor: 3 `.o-btn` no Tipos de Agentes, 3 `.o-btn` + 6
  `.o-field-label` no Debug — nenhuma classe de título, portanto sem risco de
  desalinhar a estrutura. Quando forem passadas para a escala, apagar o alias
  `.font-mono-orion` de `orion.css`.
- `--o-fs-xl` (19px) fica declarado mas sem uso — só ganha dono se aparecer um
  nível intermédio de título.
- O `o-fade-in` dispara a cada troca de painel; se incomodar, encurtar de 0.25s.
- A `.o-badge-cold` tem a borda `rgba(104,152,232,0.22)` escrita à mão em vez de
  usar um token, por isso não acompanha o tema claro como as outras.
