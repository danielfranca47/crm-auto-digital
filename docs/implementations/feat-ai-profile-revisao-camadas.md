# Revisão camada por camada da página AI Profile

**Branch:** `feat/ai-profile-revisao-camadas`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

A página `AiProfile.tsx` e os 9 componentes de camada em `frontend-crm/src/components/agente/`
somam 13.382 linhas e ficaram difíceis de usar e de manter. O utilizador pediu uma revisão
camada por camada para tirar informação desnecessária e duplicada e garantir que cada campo é
editado pelo controlo certo, **sem tocar na lógica do backend**.

O diagnóstico mediu três causas no código, não por opinião:

1. As primitivas de UI estão escritas uma vez por camada em vez de uma vez no projeto.
2. O mesmo campo é explicado até três vezes ao utilizador, e vários selos de estado mostram
   sempre o mesmo valor, independentemente da configuração real.
3. Vários campos usam um controlo que não corresponde ao tipo de dado (hora como texto livre,
   lista de palavras como texto com vírgulas, select sem opção vazia sobre um campo vazio).

---

## Problemas Identificados (estado anterior)

### Primitivas duplicadas

1. **`EditCard` escrito 7 vezes:** `CamadaIdentidade.tsx:797`, `CamadaQualificacao.tsx:1416`,
   `CamadaPipeline.tsx:362`, `CamadaFollowup.tsx:478`, `CamadaApresentacao.tsx:423`,
   `CamadaOferta.tsx:295` e `SummaryCard` em `pages/AiProfile.tsx:764`. As diferenças entre
   elas são só props opcionais (`status`, `italic`, `critical`).
2. **`DrawerBase` escrito 6 vezes**, 5 delas byte a byte iguais; só a de
   `CamadaIdentidade.tsx:814` acrescenta `saveDisabled`.
3. **`ModalBase` 5 vezes** (a de `CamadaConhecimento.tsx:50` é a mais completa e já é exportada),
   **`OptCard` 4 vezes**, **`SliderField` 3 vezes** (diferem só no `minWidth` do valor),
   **`ToggleRow` 2 vezes** — mais 2 cópias feitas à mão dentro do JSX
   (`CamadaApresentacao.tsx:27` e `CamadaPipeline.tsx:303`).
4. **Markup repetido na casca:** banner de rascunho ×8 e cabeçalho de painel ×9 em
   `AiProfile.tsx`; cabeçalho de secção ×37 e `font-mono-orion` ×124, sempre com o mesmo
   objeto de estilo inline colado.

### Informação repetida ou falsa ao utilizador

5. **Explicação tripla:** `DrawerNome` (`CamadaIdentidade.tsx:26`) tem o tooltip "Este nome
   aparece em todas as mensagens…" e logo abaixo o hint "Este nome aparecerá em todas as
   mensagens enviadas." — a mesma frase duas vezes, mais o subtítulo do drawer.
6. **Selos que não informam:** 11 cards passam `status="ok"` fixo (4 em Apresentação, 3 em
   Pipeline, 2 em Follow-up, 2 no Resumo), por isso mostram sempre "Configurado".
7. **Indicador falso no Resumo:** `AiProfile.tsx:161` decide "Completa/Incompleta" da Camada 3
   por `config.media_fallback`, que nunca é vazio — logo diz sempre "Completa".
8. **Card com dado inexistente:** `AiProfile.tsx:532` tem `const phoneNumber = null`, passado a
   `CamadaPipeline`, que o mostra como "Número conectado" com selo verde "Conectado". A conexão
   real já tem o seu próprio painel (`ConexaoNumero`).
9. **Mesmo `sub` em dois cards diferentes:** "Nome do agente" e "Modo de identidade" dizem ambos
   "Como se apresenta ao lead" (`CamadaIdentidade.tsx:538` e `:545`).
10. **Vários cards para o mesmo destino:** "Preço âncora", "Garantia" e "Upsell" abrem o mesmo
    drawer (`CamadaOferta.tsx`); "Envio de dossiê" e "Número do operador" abrem o mesmo drawer
    (`CamadaApresentacao.tsx`).
11. **Cabeçalho igual ao card:** secção "Mídia do pitch" por cima do card "Mídia do pitch"; e
    quatro secções de Apresentação têm um único card numa grelha de 3 colunas.
12. **Código duplicado no JSX:** o botão "✦ Gerar com IA" e o bloco de erro estão escritos nos
    dois ramos do ternário `isSdr ? … : …` em `CamadaQualificacao.tsx`.

### Inputs que não combinam com o campo

13. **10 `<select className="o-input">`** em `CamadaFluxoVenda.tsx` — `.o-select` é que traz a
    seta e o `padding-right`; sem ela o campo fica com a seta do browser e o texto por baixo dela.
14. **7 `<textarea className="o-input">`** (4 em Follow-up, 3 em Fluxo de Venda) — perdem
    `resize: vertical`, `min-height: 100px` e `line-height: 1.65` de `.o-textarea`.
15. **Hora como texto livre:** `followup_allowed_hours` é um `SuggestInput` com formato
    `HH:MM-HH:MM` sem validação, e o rótulo diz "(UTC)" enquanto a dica diz "fuso configurado na
    Camada 1" — contradizem-se. Já existe `<input type="time">` em `CamadaPipeline.tsx:219`.
16. **Select sem opção vazia sobre campo vazio:** `ticket_range` tem default `''`
    (`types/agente.ts:408`) mas é editado por um `<select>` de 5 faixas fixas
    (`CamadaQualificacao.tsx:905`): abrir o drawer e gravar escreve "Até R$ 500" sem escolha.
17. **Lista de palavras como texto com vírgulas:** as palavras-chave do gatilho em
    `CamadaFluxoVenda.tsx:265` são um input de texto, quando "Sinais de compra"
    (`CamadaQualificacao.tsx:982`) já resolve a mesma coisa com um campo de etiquetas.
18. **Booleanos com três metáforas diferentes:** 8 `<input type="checkbox">` crus em Fluxo de
    Venda, interruptor `o-toggle` nas outras camadas, e `OptCard` noutras — para o mesmo tipo
    de decisão.
19. **Toggle disfarçado de navegação:** o card "Nurture vs Descarte"
    (`CamadaFollowup.tsx:437`) tem a seta `›` dos cards que abrem drawer, mas ao clicar alterna
    um booleano.
20. **URL sem tipo:** `placeholder="https://..."` sem `type="url"` em `CamadaFluxoVenda.tsx:603`.
21. **Sem acesso por teclado:** `o-edit-card`, `o-opt-card` e `o-toggle` são `<div onClick>` —
    não recebem foco, não respondem a Enter/Espaço, não têm `role`.

---

## Abordagem

Sem direção visual nova: mantém-se o sistema Orion (`src/styles/orion.css`, variáveis `--o-*`).
O trabalho é usar as classes que já existem em vez de estilos inline, e escrever cada primitiva
uma só vez. Regras aplicadas igualmente a todas as camadas:

```
1. Uma explicação por campo
   subtítulo do drawer = o que o campo faz
   o-field-hint        = como preencher (formato/exemplo)
   FieldHelp           = só o que não cabe nos outros dois
2. Selo só quando reflete o valor real (status fixo sai)
3. Controlo certo para o dado
   hora → type="time" · nº com intervalo → slider com unidade · nº livre → type="number"
   URL → type="url" · telefone → type="tel" · 2–4 opções → OptCard · booleano → ToggleRow
   lista de palavras → campo de etiquetas (o-tag-wrap)
4. Classe certa: o-select / o-textarea / o-input
5. Cabeçalho de secção só quando agrupa mais do que um card
6. Teclado: <button> e role="switch" com foco visível
```

**Invariante em todas as fases:** nenhum ficheiro fora de `frontend-crm/`. Os nomes dos campos
de `AgentConfig`, o formato gravado (`followup_allowed_hours` continua `"HH:MM-HH:MM"`,
`followup_cadence` continua CSV de minutos) e as chamadas a `api.agente.saveConfig` ficam iguais.

---

## Plano de Implementação

### Fase 1 — Primitivas partilhadas (sem mudança visual)

**Objetivo:** escrever uma vez o que está escrito 7, 6, 5, 4, 3 e 2 vezes — sem mudar um pixel.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/agente/ui/` (novo) | `EditCard`, `DrawerBase`, `ModalBase`, `OptCard`, `SliderField`, `ToggleRow`, `SectionHeader` |
| `frontend-crm/src/styles/orion.css` | 3 classes para o rótulo que hoje é inline 124× (`o-eyebrow`, `o-card-label`, `o-panel-title`) — codifica valores já existentes |
| As 6 camadas com cópias + `pages/AiProfile.tsx` | Passam a importar de `ui/`; saem as definições locais |

Cada primitiva é a união das cópias: `status` indefinido não desenha selo (comportamento de
Apresentação/Oferta), `DrawerBase` leva `saveDisabled` (de Identidade), `ModalBase` leva
`saveLabel`/`wide` (de Conhecimento), `SliderField` leva a largura do valor como prop.
`EditCard`/`OptCard`/`ToggleRow` passam a `<button>`/`role="switch"` com foco visível.

**Critério de aceitação:** paridade visual total com `main`.

### Fase 2 — Casca da página (`pages/AiProfile.tsx`)

| Arquivo | O que muda |
|---|---|
| `pages/AiProfile.tsx` | Banner de rascunho ×8 → `<DraftBanner>`; rodapé ×8 → `<PanelFooter>`; cabeçalho ×9 → `<PanelHeader>`; os 8 painéis passam a uma tabela de configuração |

Sai a sobrancelha que repete o título ("Camada 1 · Identidade e estratégia" por cima de
"Identidade e estratégia") — a numeração fica só na navegação. Corrige-se o indicador falso da
Camada 3, saem os 2 `status="ok"` fixos e o card "Opt-out" do Resumo (o texto completo já está
em Camada 3). Sai a prop morta `onUpdate` de `PainelResumo` e o `const phoneNumber = null`.

### Fase 3 — Camada 1 · Identidade

Hints que repetem o tooltip em `DrawerNome`, `DrawerGoals` e `DrawerHandoff`; `sub` repetido
entre "Nome do agente" e "Modo de identidade"; `DrawerEmpresa` com `<input>` cru enquanto os
irmãos usam `SuggestInput`; `DrawerTimezone` sem opção vazia; `response_style` editável aqui e
em Camada 2 (fica em Camada 2, aqui vira linha de leitura); `slice(0,50)+'…'` repetido 9× vira
utilitário.

### Fase 4 — Camada 2 · Qualificação

"Gerar com IA" e o bloco de erro escritos nos dois ramos do ternário; `DrawerTicket` sem opção
vazia; `DrawerTexto` sem `<label>`; "Score mínimo · x/12" sem dizer de onde vem o 12; `help` dos
`FiltroCard` a repetir o `sub` em modo passivo.

### Fase 5 — Camada 3 · Pipeline

Sai a "Seção 0 · Conexão do número" (card falso); "Seção 1" perde o número; o card "Receber
áudio" diz a mesma coisa três vezes (valor, `sub` e rótulo do interruptor); saem 3 `status="ok"`.

### Fase 6 — Camada 5 · Apresentação

5 cabeçalhos para 7 campos → 2 secções; "Envio de dossiê" + "Número do operador" → 1 card;
`ModalSessionDuration` + `ModalSessionBuffer` → 1 modal; `DrawerBriefing` com rótulo triplo no
interruptor; "Horários de atendimento" explicado 3×; textarea com classe errada; 4 `status="ok"`.

### Fase 7 — Camada 6 · Oferta

Cabeçalhos iguais ao card único; 3 cards para o mesmo drawer → 1; tooltip + frase a dizer o
mesmo no bloco do webhook; `alert()`/`window.confirm()` → `useToast` + `AlertDialog`.

### Fase 8 — Camada 8 · Follow-up

"Seção 0…4" sem ser sequência; "Nurture vs Descarte" como toggle, não como navegação; horário
permitido → dois `type="time"` (mesma string gravada); cadência CSV com pré-visualização legível;
`value`/`sub` invertidos no card "Follow-up avançado"; 4 textareas com classe errada; pt-PT →
pt-BR; variáveis com prefixo `_` que afinal são usadas.

### Fase 9 — Camada 7 · Fluxo de Venda

Dentro de `BlockForm` (linhas 218–744): 10 selects e 3 textareas com classe errada; 8 checkboxes
e 2 radios → primitivas partilhadas; palavras-chave → campo de etiquetas (mesma string gravada);
URL sem `type="url"`; campos de espera sem limite nem unidade.

### Fase 10 — Camada 4 · Conhecimento

Só apresentação (é a camada que fala com o servidor): `ModalBase` vem das primitivas, classes
certas nos selects/textareas das linhas 221–525, e revisão da repetição entre `FunnelProgressBar`,
`GuidedSectionCard` e o selo de "críticas preenchidas" que também aparece no Resumo.

---

## Checks de Validação

### Cenário P1 — Paridade visual da Fase 1
- [ ] Capturar os 10 painéis (Resumo, ①–⑧, Conexão) em `main` e na branch
- [ ] Confirmar: nenhuma diferença visual depois de extrair as primitivas
- **Pendente**

### Cenário P2 — Nenhum selo mente
- [ ] Conta nova, sem nada configurado: confirmar que nenhum card mostra "Configurado"
- [ ] Preencher um campo de cada camada: o selo muda só nesse card
- [ ] Camada 3 no Resumo deixa de dizer sempre "Completa"
- **Pendente**

### Cenário P3 — Cada campo abre e grava pelo controlo certo
- [ ] Percorrer os drawers e modais das 9 camadas: abrir, mudar, gravar
- [ ] Confirmar: horário de follow-up com dois seletores de hora grava `"HH:MM-HH:MM"`
- [ ] Confirmar: abrir e gravar o drawer do ticket médio **sem escolher** não grava faixa nenhuma
- [ ] Confirmar: palavras-chave do gatilho gravam a mesma string de antes
- **Pendente**

### Cenário P4 — O payload gravado não mudou
- [ ] Antes de cada fase: copiar o JSON de `saveConfig` do DevTools
- [ ] Depois da fase: repetir e comparar — as chaves e os formatos têm de ser idênticos
- **Pendente**

### Cenário P5 — Teclado e foco
- [ ] `Tab` percorre cards, opções e interruptores
- [ ] `Enter`/`Espaço` abrem o card e alternam o interruptor
- [ ] O foco é visível em todos eles
- **Pendente**

### Cenário P6 — Tipos e build
- [ ] `npx tsc --noEmit` igual ou melhor que em `main` (há avisos pré-existentes)
- [ ] `npm run lint` igual ou melhor que em `main`
- [ ] `npm run build` passa
- **Pendente**

---

## Ajustes Possíveis Pós-Implementação

- Dividir `CamadaFluxoVenda.tsx` (1937 linhas) e `CamadaQualificacao.tsx` (1772 linhas) em
  módulos — fora do alcance desta revisão.
- "Horários de atendimento do profissional" continua texto livre porque alimenta o prompt;
  um construtor estruturado mudaria o formato que a LLM recebe.
- `followup_first_offset` (slider) e o primeiro valor de `followup_cadence` (CSV) parecem
  sobrepor-se; confirmar com o backend qual vence antes de mexer na UI.
