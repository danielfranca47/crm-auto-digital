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

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `b4c99f04` | ui/ com as 7 primitivas; as 6 camadas, a página e o Conhecimento passam a importá-las |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** cada uma das nove camadas trazia a sua própria cópia dos mesmos
componentes — o card de campo estava escrito sete vezes, o painel lateral seis,
a caixa de opções cinco. Corrigir um detalhe obrigava a repetir a correção
ficheiro a ficheiro, e as cópias já tinham divergido entre si.

**Agora:** cada um desses componentes existe uma só vez, em
`frontend-crm/src/components/agente/ui/`. A página continua exatamente igual,
com duas melhorias que vêm de graça: os cards e os interruptores passaram a
funcionar com o teclado (Tab para percorrer, Enter ou Espaço para abrir), e o
realce ao passar o rato, que estava desligado nas camadas Pipeline, Follow-up,
Apresentação e Oferta, voltou a funcionar em todas.

**Para validar:** Cenário P1 (paridade visual), P5 (teclado) e P6 (tipos e build).
Tipos: 0 erros. Lint: 6 avisos/erros, exatamente os mesmos que em `main`. Build: passa.

### Fase 2 — Casca da página (`pages/AiProfile.tsx`)

| Arquivo | O que muda |
|---|---|
| `pages/AiProfile.tsx` | Banner de rascunho ×8 → `<DraftBanner>`; rodapé ×8 → `<PanelFooter>`; cabeçalho ×9 → `<PanelHeader>`; os 8 painéis passam a uma tabela de configuração |

Sai a sobrancelha que repete o título ("Camada 1 · Identidade e estratégia" por cima de
"Identidade e estratégia") — a numeração fica só na navegação. Corrige-se o indicador falso da
Camada 3, saem os 2 `status="ok"` fixos e o card "Opt-out" do Resumo (o texto completo já está
em Camada 3). Sai a prop morta `onUpdate` de `PainelResumo` e o `const phoneNumber = null`.

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `c6c70afc` | `LayerPanel` como casca única dos 10 painéis; correção dos selos falsos do Resumo |

### Relatório da Fase 2 — o que mudou na prática

**Antes:** cada um dos dez painéis repetia a mesma moldura — aviso de rascunho,
título, descrição e rodapé com "Salvar" e "Voltar". O rodapé oferecia os mesmos
dois botões que o aviso de rascunho logo acima, e o título vinha duas vezes:
"Camada 1 · Identidade e estratégia" por cima de "Identidade e estratégia".

**Agora:** a moldura é escrita uma vez. A numeração das camadas fica só na
navegação lateral, onde serve para orientar; dentro do painel fica o nome. O
rodapé duplicado saiu — as ações continuam no aviso de rascunho, no topo, onde
são visíveis desde o início.

No Resumo, três indicadores deixaram de mentir: a Camada 3 mostrava sempre
"Completa" (o selo olhava para um campo que nunca está vazio), e os cards
"Opt-out" e "Mídia inválida" mostravam sempre "Configurado" porque o selo estava
escrito à mão em vez de vir do valor. Os dois últimos passam a mostrar o que
está configurado, sem selo.

**Para validar:** Cenário P2 (nenhum selo mente) e P6 (tipos e build).
Tipos: 0 erros. Lint: igual a `main`. Build: passa.

### Fase 3 — Camada 1 · Identidade

Hints que repetem o tooltip em `DrawerNome`, `DrawerGoals` e `DrawerHandoff`; `sub` repetido
entre "Nome do agente" e "Modo de identidade"; `DrawerEmpresa` com `<input>` cru enquanto os
irmãos usam `SuggestInput`; `DrawerTimezone` sem opção vazia; `response_style` editável aqui e
em Camada 2 (fica em Camada 2, aqui vira linha de leitura); `slice(0,50)+'…'` repetido 9× vira
utilitário.

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `997e1b48` | Camada 1 com uma explicação por campo e um único editor do modo de resposta |

### Relatório da Fase 3 — o que mudou na prática

**Antes:** três campos (nome do agente, objetivos, transferência para humano)
explicavam-se duas vezes com o mesmo texto — uma no balão de ajuda, outra na
frase por baixo do campo. Os cards "Nome do agente" e "Modo de identidade"
tinham a mesma legenda. E o "Modo de resposta" podia ser editado aqui **e** na
Camada 2, o único campo da página com dois editores.

**Agora:** cada campo explica-se uma vez. O "Modo de resposta" edita-se só na
Camada 2, onde é o primeiro controlo e onde muda o comportamento dos filtros;
na Camada 1 fica visível como leitura, para contexto. O campo do fuso horário
deixou de trocar o fuso só por abrir e gravar o painel: quando o fuso guardado
não está na lista, ele próprio aparece como opção em vez de desaparecer.

**Para validar:** Cenário P3 (cada campo abre e grava pelo controlo certo) e P6 (tipos e build).
Tipos: 0 erros. Lint: igual a `main`. Build: passa.

### Fase 4 — Camada 2 · Qualificação

"Gerar com IA" e o bloco de erro escritos nos dois ramos do ternário; `DrawerTicket` sem opção
vazia; `DrawerTexto` sem `<label>`; "Score mínimo · x/12" sem dizer de onde vem o 12; `help` dos
`FiltroCard` a repetir o `sub` em modo passivo.

### Commits Fase 4

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `4a387721` | Botão "Gerar com IA" escrito uma vez; ticket médio com opção vazia; rótulos nos campos de texto |

### Relatório da Fase 4 — o que mudou na prática

**Antes:** o botão "Gerar com IA" e a mensagem de erro dele estavam escritos
duas vezes, uma em cada metade de uma condição — dois sítios a manter para um
só botão. O campo "Ticket médio" abria numa lista sem opção
vazia, pelo que uma conta sem faixa escolhida via lá escrito "Até R$ 500" — a
lista mostrava a primeira opção por não ter nenhuma vazia para mostrar. (A
validação P3 confirmou depois que gravar sem escolher não escrevia faixa
nenhuma: o problema era só o que estava à vista.) E os
quatro painéis de texto (produto, cliente ideal, dor, objeção) não tinham
rótulo nenhum, só a caixa de escrita.

**Agora:** o botão existe uma vez. O ticket médio começa em "— selecionar —",
que é o estado real da conta, e continua a só gravar o que for escolhido. Cada painel de texto tem o seu rótulo. O "Score
mínimo" passou de "6 / 12" para "6 de 12 pontos", que diz o que o número é.

**Para validar:** Cenário P3 (cada campo abre e grava pelo controlo certo) e P6 (tipos e build).
Tipos: 0 erros. Lint: igual a `main`. Build: passa.

### Fase 5 — Camada 3 · Pipeline

Sai a "Seção 0 · Conexão do número" (card falso); "Seção 1" perde o número; o card "Receber
áudio" diz a mesma coisa três vezes (valor, `sub` e rótulo do interruptor); saem 3 `status="ok"`.

### Commits Fase 5

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `537eabfd` | Sai o card do número conectado (sempre vazio com selo verde); secções sem numeração falsa; card de áudio refeito |

### Relatório da Fase 5 — o que mudou na prática

**Antes:** a camada abria com um card "Número conectado" que mostrava "—" com um
selo verde a dizer "Conectado" — o número nunca chegava ao card, e a conexão
real tem o seu próprio painel. As secções chamavam-se "Seção 0" e "Seção 1" sem
haver uma sequência (não existia "Seção 2"). O card "Receber áudio" dizia a
mesma coisa três vezes: no valor, na legenda e no rótulo do interruptor.

**Agora:** o card falso saiu, e os dois campos úteis que viviam nessa secção
(atraso de resposta e janela de horário) passaram para "Ritmo e
disponibilidade". As secções têm nome em vez de número. O card do áudio tem uma
frase e um interruptor. Saíram três selos "Configurado" que estavam escritos à
mão.

**Para validar:** Cenário P2 (nenhum selo mente) e P6 (tipos e build).
Tipos: 0 erros. Lint: igual a `main`. Build: passa.

### Fase 6 — Camada 5 · Apresentação

5 cabeçalhos para 7 campos → 2 secções; "Envio de dossiê" + "Número do operador" → 1 card;
`ModalSessionDuration` + `ModalSessionBuffer` → 1 modal; `DrawerBriefing` com rótulo triplo no
interruptor; "Horários de atendimento" explicado 3×; textarea com classe errada; 4 `status="ok"`.

### Commits Fase 6

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `9097d452` | 5 secções → 2; dossiê e número do operador num só card; duração e intervalo num só modal |

### Relatório da Fase 6 — o que mudou na prática

**Antes:** sete campos estavam espalhados por cinco cabeçalhos de secção, quatro
deles com um único card numa grelha de três colunas — dois terços de espaço
vazio por baixo de cada título. Dois cards diferentes, "Envio de dossiê" e
"Número do operador", abriam o mesmo painel. A duração da sessão e o intervalo
entre sessões, que são a mesma decisão, abriam em dois modais separados.

**Agora:** duas secções com nome — "Agendamento" e "Preparação da reunião".
Dossiê e número do operador são um card só, que mostra o estado dos dois ("2h
antes · nº em falta"). Duração e intervalo abrem juntos. Saíram quatro selos
"Configurado" fixos, e a caixa de horários do profissional passou a ser uma
caixa de texto redimensionável, como as outras.

**Para validar:** Cenário P3 (cada campo abre e grava pelo controlo certo) e P6 (tipos e build).
Tipos: 0 erros. Lint: igual a `main`. Build: passa.

### Fase 7 — Camada 6 · Oferta

Cabeçalhos iguais ao card único; 3 cards para o mesmo drawer → 1; tooltip + frase a dizer o
mesmo no bloco do webhook; `alert()`/`window.confirm()` → `useToast` + `AlertDialog`.

### Commits Fase 7

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `998c91b7` | 3 cards para o mesmo painel → 1; aviso de regenerar token com AlertDialog e toast do CRM |

### Relatório da Fase 7 — o que mudou na prática

**Antes:** "Preço âncora", "Garantia" e "Upsell pós-compra" eram três cards
distintos que abriam exatamente o mesmo painel. Dois cabeçalhos de secção
repetiam o nome do único card por baixo deles. E o botão de regenerar o token do
webhook usava as caixas de aviso do browser, que destoam do resto do CRM e não
diziam a consequência real.

**Agora:** um card "Detalhes da oferta" resume as três linhas. O aviso de
regenerar o token usa a caixa de confirmação do CRM e diz o que acontece:
enquanto o token novo não estiver colado no painel da plataforma de pagamento,
os avisos de compra são recusados. Campos opcionais por preencher deixaram de
mostrar o selo laranja "Parcial", que dava ar de erro ao que é uma escolha.

**Para validar:** Cenário P3 (cada campo abre e grava pelo controlo certo) e P6 (tipos e build).
Tipos: 0 erros. Lint: passou de 6 para 5 problemas (um `as any` a menos).
Build: passa.

### Fase 8 — Camada 8 · Follow-up

"Seção 0…4" sem ser sequência; "Nurture vs Descarte" como toggle, não como navegação; horário
permitido → dois `type="time"` (mesma string gravada); cadência CSV com pré-visualização legível;
`value`/`sub` invertidos no card "Follow-up avançado"; 4 textareas com classe errada; pt-PT →
pt-BR; variáveis com prefixo `_` que afinal são usadas.

### Commits Fase 8

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `15e02cd8` | Duas secções com nome; horário de envio por relógio; nutrir/arquivar como interruptor |

### Relatório da Fase 8 — o que mudou na prática

**Antes:** as secções chamavam-se "Seção 0" a "Seção 4" sem haver sequência — e
nos agentes de recuperação de carrinho a "Seção 1" ficava com o título e nenhum
card por baixo. O horário em que o agente pode enviar era um campo de texto
livre com o rótulo "(UTC)" e, logo abaixo, uma dica a dizer o contrário ("fuso
configurado na Camada 1"). E o card que escolhe entre continuar a nutrir um lead
fraco ou arquivá-lo tinha uma seta de navegação, mas clicar nele trocava o valor
em vez de abrir alguma coisa.

**Agora:** duas secções com nome — "Quando o agente envia" e "O que o agente
diz" — e nenhuma fica vazia. O horário usa dois campos de relógio e a dica
nomeia o fuso real da conta; se o valor gravado não for um horário legível, os
campos ficam vazios e o Salvar fica bloqueado, para o painel nunca reescrever
nada sozinho. O card de nutrir/arquivar passou a ter um interruptor com os dois
estados escritos.

A cadência continua a ser gravada em minutos separados por vírgula, como o
servidor espera, mas agora aparece em português por baixo do campo e no card
("1h · 1 dia · 3 dias depois"). Cinco caixas de texto passaram a poder esticar,
saíram dois selos "Configurado" que estavam escritos à mão, e os textos passaram
a português do Brasil.

**Para validar:** Cenário P2 (nenhum selo mente), P3 (cada campo abre e grava pelo controlo certo) e P6 (tipos e build).
Tipos: 0 erros. Lint: 5 problemas, os mesmos da fase anterior. Build: passa.

### Fase 9 — Camada 7 · Fluxo de Venda

Dentro de `BlockForm` (linhas 218–744): 10 selects e 3 textareas com classe errada; 8 checkboxes
e 2 radios → primitivas partilhadas; palavras-chave → campo de etiquetas (mesma string gravada);
URL sem `type="url"`; campos de espera sem limite nem unidade.

### Commits Fase 9

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `9cbe144a` | Campo de etiquetas partilhado; 10 listas, 3 caixas de texto, 8 interruptores e 2 escolhas no controlo certo |

### Relatório da Fase 9 — o que mudou na prática

**Antes:** o formulário de bloco do fluxo de venda era a parte da página com
mais campos no controlo errado. Dez listas e três caixas de texto usavam a
classe de um campo de uma linha: as listas ficavam sem a seta e sem espaço à
direita, e as caixas de texto não podiam ser esticadas. Oito interruptores eram
caixas de seleção pequenas com o texto ao lado, e duas escolhas eram botões de
rádio — tudo diferente do resto da página. As palavras-chave do gatilho eram
texto separado por vírgulas, quando a Camada 2 já tinha um campo de etiquetas
para exatamente a mesma coisa.

**Agora:** esse campo de etiquetas é partilhado pelas duas camadas. Escreve-se
uma palavra, Enter adiciona, o × remove — e continua a ser gravada a mesma
string separada por vírgulas. As listas, as caixas de texto, os interruptores e
as escolhas passaram aos mesmos controlos do resto da página.

Dois detalhes que apareceram pelo caminho: o resumo do bloco mostrava a unidade
de tempo em inglês ("24 hours"), porque usava a chave gravada como se fosse o
rótulo — agora diz "24 horas"; e o tempo de espera não tinha limite nenhum, pelo
que aceitava valores sem sentido — agora tem um por unidade.

**Para validar:** Cenário P3 (cada campo abre e grava pelo controlo certo), P4 (o payload gravado não mudou), P5 (teclado e foco) e P6 (tipos e build).
Tipos: 0 erros. Lint: 5 problemas, os mesmos. Build: passa.

### Fase 10 — Camada 4 · Conhecimento

Só apresentação (é a camada que fala com o servidor): `ModalBase` vem das primitivas, classes
certas nos selects/textareas das linhas 221–525, e revisão da repetição entre `FunnelProgressBar`,
`GuidedSectionCard` e o selo de "críticas preenchidas" que também aparece no Resumo.

### Commits Fase 10

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `0f2ae7bd` | Resumo sem o selo que repetia o card; Camada 4 com um sinal por estado e filtros por teclado |

### Relatório da Fase 10 — o que mudou na prática

**Antes:** no Resumo, o selo da Camada 4 dizia "3 / 5 críticas preenchidas" e o
card logo abaixo dizia "2 seção(ões) pendente(s)" — a mesma contagem, duas
vezes, lado a lado. O cabeçalho "Follow-up" ficava por cima de um card também
chamado "Follow-up". E na Camada 4, o estado de cada seção era dado três vezes
ao mesmo tempo: pelo ponto colorido, pela moldura do card e pela cor do selo de
importância.

**Agora:** o selo saiu e o card diz a contagem uma só vez ("3 de 5
preenchidas"). O card do follow-up passou a "Disparo e cadência". O selo de
importância diz só a importância, que não muda quando a seção é preenchida — o
ponto e a moldura continuam a dar o estado.

Os filtros por fase da Camada 4 eram caixas que só respondiam ao rato; passaram
a botões e funcionam com o teclado, como os cards das outras camadas. Os seis
cabeçalhos de secção do Resumo e os últimos escritos à mão nas Camadas 4 e 6
passaram ao cabeçalho partilhado.

**Para validar:** Cenário P2 (nenhum selo mente), P5 (teclado e foco) e P6 (tipos e build).
Tipos: 0 erros. Lint: 5 problemas (`main` tinha 6). Build: passa.

---

### Fase 11 — Correções vindas da validação de ecrã

A comparação pixel a pixel da Fase 1 contra `main` apanhou uma diferença que o
olho não via no código: os cards passaram de `<div>` a `<button>` para serem
alcançáveis por teclado, e um `<button>` centra na vertical o que tem dentro.
Num card mais baixo do que a linha da grelha, o texto descia para o meio.

### Commits Fase 11

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `a9b61b57` | Texto dos cards volta a assentar em cima, como antes da Fase 1 |

### Relatório da Fase 11 — o que mudou na prática

**Antes:** nos cards mais curtos do que a linha onde estão (por exemplo "Mídia
inválida" ao lado de um card com três linhas), o texto aparecia a flutuar no
meio da caixa em vez de começar em cima. Era um efeito de os cards terem
passado a botões.

**Agora:** o conteúdo do card vai dentro de uma caixa esticada, e volta a
assentar em cima em todos eles. Medido nos dois tipos de agente (59 e 52 cards):
nenhum card fora de alinhamento, nenhum selo esticado.

**Para validar:** Cenário P1 (paridade visual) e P6 (tipos e build).
Tipos: 0 erros. Lint: 5 problemas (`main` tinha 6). Build: passa.

---

### Fase 12 — Interruptores por teclado

A validação de teclado (P5) mostrou dois pontos que tinham ficado de fora: o
interruptor que liga o Fluxo de Venda continuava a ser uma caixa só de rato, e
o interruptor partilhado anunciava `aria-checked="1"` quando o valor chega do
backend como 0/1.

### Commits Fase 12

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `b900a59a` | Interruptor do Fluxo de Venda alcançável por teclado; `aria-checked` com true/false |

### Relatório da Fase 12 — o que mudou na prática

**Antes:** quem usa o teclado não conseguia ligar nem desligar o Fluxo de Venda
— o interruptor só respondia ao rato. E o leitor de ecrã anunciava o estado do
interruptor de áudio como "1" em vez de "ligado".

**Agora:** o interruptor do Fluxo de Venda é alcançável por `Tab` e alterna com
`Espaço`, como os das outras camadas, e o estado é anunciado como
ligado/desligado.

**Para validar:** Cenário P5 (teclado e foco) e P6 (tipos e build).
Tipos: 0 erros. Lint: 5 problemas (`main` tinha 6). Build: passa.

---

## Checks de Validação

> Os cenários P1 a P5 foram corridos com o browser automatizado (puppeteer-core
> + Chrome instalado), com a API do core e do CRM simulada e dois servidores
> Vite ao mesmo tempo: um a servir `main`, outro a servir a branch. É o mesmo
> método já usado noutras implementações deste repo.

### Cenário P1 — Paridade visual da Fase 1
- [x] Capturar os 10 painéis (Resumo, ①–⑧, Conexão) em `main` e na branch (2026-12-16)
- [x] Confirmar: nenhuma diferença visual depois de extrair as primitivas (2026-12-16)
- **Validado 2026-12-16** — a primeira comparação acusou três painéis diferentes;
  a causa era o texto dos cards a descer para o meio da caixa (corrigido na Fase
  11). Depois da correção: `overview`, `c1`, `c2`, `c3`, `c4`, `c5`, `fluxo` e
  `conexao` com **0 pixels diferentes**. O painel `followup` fica diferente de
  propósito — em `main` desenhava um selo "Pendente" num card sem estado, e o
  card partilhado não desenha selo nenhum. Repetido também com um perfil de
  agente direto (painel ⑥ Oferta): 0 pixels diferentes.

### Cenário P2 — Nenhum selo mente
- [x] Conta nova, sem nada configurado: confirmar que nenhum card mostra "Configurado" (2026-12-16)
- [x] Preencher um campo de cada camada: o selo muda só nesse card (2026-12-16)
- [x] Camada 3 no Resumo deixa de dizer sempre "Completa" (2026-12-16)
- **Validado 2026-12-16** — numa conta vazia, `main` mostrava **12 cards com
  "Configurado"** (Resumo: Opt-out e Mídia inválida; Camada 3: Delay de resposta,
  Janela de horário, Mídia inválida; Camada 5: os cinco cards de agendamento;
  Follow-up: Lembretes automáticos e Follow-up avançado) e o Resumo dava a
  Camada 3 como "Completa". Na branch: **0 selos** e nenhuma afirmação falsa.

### Cenário P3 — Cada campo abre e grava pelo controlo certo
- [x] Percorrer os drawers e modais das 9 camadas: abrir, mudar, gravar (2026-12-16)
- [x] Confirmar: horário de follow-up com dois seletores de hora grava `"HH:MM-HH:MM"` (2026-12-16)
- [x] Confirmar: abrir e gravar o drawer do ticket médio **sem escolher** não grava faixa nenhuma (2026-12-16)
- [x] Confirmar: palavras-chave do gatilho gravam a mesma string de antes (2026-12-16)
- **Validado 2026-12-16** — 40 cards clicáveis das Camadas 1 a 5, 7 e 8: os 40
  abriram o seu drawer ou modal, nenhum falhou. O horário de follow-up tem
  exatamente dois seletores de hora (08:00 e 20:00); mudados para 07:30 e 21:45,
  o pedido enviou `followup_allowed_hours: "07:30-21:45"` — o mesmo formato de
  sempre. O ticket médio: em `main` e na branch, gravar sem escolher não escreve
  faixa nenhuma; o que mudou é o que está à vista (a lista mostrava "Até R$ 500"
  numa conta que não tinha faixa, e agora mostra vazio). No gatilho de
  palavra-chave, `main` tinha 2 opções de rádio cruas, 2 caixas de seleção cruas
  e os dois `<select>` com a classe de caixa de texto; a branch tem o campo de
  etiquetas, `o-select` nos dois, 2 interruptores e 2 cards de opção.

### Cenário P4 — O payload gravado não mudou
- [x] Antes de cada fase: copiar o JSON de `saveConfig` do DevTools (2026-12-16)
- [x] Depois da fase: repetir e comparar — as chaves e os formatos têm de ser idênticos (2026-12-16)
- **Validado 2026-12-16** — a mesma alteração (Camada 1 → Nome do agente) feita
  em `main` e na branch, com o corpo do `PUT /ai-profiles/me` capturado dos dois
  lados: **62 chaves de topo iguais, 34 chaves iguais em `offer_pack`, 0 valores
  diferentes**. `followup_allowed_hours` continua `"08:00-20:00"` e
  `followup_cadence` continua a lista de minutos.

### Cenário P5 — Teclado e foco
- [x] `Tab` percorre cards, opções e interruptores (2026-12-16)
- [x] `Enter`/`Espaço` abrem o card e alternam o interruptor (2026-12-16)
- [x] O foco é visível em todos eles (2026-12-16)
- **Validado 2026-12-16** — em `main`, **0 de 17** cards da Camada 1 eram
  alcançáveis por teclado (e 0 em todas as outras camadas). Na branch: 17/17 na
  Camada 1, 8/8 na Camada 2, 6/6 na Camada 5, e os interruptores das Camadas 3,
  7 e 8. Os cards que ficam de fora são os que não abrem nada (o card com o
  interruptor de áudio, por exemplo) — o interruptor lá dentro é alcançável.
  `Enter` abre o drawer do card focado; `Espaço` alterna o interruptor e a
  página fica com alterações por publicar. O foco desenha o anel verde do tema
  à volta do card (confirmado por captura; o `getComputedStyle` do Chrome não
  reflete `:focus-visible`, por isso a prova é a imagem). O interruptor do Fluxo
  de Venda só ficou alcançável na Fase 12, que saiu deste cenário.

### Cenário P6 — Tipos e build
- [x] `npx tsc --noEmit` igual ou melhor que em `main` (há avisos pré-existentes) — 0 erros em todas as 12 fases (2026-12-16)
- [x] `npm run lint` igual ou melhor que em `main` — `main` tinha 6 problemas (3 erros, 3 avisos); a branch tem 5 (2 erros, 3 avisos) (2026-12-15)
- [x] `npm run build` passa — verificado ao fim de cada fase (2026-12-16)
- **Validado 2026-12-16** — corrido no fim de cada uma das 12 fases

---

## Ajustes Possíveis Pós-Implementação

- Dividir `CamadaFluxoVenda.tsx` (1937 linhas) e `CamadaQualificacao.tsx` (1772 linhas) em
  módulos — fora do alcance desta revisão.
- "Horários de atendimento do profissional" continua texto livre porque alimenta o prompt;
  um construtor estruturado mudaria o formato que a LLM recebe.
- `followup_first_offset` (slider) e o primeiro valor de `followup_cadence` (CSV) parecem
  sobrepor-se; confirmar com o backend qual vence antes de mexer na UI.
- A navegação lateral da página (Resumo, ①–⑧, Conexão) continua a ser feita de caixas só de
  rato: 0 dos 9 itens é alcançável por teclado, em `main` e na branch. Fica de fora desta
  revisão por ser a casca da página e não uma camada, mas é o único caminho que ainda não
  funciona sem rato.
- O card "Seções críticas" do Resumo mostra o selo verde quando a conta tem um `template_key`
  que a página não conhece: aí não há seções críticas nenhumas e "0 de 0 preenchidas" conta
  como completo. Decidir se um modelo desconhecido deve dizer isso ou avisar.
