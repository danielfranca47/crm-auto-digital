# fix: ícones dos blocos da Camada 7 (M7)

**Status:** Checks fechados — pronto para graduar
**Autonomia:** manual
**Branch:** `fix/m7-icones-blocos-camada-7`
**Origem:** `docs/plans/ai-profile-pagina-melhorias-futuras.md` → M7 (prioridade BAIXA)

---

## Diagnóstico

`frontend-crm/src/components/agente/CamadaFluxoVenda.tsx` desenhava emoji como
texto em 28 sítios, entre 14 e 20px. Dois grupos:

1. **Ícones de tipo de bloco** (`BLOCK_META[...].icon`) — 💬 🚀 🔕 🧠 🔗 🧭 ✉️ 🎵
   ➡️ 🌐 🔀 ⏳ — mais os 4 do pré-visualizador de mídia (📄 🎬 🎵 📎).
2. **Glifos de interface** do mesmo ficheiro — ✕ (7 botões), ✓, 📎, ⚡ (3), ⚠ (2).

Porque é problema:

- **É um segundo vocabulário de ícones**, a viver ao lado do `LAYER_META`
  (`layerMeta.tsx`), com outro desenho, outro peso e outro alinhamento vertical.
- **Um emoji não é desenhado pela aplicação.** Quem o desenha é o sistema
  operativo: o mesmo bloco não se parece no Windows do cliente, no Mac e no
  telemóvel. Nenhum token do Orion lhe toca — nem cor, nem traço. O bloco já tem
  uma cor (`meta.color`, na moldura, no selo e na linha vertical) e o ícone era a
  única peça do card que não a conseguia vestir.

A regra já estava escrita em `docs/architecture/agents.md`, secção "Tipografia e
cor": *"Ícones são do `lucide-react` (…). Nos glifos de interface não entra texto
a fazer de ícone."* O ficheiro inteiro era a excepção.

**Âmbito** (confirmado com o utilizador antes de começar): os dois grupos, numa
só passagem — deixar o segundo mantinha o mesmo defeito vivo no mesmo ecrã e
obrigava a um segundo ciclo de validação visual do mesmo painel.

**Não entra neste trabalho** (defeitos reais, de outra natureza, para `docs/plans/`):

- `BLOCK_TYPE_LABELS` duplica `SALES_FLOW_BLOCK_TYPE_LABELS` de `types/agente.ts`.
- `BlockRow` mostra `block.typeId.replace(/_/g, ' ')` — `snake_case` cru — em vez
  do rótulo legível.

---

## Fase 1 — Mapa de ícones e substituição (única)

**Commits:** `532e9968` (substituição) + `_a registar_` (correções vindas do
teste de ecrã — a validação da fase encontrou mais glifos e um ícone mal
escolhido; ver "O que o teste de ecrã encontrou a mais")

### Ficheiro novo: `frontend-crm/src/components/agente/blockMeta.tsx`

Vizinho do `layerMeta.tsx` e com a mesma forma — é o padrão que o M7 manda
seguir. O `BLOCK_META` e o `BLOCK_TYPE_LABELS` saem de `CamadaFluxoVenda.tsx`
(1935 linhas) e passam a viver aqui, com o comentário de cabeçalho a explicar a
escolha de cada ícone.

Exporta `BLOCK_META` (com `Icon: LucideIcon` no lugar de `icon: string`),
`BLOCK_TYPE_LABELS`, `BlockIcon` e `MediaIcon`.

| Tipo de bloco | Antes | Agora | Porquê |
|---|---|---|---|
| `kw_trigger` | 💬 | `WholeWord` | é literalmente uma palavra, emoldurada |
| `phase_trigger` | 🚀 | `CirclePlay` | arranca sozinho ao entrar na fase |
| `no_reply_trigger` | 🔕 | `MessageSquareDashed` | a resposta que não chegou |
| `intent_trigger` | 🧠 | `Brain` | a IA lê a conversa e conclui |
| `block_trigger` | 🔗 | `Link2` | encadeado ao bloco de antes |
| `orientacao` | 🧭 | `Compass` | mantém a metáfora, agora desenhada pela app |
| `mensagem` | ✉️ | `MessageSquare` | o canal é WhatsApp: balão, não envelope |
| `midia` | 🎵 | `Paperclip` | envia ficheiro de qualquer tipo, não só áudio |
| `avancar_fase` | ➡️ | `ArrowRightToLine` | move o lead até à fase seguinte |
| `webhook` | 🌐 | `Webhook` | o `lucide` tem o ícone com esse nome |
| `condicao` | 🔀 | `Split` | o caminho que se divide |
| `espera` | ⏳ | `Hourglass` | mantém a metáfora |

Mídia: `pdf → FileText`, `video → Film`, `audio`/`myaudio`/`ptt` → `AudioLines`,
resto → `Paperclip`.

### `CamadaFluxoVenda.tsx`

Cada `<span style={{ fontSize: N }}>{meta.icon}</span>` passou a
`<BlockIcon typeId={…} size={…} />`, sem o `fontSize` nem o `lineHeight` (que
existiam só para domar o emoji). Os tamanhos colapsaram de quatro (15, 16, 18,
20) para dois: **16px** nas listas e linhas de bloco, **18px** nos cards de
escolha de tipo e nos cabeçalhos de gatilho.

Glifos de interface: `✕ → X`, `✓ → Check`, `📎 → Paperclip`, `⚡ → Zap`,
`⚠ → AlertTriangle` — os nomes que o resto do repositório já usa
(`BusinessInfo.tsx`, `SpyAgentSetup.tsx`, `LeadCardDialog.tsx`).

Os botões que eram só um `✕` ganharam `aria-label`: o ícone é `aria-hidden` e sem
ele o botão ficava sem nome acessível.

### O que o teste de ecrã encontrou a mais

Três coisas que a varredura inicial não tinha apanhado, corrigidas na mesma fase:

1. **`▼`/`▲` a abrir e fechar cada fase** (`CamadaFluxoVenda.tsx`). A primeira
   varredura não cobria as Formas Geométricas (U+25A0–U+25FF). → `ChevronDown` /
   `ChevronUp`. Foi o teste a tentar clicar na fase que deu com ele.
2. **`← Voltar` e `Próximo →`** nos rodapés do construtor de regras — o caso que
   `agents.md` nomeia à letra ("o 'Voltar' do `PanelFooter` (…) leva `ArrowLeft`").
   → `ArrowLeft` / `ArrowRight`.
3. **`⚡ Gatilho`, `🎯 Ação`, `🔀 Lógica`** — as etiquetas das abas do modal de
   blocos, em `types/agente.ts` e não neste ficheiro, por isso fora da varredura.
   Só a Camada 7 usa `SALES_FLOW_BLOCK_CATEGORIES`. O emoji saiu e o rótulo ficou
   texto: a aba já vem tingida pela cor da categoria.

**Uma troca de ícone depois de ver o ecrã:** o `kw_trigger` tinha ficado com
`WholeWord`, que o `lucide` desenha como as letras "ab" sublinhadas. Ao lado de
ícones a sério lia-se como texto miúdo — um ícone feito de letras derrota o
objetivo. Passou a `MessageSquareQuote` (balão com aspas): fica na família da
conversa, distingue-se do `mensagem` (balão liso) e do `no_reply_trigger` (balão
tracejado), e diz o que o gatilho é — uma palavra dita pelo lead.

**Observação, sem ação:** no tema claro, o traço dos ícones de `orientacao`
(`#6ee7b7`) e `espera` (`#94a3b8`) fica suave sobre branco. Não é falha de
acessibilidade — o ícone é `aria-hidden` e o rótulo ao lado, na mesma cor mas a
peso 700, carrega a informação. Fica registado caso incomode na utilização real.

### Como foi testado

`puppeteer-core` com a API simulada (`:8000`/`:8001` intercetados), Vite próprio
da worktree na porta 5180, perfil de Chrome temporário. Semeados 17 blocos — um
de cada um dos 12 tipos, mais um grupo sem gatilho, uma Lógica de Ramificação com
dois caminhos, um bloco com dependência partida e 3 regras legadas — para que
cada ícone e cada aviso aparecesse ao menos uma vez. Medido o
`getComputedStyle().width` de cada `svg.lucide` e varrido o texto renderizado à
procura de emoji, em vez de confiar na leitura do código.

### Relatório em linguagem simples

A página **Fluxo de Venda** (Camada 7) usava emoji como ícones: o balão de fala
do gatilho de palavra-chave, o foguete, a bússola, a ampulheta, e por aí fora.
Um emoji não é desenhado pelo CRM — é desenhado pelo Windows, pelo Mac ou pelo
telemóvel de quem está a olhar. Resultado: a mesma página mostrava desenhos
diferentes a cada cliente, com pesos e alinhamentos diferentes, e nenhum deles
respeitava as cores do design do produto.

Agora cada tipo de bloco tem um ícone desenhado pela aplicação, igual em toda a
parte, **e com a cor do próprio bloco** — a mesma cor que já estava na moldura,
no selo e na linha que liga as ações ao gatilho. O ícone deixou de ser a única
peça do card que não acompanhava o resto.

Aproveitei a mesma passagem para os outros símbolos da página que tinham o mesmo
problema: os `✕` de fechar e remover, o visto do ficheiro escolhido, o clipe do
"Escolher arquivo", o raio do "Sempre ao entrar na fase" e os triângulos de
aviso. Fazê-lo noutra altura obrigaria a rever o mesmo ecrã duas vezes.

Mudou também uma coisa que não se vê: os botões que eram só um `✕` passaram a
ter nome ("Remover bloco", "Fechar"). Antes, quem usa leitor de ecrã ouvia
"botão" e mais nada.

**O que não mudou:** nenhum comportamento. Os mesmos blocos, as mesmas cores, as
mesmas regras, os mesmos cliques. Só o desenho dos ícones.

### Checks

- [x] `npx tsc --noEmit` passa no `frontend-crm` — 22/12/2026, sem erros
- [x] Zero emoji em `CamadaFluxoVenda.tsx` e `blockMeta.tsx` — 22/12/2026
- [x] Os 3 pickers de tipo de bloco mostram os 12 tipos com ícone de traço — 22/12/2026: 62 `svg.lucide` no ecrã, 0 emoji
- [x] Uma fase com gatilho + ações + Lógica de Ramificação: alinhamento vertical
      do ícone contra o rótulo em cada densidade — 22/12/2026: 56 ícones, centrados
      contra as duas linhas (rótulo + resumo) nas três densidades
- [x] Bloco de Mídia: ficheiro carregado e lista da base de conhecimento
      (`MediaPreviewChip` e o `Check`) — 22/12/2026: `FileText`/`Film`/`AudioLines`
      nas caixas de 40px; ao escolher um ficheiro o `Check` aparece (16px: 23→24)
- [x] Tema claro **e** escuro — 22/12/2026: as duas voltas completas, 0 erros de consola, 0 emoji (ver observação acima sobre o tema claro)
