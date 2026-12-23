# Teste de regressão de estilo — Área do Agente (Orion)

Prova que uma alteração de estilo na Área do Agente (`/ai-profile/*`, dentro de
`.orion-shell`) mudou **só** o que era suposto mudar.

Nasceu do **M9** (`docs/plans/ai-profile-pagina-melhorias-futuras.md`), que passa
os ecrãs do Agente dos estilos em linha para as classes `.o-*` do
`src/styles/orion.css`, ecrã a ecrã. Cada fatia desse trabalho é ou invisível — e
então há que prová-lo — ou intencionalmente visível, e então há que mostrar onde.
Comparar dois ecrãs a olho não é prova nenhuma.

## O que mede, e porque não são imagens

Lê o **estilo calculado** (`getComputedStyle`) de cada elemento dentro da
`.orion-shell`: a cor, a borda, o espaçamento com que o browser realmente o
desenhou, depois de somar as classes e os estilos em linha. São ~40
propriedades por elemento, 130 a 330 elementos por ecrã.

A primeira versão comparava capturas píxel a píxel e foi deitada fora. Nesta
máquina não se aguentava — o `Page.captureScreenshot` ficava pendurado minutos,
separadores em segundo plano saíam em branco, e o antialiasing do texto mudava
sozinho entre execuções. E era menos útil: uma imagem diz «mudaram 4000
píxeis»; isto diz **qual elemento** e **qual propriedade**:

```
MUDOU    identidade-variaveis-dark  5 com estilo diferente, 0 novos, 0 desaparecidos
    .o-btn.o-btn-sm "Adicionar"
       borderTopWidth: 0px  →  1px
       paddingTop: 1px  →  5px
```

Duas corridas seguidas sem mexer em nada dão **6 em 6 iguais** — é isso que
torna um «MUDOU» digno de confiança.

## Porque não há `npm install`

Este guião **não** acrescenta nada ao `package.json`. O `puppeteer-core` traz um
Chromium inteiro e só serve para este teste; e nesta máquina um segundo
`npm ci`/`npm install` no `frontend-crm` já partiu o `node_modules` uma vez.
Por isso as duas dependências entram por variável de ambiente:

```bash
# instalação única, fora do repositório
mkdir -p ~/pptr && cd ~/pptr && npm init -y && npm i puppeteer-core

export PPTR_CORE="$HOME/pptr/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js"
export CHROME_BIN="C:/Program Files/Google/Chrome/Application/chrome.exe"   # o default no Windows
```

## Como correr

```bash
cd frontend-crm

# 1. a base, a partir do estado a preservar (normalmente a main)
git switch main
node tests/visual/orion-regressao.mjs referencia

# 2. o que a branch fez
git switch fix/<a-minha-branch>
node tests/visual/orion-regressao.mjs comparar
```

Cada alvo corre nos **dois temas**: o `orion.css` define `.light .orion-shell` à
parte, e metade dos defeitos de token só aparece no tema claro.

Para correr só alguns: `node tests/visual/orion-regressao.mjs comparar
qualificacao conexao`.

Sai com código 1 se faltar uma base ou se um alvo não chegou ao estado esperado.
Sai com 0 quando há mudanças: se uma mudança é defeito ou é o objectivo da
fatia, isso é o `.md` da implementação que diz, não o guião.

### O que sai

- `referencia/<alvo>-<tema>.json` — a base.
- `resultado/<alvo>-<tema>.diff.json` — o que mudou, elemento a elemento.
- `relatorio.json` — o resumo por alvo.

Nenhum destes é versionado (`.gitignore` local): são grandes e regeneram-se a
partir da `main`.

## Acrescentar um alvo

Em `alvos.json`, com um `porque` que diga o que esse ecrã vem testar, e um
`confirmar` — **obrigatório** — que prove que o alvo chegou onde queria.
Sem ele o guião mede o que apanhar: já chegou a medir duas vezes o mesmo ecrã
para dois alvos diferentes e a dar tudo por bom.

| `tipo` | Campos | O que faz |
|---|---|---|
| `ir` | `url` | Navega. Os URLs de `/ai-profile/*` funcionam directos, menos `apresentacao` e `oferta`, que saltam para o Resumo quando o `agent_mode` não bate certo |
| `clicar` | `texto`, `ate` | Clica no elemento mais interior com esse texto (subindo ao `.o-edit-card`, que é quem tem o `onClick`); `ate` é o selector que tem de aparecer para o clique contar |
| `escrever` | `seletor`, `texto` | Escreve, pelo setter nativo + evento `input` |
| `esperar` | `ms` | Pausa |

Depois é preciso **gravar a base outra vez na `main`**: um alvo novo não tem
referência e o modo `comparar` acusa-o como por resolver.

### `perfil` — semear o estado da conta, não só abrir o ecrã

Um alvo pode trazer um campo `perfil`, que é fundido no `PERFIL` servido pela
API simulada ao `GET /ai-profiles/me` só enquanto esse alvo corre:

```json
{
  "nome": "resumo-sem-tipo",
  "perfil": { "template_key": "" },
  "passos": [{ "tipo": "ir", "url": "/ai-profile" }],
  "confirmar": { "texto": "Resumo do agente" }
}
```

Serve para medir **estados de conta**, não apenas ecrãs: o mesmo endereço com
perfis diferentes é um alvo diferente. Dois alvos no Resumo mostram a ideia —
`resumo-com-tipo` prova que quem já escolheu tipo de agente não vê alterações, e
`resumo-sem-tipo` cobre o caminho de uma conta nova, que sem semente nunca era
exercitado (o `PERFIL` não traz `template_key` nenhum, e o `??` do `api.ts`
devolve `sdr_padrao`).

A fusão é com `Object.assign`, não com `??` nem `||`: `null` e `""` são sementes
legítimas e têm de chegar ao ecrã como estão.

### O que este guião não prova

Mede estilo calculado por elemento. **Não** prova o texto que lá está, a ausência
de um elemento (um selo a mais aparece como «1 novos», que é sinal mas não é
asserção), nem o corpo de um pedido que a página manda. Para isso é preciso um
guião à parte, que intercepte os pedidos e leia o DOM — e esse tem de recriar a
API simulada daqui, porque sem respostas suficientes a página não desenha. O
guião ainda não a exporta.

## Em falta

A **Debug** (`/debug-ai-profile`) mede 91 elementos contra os 730 da Tipos de
Agentes: boa parte do ecrã dela só aparece depois de clicar (gavetas, campos
personalizados, painel do JSON). O alvo cobre o que está à vista à chegada, e
não mais do que isso.

O **`VariablePicker`** (o menu que abre com `/`) não tem alvo. Abri-lo por
guião não é fiável — a gaveta da `Abertura · Inbound` nem sempre abre ao
clique — e um alvo que falha de vez em quando é pior do que não existir, porque
ensina a ignorar o relatório. Quem lhe mexer confirma-o à mão.

## Armadilhas que já custaram tempo

- **Os dados têm de ser sempre os mesmos.** A API simulada está dentro do guião,
  com datas ancoradas no dia de hoje. Dados que variem aparecem como regressão.
- **`Access-Control-Allow-Origin` não pode ser `*`** — o cliente envia
  `credentials: include`. Tem de ser a origem exacta.
- **`/me/entitlements` precisa de um produto `crm` com `status: 'active'`**, senão
  a aplicação redirecciona para a assinatura e mede-se o ecrã errado.
- **As listas têm de vir como listas.** Um `{}` onde o cliente espera `[]` rebenta
  o `KanbanBoard` ao passar pela raiz.
- **As animações são congeladas** por `prefers-reduced-motion: reduce`, que o
  `orion.css` já atende. Sem isso a `.o-fade-in` era apanhada a meio e dava
  `opacity: 0.95` numa corrida e `0.77` na seguinte.
- **A aplicação navega sozinha** (`/ai-profile` → `/resumo`; sem token →
  `/login`). Isso cancela o nosso `goto` com ERR_ABORTED e mata um `evaluate` a
  meio com "Execution context was destroyed" — ambos tratados, ambos já
  abortaram corridas inteiras.
- **Uma página só, reutilizada.** Abrir e fechar uma por alvo fazia o headless
  acumular separadores até pendurar.
- **`innerText` devolve o texto já transformado pela CSS.** Num sítio com
  `text-transform: uppercase`, o código diz `Debug UI` e o `innerText` diz
  `DEBUG UI` — um `confirmar.texto` escrito a partir do código falha sem razão
  aparente. Pior: se o texto *for* transformado, a asserção parte-se no dia em
  que alguém tirar as maiúsculas, que é precisamente o que estes alvos existem
  para medir. Escolher texto que a CSS não toque.
- **As animações são terminadas à mão antes de medir**
  (`document.getAnimations().forEach(a => a.finish())`). O
  `prefers-reduced-motion` encurta a duração para 0,01ms mas não garante que já
  tenham corrido: a `.o-panel.o-fade-in` foi apanhada com `opacity: 0` numa
  corrida e `1` na seguinte, **sem nada ter mudado no código**.
- **A condição de "ecrã pronto" não pode exigir `.o-subnav`.** A subnavegação só
  existe em `/ai-profile/*`; a Tipos de Agentes e a Debug não a têm. Exigi-la
  dava 45 segundos de espera e um aviso falso de "não desenhou" em ecrãs que
  tinham desenhado bem. Quem prova que chegámos ao sítio certo é o `confirmar`
  de cada alvo.
- **O Vite tem de ser morto de forma síncrona.** A paragem corre dentro do
  `process.on("exit")`, onde o Node sai de imediato — um `taskkill` lançado com
  `spawn` (assíncrono) **nunca chega a executar**. O handler parecia correr e não
  matava nada: sete servidores esquecidos de uma vez, a comer a máquina em
  silêncio. Agora é `spawnSync`, e não se desiste quando o invólucro do `npx` já
  saiu — esse era justamente o caso em que o servidor ficava sozinho. Há ainda
  uma rede de segurança que mata quem estiver agarrado à porta da corrida (só
  nossa, por ser escolhida livre e fixada com `--strictPort`).

  Para confirmar depois de uma corrida — tem de dar `0`:

  ```bash
  powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*worktrees*' } | Measure-Object).Count"
  ```

  Matar só esses — o `vite` da pasta principal é o servidor de quem está a
  trabalhar.

- **A aplicação navega sozinha a meio da medição, e isso matava a corrida
  toda.** A casca redirecciona do lado do cliente (`/ai-profile` → `/resumo`,
  sem token → `/login`), e um `evaluate` apanhado nesse instante rebenta com
  «Execution context was destroyed». O `semear` já se defendia disto desde
  sempre; a **fotografia** não, e ficava de fora do laço de repetição do alvo —
  uma única ocorrência abortava o processo com os dois temas por medir, depois
  de 4 alvos já feitos. A `fotografarEstilos` repete agora três vezes,
  reesperando pela casca entre tentativas, e diz na consola quando repetiu.

- **A instalação do `puppeteer-core` não pode viver numa pasta temporária de
  sessão.** O `~/pptr` de cima é de propósito: uma pasta durável. Pô-la no
  rascunho da sessão faz o `PPTR_CORE` apontar para o nada na sessão seguinte,
  e o guião só diz «Falta PPTR_CORE» — não que a pasta desapareceu.

- **A primeira visita a um ecrã novo é sempre a mais frágil.** O Vite
  reoptimiza dependências à primeira vez que vê um ecrã e recarrega a página por
  baixo dos pés do guião. É por isso que a falha acima aparecia no alvo novo e
  não nos que já tinham corrido. Com a repetição da fotografia deixou de
  importar, mas um script avulso escrito à parte apanha na mesma — nesses, não
  medir ao fim de um relógio: `waitForFunction` pelo que se quer ler.

---

## Capturas, para olhar (não para comparar)

`CAPTURAR=1` guarda um PNG por alvo em `capturas/`. **Não é para comparar
píxeis** — isso foi tentado e deitado fora. É porque a fotografia de estilos não
regista larguras nem alturas de propósito, e por isso **não vê texto a passar
para a linha de baixo**. Quando uma fatia faz o texto crescer, isso só se
confirma à vista.

```bash
CAPTURAR=1 node tests/visual/orion-regressao.mjs comparar tipos-agentes
```

`CAPTURAR_TUDO=1` tenta a página inteira em vez da janela. **Nesta máquina falha
em páginas longas** com `Page.captureScreenshot timed out` — o mesmo motivo que
matou a comparação por píxeis. Numa página de ~10000px de altura saiu uma vez e
falhou na seguinte. Contar com a captura da janela; a da página inteira é um
extra que às vezes dá.

---

## O guião irmão: classes que não existem

`classes-em-falta.mjs`, na mesma pasta, não abre browser nenhum: confirma que toda
a classe `o-*` escrita num `className` existe mesmo no `orion.css`. Foi assim que
se descobriu que `o-btn-sm`, `o-btn-ghost` e `o-input-error` estavam escritas em 18
sítios sem existir — e, dessas, a `o-input-error` deixava um campo com valor
inválido igual a um válido.

```bash
node frontend-crm/tests/visual/classes-em-falta.mjs   # sai com 1 se faltar alguma
```

Corre em instantes e não precisa de referência, por isso vale a pena antes do teste
de estilo, não depois.
