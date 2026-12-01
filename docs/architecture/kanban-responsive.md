# Kanban — Layout Responsivo (Mobile)

Comportamento do quadro Kanban (`frontend-crm`) em diferentes tamanhos e
orientações de tela.

---

## Regra de layout

O container das colunas alterna entre vertical (empilhado) e horizontal
(lado a lado, com scroll) com base em **largura + orientação**, não só
largura:

```
isMobile (largura < 768px) && isPortrait (orientação retrato)
  true  → colunas empilhadas: flex-col, cada coluna w-full
  false → colunas lado a lado: flex-row + overflow-x-auto, cada coluna w-72
          (cobre desktop e mobile em paisagem)
```

- `useIsMobile()` e `useIsPortrait()` — `frontend-crm/src/hooks/use-mobile.tsx`.
  `useIsPortrait()` usa `matchMedia('(orientation: portrait)')` com listener
  de `change`, reagindo a rotação do dispositivo em tempo real.
- `stackVertical = isMobile && isPortrait` — calculado em
  `frontend-crm/src/components/KanbanBoard.tsx` e passado como prop
  `fullWidth` para `KanbanColumn` (`frontend-crm/src/components/KanbanColumn.tsx`),
  que decide `w-full` vs. `w-72 flex-shrink-0`.
- No modo empilhado (retrato), cada coluna pode ser colapsada/expandida
  manualmente (ver "Colapso de colunas", abaixo). Cada coluna mantém seu
  próprio scroll interno vertical quando expandida (no modo empilhado, até
  `calc(100vh - 200px)`).
- A lógica de drag-and-drop (`@dnd-kit`, sensors, `closestCorners`) não muda
  entre os modos — só a direção do flex container e a largura da coluna.

## Scroll: só o quadro desliza para o lado

- **Largura:** a coluna de conteúdo do `AppShell` (`App.tsx`) tem `min-w-0`. Sem
  isso cresce até caberem todas as colunas, e o cabeçalho desliza com a página.
- **Altura (lado a lado):** o quadro ocupa `100svh` menos a barra do menu (`3rem`),
  com mínimo de `32rem`. As colunas preenchem essa altura e a lista de leads
  desliza dentro delas, por isso a barra horizontal fica sempre visível no
  computador (`.kanban-scrollbar` em `index.css`: 12px, token `primary`). Um aviso no topo (consumo, WhatsApp) faz a página deslizar na
  vertical o tamanho do aviso.
- **Arrastar o fundo (lado a lado):** `useDragScroll` (`src/hooks/`) desliza o quadro
  ao arrastar com o rato o espaço entre colunas, o título ou a área vazia de uma
  coluna. Ignora cartões (`.lead-card`, que são do `@dnd-kit`), controlos e barras de
  scroll; começa após 4px. Por toque vale o deslize nativo. O quadro tem
  `select-none`, para o arrasto não selecionar texto.
- **Empilhado:** altura livre; a página desliza na vertical.
- O cartão é `relative` para conter o texto `sr-only` da barra de etapas: solto,
  esse texto escapa ao `overflow` do quadro e alarga a página.

## Colapso de colunas (retrato mobile)

Só disponível quando `stackVertical` é `true` (retrato mobile) — em
desktop e paisagem não existe botão de colapso, colunas sempre mostram todo
o conteúdo.

- `useCollapsedColumns()` — `frontend-crm/src/hooks/useCollapsedColumns.ts`.
  Guarda o `Set` de ids de colunas colapsadas, persistido em `localStorage`
  (chave `"kanban:collapsedColumns"`) — preferência por navegador/
  dispositivo, não sincronizada entre aparelhos, não passa pelo backend.
  Expõe `isCollapsed(id)`, `toggle(id)` e `expand(id)` (idempotente).
- Todas as colunas começam **abertas** por padrão — nenhuma colapsa
  automaticamente (ex.: por estar vazia).
- `KanbanColumn.tsx`: prop `collapsible` (= `stackVertical`) controla se o
  botão de colapso (chevron) aparece no cabeçalho; `isCollapsed` esconde o
  bloco de leads (o cabeçalho com título e contagem continua sempre
  visível). O `useDroppable` (`setNodeRef`) fica no wrapper externo da
  coluna (não só no bloco de leads), para a coluna continuar sendo uma área
  de drop válida mesmo colapsada.
- Auto-expand durante drag: `KanbanBoard.tsx` → `handleDragOver` chama
  `expand(overColumn.id)` sempre que `stackVertical` é `true` e o ponteiro
  está sobre uma coluna — se ela estiver colapsada, expande sozinha para
  revelar o conteúdo antes do drop.

## Coluna vazia

Mostra o `emptyHint` da coluna (`src/data/mockData.ts`, onde vivem as colunas do
quadro). Com pesquisa ativa, mostra "Nenhum lead corresponde à pesquisa".

## Header (`CrmHeader.tsx`)

Usa `flex-wrap` (Tailwind, sem JS). É o mesmo na Prospecção e no Assistente IA.

- Abaixo de `xl` a busca (`SearchAutocomplete`) tem linha própria, por último
  (`order-3`); a partir de `xl` partilha a linha com o título e os botões.
- Abaixo de `2xl` "Dashboard de Métricas" mostra só o ícone, com `aria-label`.
- Fixo no topo (`sticky`), exceto em ecrãs com até 500px de altura (telemóvel
  deitado), onde taparia boa parte do quadro.

## Campo de observações (`LeadCard.tsx`)

O parágrafo de observações e o nome usam `line-clamp-2
[overflow-wrap:anywhere]`: limita a 2 linhas visíveis e quebra palavras/URLs
longas sem espaço. `anywhere` (e não `break-words`) porque também reduz a
largura mínima do texto: no modo empilhado, onde a coluna é `w-full`, uma URL
longa alargaria a página inteira.

## Ordem do conteúdo do cartão (`LeadCard.tsx`)

Nome e ações → pendências → barra de etapas → observações → telefone, origem e
última atualização. Só aparece o que existe no lead.

| Pendência | Fonte | Ao clicar |
|---|---|---|
| Notificação não lida, uma linha por tipo | `notificationTypesByLead` (`useNotifications`) | `followup_paused_by_reply` abre `/follow-ups?leadId=`; os outros tipos abrem o lead |
| Compromisso ("hoje, 15:00") | `lead.nextScheduledAction`, no fuso do negócio (`useBusinessTimezone`, lido uma vez em `KanbanBoard`) | — |
| Follow-up ("2 de 3 enviados") | `lead.followup_contract`, só na coluna `follow-up` | — |

- Os textos de data vivem em `src/lib/leadCardDates.ts`. "Atualizado há N dias"
  mede a última alteração do lead (`lastMovement`, UTC), não o silêncio do cliente.
- O cartão inteiro é arrastável por rato, toque e teclado: os controlos dentro
  dele param a propagação desses eventos para não iniciar um arrasto.
- O efeito de levantar de `.lead-card:hover` é anulado aqui
  (`hover:transform-none`) e continua na Prospecção, que partilha a classe.
