/**
 * Teste de regressão de estilo da Área do Agente (design system Orion).
 *
 * Porque existe: o M9 passa os ecrãs do Agente dos estilos em linha para as
 * classes `.o-*`. Uma troca dessas ou não muda nada do que se vê — e então é
 * preciso prová-lo — ou muda de propósito, e então é preciso mostrar
 * exactamente o quê.
 *
 * **Porque não compara imagens.** A primeira versão comparava capturas píxel a
 * píxel. Nesta máquina isso não se aguenta: o `Page.captureScreenshot` fica
 * pendurado minutos a fio, separadores em segundo plano saem em branco, e o
 * antialiasing do texto muda sozinho entre execuções. E, pior do que frágil,
 * era pouco útil: uma imagem diz que «mudaram 4000 píxeis», não diz o quê.
 *
 * Este guião lê o **estilo calculado** de cada elemento — a cor, a borda, o
 * espaçamento com que o browser realmente o desenhou, depois de somar classes
 * e estilos em linha. É mais estável (nenhum píxel, nenhum relógio) e mais
 * exigente: acusa uma cor trocada que a vista não apanharia, e diz qual é o
 * elemento e qual é a propriedade.
 *
 *   node tests/visual/orion-regressao.mjs referencia    # grava a base (correr na main)
 *   node tests/visual/orion-regressao.mjs comparar      # compara contra a base
 *
 * Precisa de duas variáveis de ambiente, porque este guião NÃO acrescenta
 * dependências ao package.json (ver README.md):
 *   PPTR_CORE   caminho para puppeteer-core/lib/puppeteer/puppeteer-core.js
 *   CHROME_BIN  caminho para o chrome.exe / google-chrome
 */
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(AQUI, "../.."); // frontend-crm/
const MODO = (process.argv[2] || "comparar").toLowerCase();
const SO_ESTES = process.argv.slice(3); // nomes de alvo, opcional

const PPTR_CORE = process.env.PPTR_CORE;
const CHROME_BIN =
  process.env.CHROME_BIN ||
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
if (!PPTR_CORE) {
  console.error("Falta PPTR_CORE. Ver tests/visual/README.md.");
  process.exit(2);
}
if (!["referencia", "comparar"].includes(MODO)) {
  console.error(`Modo desconhecido: ${MODO}. Use "referencia" ou "comparar".`);
  process.exit(2);
}

// pathToFileURL: no Windows, import() de um caminho absoluto rebenta com
// ERR_UNSUPPORTED_ESM_URL_SCHEME porque lê 'c:' como protocolo.
const puppeteer = (await import(pathToFileURL(path.resolve(PPTR_CORE)).href))
  .default;
const CFG = JSON.parse(fs.readFileSync(path.join(AQUI, "alvos.json"), "utf8"));
const DIR_REF = path.join(AQUI, "referencia");
const DIR_OUT = path.join(AQUI, "resultado");
const destinoCapturas = path.join(AQUI, "capturas");
fs.mkdirSync(MODO === "referencia" ? DIR_REF : DIR_OUT, { recursive: true });
if (process.env.CAPTURAR === "1")
  fs.mkdirSync(destinoCapturas, { recursive: true });

// ── API simulada ───────────────────────────────────────────────────────────
// Sem backend: o ecrã tem de desenhar na mesma, e sempre com os mesmos dados,
// senão a comparação píxel a píxel acusa a variação dos dados como regressão.
// Datas ancoradas no dia de hoje pela mesma razão.
const DIA = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
const iso = (d) => new Date(DIA.getTime() + d * 864e5).toISOString();

const PERFIL = {
  id: 1,
  user_id: 1,
  name: "Agente de Teste",
  brand_name: "Empresa de Teste",
  agent_mode: "consultivo",
  presentation_variant: "hybrid",
  hybrid_flow_style: "qualify_first",
  // Semeado de propósito: sem variáveis, os botões Editar/Remover não existem
  // e o alvo da gaveta perdia metade do que vem testar.
  custom_variables: {
    link_calendario: "https://exemplo.invalido/agenda",
    nome_responsavel: "Ana Ribeiro",
    morada_escritorio: "",
  },
  origin_inbound_opener: "Boa tarde! Em que posso ajudar?",
  origin_outbound_opener: "",
  qualification_required_fields: ["orcamento", "prazo"],
  sales_flow: { enabled: true, nodes: [], phases: [{ id: "p1", blocks: [] }] },
};

// Semente do alvo em curso: o que estiver em `alvo.perfil` (em alvos.json)
// funde-se no PERFIL antes de ser servido. Sem isto, todos os alvos viam a
// mesma conta, e um estado de conta -- por exemplo um perfil ainda sem tipo de
// agente escolhido, que e o estado de qualquer conta nova -- nao tinha como ser
// testado. Nota: `null` e um valor legitimo de semente, por isso a fusao e com
// `Object.assign` e nao com `??` nem `||`.
let perfilDoAlvo = null;

function corpo(rota) {
  const p = rota.split("?")[0];
  if (p.endsWith("/users/me"))
    return {
      id: 1,
      email: "teste@exemplo.invalido",
      name: "Teste",
      is_admin: false,
    };
  if (p.endsWith("/me/entitlements"))
    return {
      subscription_status: "active",
      products: [
        {
          product_code: "crm",
          plan_code: "crm_growth",
          status: "active",
          current_period_end: iso(30),
        },
      ],
      limits: { leads: 5000, messages: 20000 },
    };
  if (p.includes("/ai-profiles/me"))
    return perfilDoAlvo ? { ...PERFIL, ...perfilDoAlvo } : PERFIL;
  if (p.includes("/api/knowledge")) return [];
  if (p.includes("/api/usage"))
    return {
      period_start: iso(-10),
      period_end: iso(20),
      items: [],
      leads_used: 12,
      messages_used: 340,
    };
  if (p.includes("/whatsapp")) return { connections: [], instances: [] };
  // Listas têm de vir como lista: o `{}` que o default devolvia rebentava o
  // KanbanBoard com "notifications.filter is not a function" ao passar pela
  // raiz, e enchia o relatório de erros que não eram do ecrã em teste.
  if (p.includes("/notifications") || p.includes("/columns") || p.includes("/tags")) return [];
  if (
    p.includes("/api/agents") ||
    p.includes("/api/leads") ||
    p.includes("/api/appointments")
  )
    return [];
  if (p.includes("/plans") || p.includes("/catalog") || p.includes("/products"))
    return [];
  return {};
}

// ── Vite próprio, numa porta livre ─────────────────────────────────────────
const portaLivre = () =>
  new Promise((ok) => {
    const s = net.createServer();
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

const PORTA = await portaLivre();
const ORIGEM = `http://localhost:${PORTA}`;
console.log(`Vite em ${ORIGEM} (modo: ${MODO})`);

const vite = spawn(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["vite", "--port", String(PORTA), "--strictPort"],
  {
    cwd: RAIZ,
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
  },
);

await new Promise((ok, erro) => {
  const limite = setTimeout(
    () => erro(new Error("Vite não arrancou em 60s")),
    60000,
  );
  const ver = (b) => {
    if (/ready in|Local:/i.test(b.toString())) {
      clearTimeout(limite);
      ok();
    }
  };
  vite.stdout.on("data", ver);
  vite.stderr.on("data", ver);
});
await new Promise((r) => setTimeout(r, 1500));

/**
 * `vite.kill()` sozinho mata o invólucro do npx e deixa o servidor a correr:
 * cada execução deixava para trás um Vite agarrado a uma porta e ao
 * node_modules. No Windows só o `taskkill /T` desce a árvore toda.
 *
 * Duas correcções que custaram sete servidores esquecidos a comer a máquina:
 *
 * 1. **`spawnSync`, não `spawn`.** Isto corre dentro de `process.on("exit")`,
 *    onde o Node sai de imediato: um `taskkill` lançado de forma assíncrona
 *    nunca chega a executar. O handler parecia correr e não matava nada.
 * 2. **Não desistir quando o invólucro já saiu.** O `npx.cmd` pode sair depois
 *    de lançar o Vite, e o `if (vite.exitCode !== null) return` saltava a
 *    limpeza exactamente no caso em que o servidor tinha ficado sozinho. Por
 *    isso, além da árvore do PID, mata-se também quem estiver agarrado à porta
 *    — que é só nossa, por ser escolhida livre e fixada com `--strictPort`.
 */
function pararVite() {
  if (process.platform === "win32") {
    try {
      spawnSync("taskkill", ["/pid", String(vite.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } catch {
      /* já saiu */
    }
    // Rede de segurança: quem ficou a ouvir na nossa porta.
    try {
      const net = spawnSync("netstat", ["-ano"], { encoding: "utf8" });
      const pids = new Set();
      for (const linha of (net.stdout || "").split("\n")) {
        const m = linha.match(
          new RegExp(`:${PORTA}\\s+\\S+\\s+LISTENING\\s+(\\d+)`, "i"),
        );
        if (m) pids.add(m[1]);
      }
      for (const pid of pids) {
        spawnSync("taskkill", ["/pid", pid, "/T", "/F"], { stdio: "ignore" });
      }
    } catch {
      /* netstat indisponível; a árvore do PID já tentou */
    }
  } else {
    try {
      process.kill(-vite.pid, "SIGTERM");
    } catch {
      /* já saiu */
    }
  }
  try {
    vite.kill();
  } catch {
    /* já saiu */
  }
}
// Também em caso de erro ou Ctrl-C, senão a fuga acontece justamente quando a
// corrida falha a meio — que é quando mais se repete a corrida.
process.on("exit", pararVite);
process.on("SIGINT", () => {
  pararVite();
  process.exit(130);
});
process.on("uncaughtException", (e) => {
  console.error(e);
  pararVite();
  process.exit(1);
});

const navegador = await puppeteer.launch({
  executablePath: CHROME_BIN,
  headless: true,
  args: [
    "--no-sandbox",
    `--window-size=${CFG.viewport.width},${CFG.viewport.height}`,
  ],
  defaultViewport: CFG.viewport,
  // A captura de um ecrã inteiro leva mais do que os 30s por omissão nesta
  // máquina, e o estouro aborta a corrida a meio em vez de falhar um alvo só.
  protocolTimeout: 180000,
});

// Aquecimento: a primeira visita paga o pré-empacotamento de dependências do
// Vite, que chega a demorar mais de um minuto. Pagá-lo aqui, fora de qualquer
// alvo, evita que seja o primeiro alvo a apanhá-lo — e a ser capturado em branco.
{
  const aquece = await navegador.newPage();
  await aquece.goto(ORIGEM, { waitUntil: "networkidle2" }).catch(() => {});
  await aquece
    .evaluate(() => localStorage.setItem("crm_token", "token-de-teste"))
    .catch(() => {});
  await aquece
    .goto(ORIGEM + "/ai-profile/identidade", { waitUntil: "networkidle2" })
    .catch(() => {});
  await aquece
    .waitForFunction(() => document.querySelector(".o-subnav"), {
      timeout: 90000,
    })
    .catch(() => {});
  await aquece.close();
  console.log("aquecimento feito");
}

const alvos = CFG.alvos.filter(
  (a) => !SO_ESTES.length || SO_ESTES.includes(a.nome),
);

/**
 * As propriedades que contam para o M9: tudo o que decide como um elemento é
 * pintado. Deixa de fora largura e altura, que dependem do texto e da janela e
 * trariam ruído sem acrescentar nada ao que se quer provar.
 */
const PROPRIEDADES = [
  "color",
  "backgroundColor",
  "opacity",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderTopStyle",
  "borderTopLeftRadius",
  "borderBottomRightRadius",
  "boxShadow",
  "outlineColor",
  "outlineWidth",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "lineHeight",
  "letterSpacing",
  "textTransform",
  "textDecorationLine",
  "textAlign",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "display",
  "flexDirection",
  "alignItems",
  "justifyContent",
  "gap",
  "cursor",
  "visibility",
];

/** Lê o estilo calculado de tudo o que está dentro da casca do Orion. */
async function fotografarEstilos(pagina) {
  // Acabar com as animacoes a mao, antes de medir. O `prefers-reduced-motion`
  // poe a duracao a 0.01ms, mas isso nao garante que ja tenham corrido quando
  // medimos: a `.o-panel.o-fade-in` foi apanhada com `opacity: 0` numa corrida
  // e `1` na seguinte, sem nada ter mudado no codigo -- uma diferenca inventada
  // num alvo que serve justamente para provar que nada mudou.
  await pagina
    .evaluate(() => {
      for (const a of document.getAnimations()) {
        try {
          a.finish();
        } catch {
          /* uma animacao infinita nao termina; nao ha nenhuma nestes ecras */
        }
      }
    })
    .catch(() => {});

  // Repetir: a aplicacao redirecciona do lado do cliente (`/ai-profile` ->
  // `/resumo`, sem token -> `/login`) e isso destroi o contexto de execucao a
  // meio do `evaluate`. O `semear` ja se defendia disto; a fotografia nao, e
  // uma unica dessas falhas abortava a corrida toda -- com os dois temas por
  // medir. Agora vale uma tentativa, e espera-se pela casca antes da seguinte.
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      return await fotografarUmaVez(pagina);
    } catch (e) {
      if (tentativa === 3) throw e;
      console.log(`      (fotografia repetida: ${e.message.split("\n")[0]})`);
      await pagina
        .waitForFunction(() => document.querySelector(".orion-shell"), {
          timeout: 15000,
          polling: 250,
        })
        .catch(() => {});
      await new Promise((r) => setTimeout(r, 600));
    }
  }
}

function fotografarUmaVez(pagina) {
  return pagina.evaluate((props) => {
    const raiz = document.querySelector(".orion-shell") || document.body;
    const saida = [];
    // Caminho estrutural como identidade: `div/div[2]/button`. Não depende de
    // texto nem de ordem de classes, e muda quando a árvore muda — o que é
    // exactamente o que se quer saber.
    const caminho = (el) => {
      const partes = [];
      for (let n = el; n && n !== raiz; n = n.parentElement) {
        const irmaos = [...n.parentElement.children].filter(
          (c) => c.tagName === n.tagName,
        );
        const i = irmaos.indexOf(n);
        partes.unshift(
          irmaos.length > 1
            ? `${n.tagName.toLowerCase()}[${i}]`
            : n.tagName.toLowerCase(),
        );
      }
      return partes.join("/");
    };
    for (const el of raiz.querySelectorAll("*")) {
      const cs = getComputedStyle(el);
      const estilo = {};
      for (const p of props) estilo[p] = cs[p];
      saida.push({
        caminho: caminho(el),
        classes:
          el.className && typeof el.className === "string" ? el.className : "",
        texto: (el.children.length === 0 ? el.textContent || "" : "")
          .trim()
          .slice(0, 40),
        estilo,
      });
    }
    return saida;
  }, PROPRIEDADES);
}

/** Compara duas fotografias e descreve o que mudou, por elemento. */
function compararEstilos(base, agora) {
  const porCaminho = (lista) => {
    const m = new Map();
    for (const e of lista) m.set(e.caminho, e);
    return m;
  };
  const a = porCaminho(base);
  const b = porCaminho(agora);
  const mudados = [];
  for (const [caminho, antes] of a) {
    const depois = b.get(caminho);
    if (!depois) continue;
    const difs = [];
    for (const p of PROPRIEDADES) {
      if (antes.estilo[p] !== depois.estilo[p]) {
        difs.push({
          prop: p,
          antes: antes.estilo[p],
          depois: depois.estilo[p],
        });
      }
    }
    if (difs.length) {
      mudados.push({
        caminho,
        classes: depois.classes,
        texto: depois.texto,
        difs,
      });
    }
  }
  return {
    mudados,
    sumiram: [...a.keys()].filter((c) => !b.has(c)),
    surgiram: [...b.keys()].filter((c) => !a.has(c)),
    totalAntes: a.size,
    totalDepois: b.size,
  };
}

/**
 * `goto` que tolera o ERR_ABORTED.
 *
 * A aplicação redirecciona-se a si própria (`/ai-profile` → `/resumo`, sem
 * token → `/login`). Quando isso apanha o nosso `goto` a meio, o Chrome
 * cancela-o e atira ERR_ABORTED — mas a página acaba por carregar na mesma.
 * Tratar isso como erro abortava a corrida por uma coisa que não é falha.
 */
async function irPara(url, tentativas = 3) {
  for (let i = 1; i <= tentativas; i++) {
    try {
      await pagina.goto(url, { waitUntil: "networkidle2" });
      return true;
    } catch (e) {
      if (!/ERR_ABORTED|Navigation/i.test(String(e)) || i === tentativas) {
        if (i === tentativas) return false;
      }
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  return false;
}

async function semear(tema) {
  for (let tentativa = 1; tentativa <= 5; tentativa++) {
    try {
      await pagina.evaluate((t) => {
        localStorage.setItem("crm_token", "token-de-teste");
        localStorage.setItem("crm-theme", t);
      }, tema);
      const posto = await pagina.evaluate(
        (t) =>
          localStorage.getItem("crm_token") === "token-de-teste" &&
          localStorage.getItem("crm-theme") === t,
        tema,
      );
      if (posto) return true;
    } catch {
      // Contexto destruído por um redireccionamento da própria aplicação
      // (`/ai-profile` → `/resumo`, sem token → `/login`): tentar outra vez.
    }
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

// Uma página só, reutilizada. Abrir uma por alvo fazia o headless acumular
// separadores e acabava por pendurar tudo.
const pagina = await navegador.newPage();

// Congelar as animações. A `.o-fade-in` dispara a cada troca de painel e, ao
// ser apanhada a meio, dava `opacity: 0.95` numa corrida e `0.77` na seguinte
// sem nada ter mudado — a única instabilidade que sobrava na medição.
// Em vez de injectar CSS por cima, pedimos o `prefers-reduced-motion: reduce`
// que o próprio `orion.css` já atende (l.893): a medição passa a usar o
// caminho que o design system define, em vez de um que inventámos.
await pagina.emulateMediaFeatures([
  { name: "prefers-reduced-motion", value: "reduce" },
]);

let problemas = [];
pagina.on("pageerror", (e) => problemas.push("pageerror: " + e.message));
pagina.on("console", (m) => {
  if (m.type() !== "error") return;
  const txt = m.text();
  // O vite.config fixa `hmr.clientPort: 5173` e nós corremos noutra porta de
  // propósito, para não chocar com o servidor do utilizador: o WebSocket do
  // HMR falha por isso, e é ruído nosso.
  if (/WebSocket|\[vite\]|hot update/i.test(txt)) return;
  problemas.push("console: " + txt.slice(0, 200));
});

await pagina.setRequestInterception(true);
pagina.on("request", (req) => {
  const url = req.url();
  if (url.includes(":8000") || url.includes(":8001")) {
    const headers = {
      // '*' não serve: o cliente envia `credentials: include`.
      "Access-Control-Allow-Origin": ORIGEM,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Headers": "Authorization,Content-Type",
      "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "Content-Type": "application/json",
    };
    if (req.method() === "OPTIONS")
      return req.respond({ status: 204, headers });
    return req.respond({
      status: 200,
      headers,
      body: JSON.stringify(corpo(new URL(url).pathname)),
    });
  }
  if (url.includes("exemplo.invalido")) return req.abort();
  return req.continue();
});

const relatorio = [];

for (const tema of ["dark", "light"]) {
  for (const alvo of alvos) {
    const etiqueta = `${alvo.nome}-${tema}`;
    let chegou = null;

    // Repetir o alvo todo, de navegação limpa, em vez de só o passo que falhou:
    // quando a gaveta não abre, o ecrã fica num estado de que não vale a pena
    // tentar recuperar a meio. Três tentativas chegam para o que é transitório.
    for (let tentativa = 1; tentativa <= 3 && !chegou; tentativa++) {
      problemas = [];
      perfilDoAlvo = alvo.perfil ?? null;

      await irPara(ORIGEM);
      if (!(await semear(tema)))
        problemas.push("não consegui semear o token/tema");

      for (const passo of alvo.passos) {
        if (passo.tipo === "ir") {
          if (!(await irPara(ORIGEM + passo.url)))
            problemas.push(`não consegui abrir ${passo.url}`);
          // Esperar pelo ecrã desenhado, não por um relógio.
          // Nada de `.o-subnav` aqui: a subnavegação só existe em
          // `/ai-profile/*`. A Tipos de Agentes e a Debug não a têm, e exigi-la
          // dava 45s de espera e um aviso falso de "não desenhou" em ecrãs que
          // tinham desenhado perfeitamente. Quem prova que chegámos ao sítio
          // certo é o `confirmar` de cada alvo, não esta condição.
          const desenhou = await pagina
            .waitForFunction(
              () =>
                document.querySelector(".orion-shell") &&
                document.body.innerText.trim().length > 200,
              { timeout: 45000, polling: 250 },
            )
            .catch(() => null);
          if (!desenhou) problemas.push(`o ecrã não desenhou: ${passo.url}`);
          await new Promise((r) => setTimeout(r, 900));
        } else if (passo.tipo === "clicar") {
          await pagina
            .waitForFunction(
              (txt) =>
                [...document.querySelectorAll("button,a,div,span,label")].some(
                  (e) => (e.innerText || "").includes(txt),
                ),
              { timeout: 20000, polling: 250 },
              passo.texto,
            )
            .catch(() => null);
          const ok = await pagina.evaluate((texto) => {
            const todos = [
              ...document.querySelectorAll("button,a,div,span,label"),
            ].filter((e) => (e.innerText || "").includes(texto));
            const el = todos
              .sort(
                (a, b) =>
                  a.getElementsByTagName("*").length -
                  b.getElementsByTagName("*").length,
              )
              .find((e) => {
                const s = getComputedStyle(e);
                return (
                  s.cursor === "pointer" ||
                  e.tagName === "BUTTON" ||
                  e.tagName === "A" ||
                  e.closest(".o-edit-card")
                );
              });
            if (!el) return false;
            // Num card o `onClick` está no `.o-edit-card` de fora; o elemento mais
            // interior é o `.o-edit-card-body`, e clicar nele não faz nada.
            // `.o-edit-card` exacto, porque `[class*="edit-card"]` apanha o body
            // e devolvia-o sem subir.
            (el.closest(".o-edit-card") || el).click();
            return true;
          }, passo.texto);
          if (!ok)
            problemas.push(`não encontrei para clicar: "${passo.texto}"`);
          else if (passo.ate) {
            const surgiu = await pagina
              .waitForSelector(passo.ate, { timeout: 10000 })
              .catch(() => null);
            if (!surgiu)
              problemas.push(
                `cliquei em "${passo.texto}" mas "${passo.ate}" nunca apareceu`,
              );
          } else {
            await new Promise((r) => setTimeout(r, 600));
          }
        } else if (passo.tipo === "escrever") {
          const campo = await pagina
            .waitForSelector(passo.seletor, { timeout: 15000 })
            .catch(() => null);
          if (!campo) {
            problemas.push(`não apareceu o seletor: ${passo.seletor}`);
            continue;
          }
          // Setter nativo + evento `input`: num campo controlado pelo React as
          // teclas enviadas por CDP perdiam-se de vez em quando.
          await pagina.evaluate(
            (sel, txt) => {
              const el = document.querySelector(sel);
              const proto =
                el instanceof HTMLTextAreaElement
                  ? HTMLTextAreaElement.prototype
                  : HTMLInputElement.prototype;
              el.focus();
              Object.getOwnPropertyDescriptor(proto, "value").set.call(el, txt);
              el.dispatchEvent(new Event("input", { bubbles: true }));
            },
            passo.seletor,
            passo.texto,
          );
        } else if (passo.tipo === "esperar") {
          await new Promise((r) => setTimeout(r, passo.ms));
        }
      }

      // Provar que o alvo chegou onde queria. Sem isto o guião mede o que
      // apanhar: já gravou duas vezes o mesmo ecrã para dois alvos diferentes e
      // disse que estava tudo bem. Uma base que mente é pior do que não a ter.
      chegou = await pagina
        .waitForFunction(
          (c) => {
            if (c.seletor && !document.querySelector(c.seletor)) return false;
            if (c.texto && !document.body.innerText.includes(c.texto))
              return false;
            return true;
          },
          { timeout: 15000, polling: 250 },
          alvo.confirmar,
        )
        .catch(() => null);
      if (!chegou && tentativa < 3) continue; // tentar de novo, de raiz
    }

    if (!chegou) {
      // O `url` e o `texto` são o que diz onde fomos parar. Sem eles, um alvo
      // que caia noutra página (a aplicação redirecciona sozinha) é
      // indistinguível de um selector mal escrito.
      const visto = await pagina
        .evaluate(() => ({
          url: location.pathname,
          painel:
            document.querySelector(".o-panel-title")?.innerText ||
            "(sem título)",
          gaveta:
            document
              .querySelector(".o-drawer")
              ?.innerText.replace(/\n+/g, " | ")
              .slice(0, 160) || "(sem gaveta)",
          texto: document.body.innerText
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 300),
        }))
        .catch(() => null);
      console.log(
        `  FALHOU   ${etiqueta} — não chegou ao estado esperado: ${JSON.stringify(alvo.confirmar)}`,
      );
      console.log(`      no ecrã: ${JSON.stringify(visto)}`);
      // Os `problemas` trazem o `pageerror` da página. Estavam a ser guardados
      // no relatório e nunca impressos: um alvo falhava por a página ter
      // rebentado e a consola só dizia "não chegou ao estado esperado".
      for (const p of problemas) console.log(`      ${p}`);
      relatorio.push({ etiqueta, estado: "falhou", problemas });
      continue;
    }

    // Captura opcional, so com CAPTURAR=1. Nao e para comparar pixeis -- isso
    // foi tentado e deitado fora. E para a pessoa poder OLHAR: a fotografia de
    // estilos nao regista larguras nem alturas de proposito, por isso nao ve
    // texto a passar para a linha de baixo. Quando uma fatia faz o texto
    // crescer, isso so se confirma a vista.
    if (process.env.CAPTURAR === "1") {
      const png = path.join(destinoCapturas, `${etiqueta}.png`);
      await pagina
        .screenshot({ path: png, fullPage: process.env.CAPTURAR_TUDO === "1" })
        .catch((e) => console.log(`      (captura falhou: ${e.message})`));
    }

    const foto = await fotografarEstilos(pagina);
    if (foto.length < 50) {
      console.log(
        `  VAZIO    ${etiqueta} — só ${foto.length} elementos, o ecrã não desenhou`,
      );
      relatorio.push({
        etiqueta,
        estado: "falhou",
        nota: "ecrã vazio",
        problemas,
      });
      continue;
    }

    if (MODO === "referencia") {
      fs.writeFileSync(
        path.join(DIR_REF, `${etiqueta}.json`),
        JSON.stringify(foto),
      );
      console.log(`  gravado  ${etiqueta}  (${foto.length} elementos)`);
      relatorio.push({
        etiqueta,
        estado: "gravado",
        elementos: foto.length,
        problemas,
      });
    } else {
      const ref = path.join(DIR_REF, `${etiqueta}.json`);
      if (!fs.existsSync(ref)) {
        console.log(
          `  SEM BASE ${etiqueta} — corra o modo "referencia" na main primeiro`,
        );
        relatorio.push({ etiqueta, estado: "sem-base", problemas });
        continue;
      }
      const d = compararEstilos(JSON.parse(fs.readFileSync(ref, "utf8")), foto);
      const igual =
        d.mudados.length === 0 &&
        d.sumiram.length === 0 &&
        d.surgiram.length === 0;
      console.log(
        igual
          ? `  IGUAL    ${etiqueta}  (${foto.length} elementos)`
          : `  MUDOU    ${etiqueta}  ${d.mudados.length} com estilo diferente, ${d.surgiram.length} novos, ${d.sumiram.length} desaparecidos`,
      );
      for (const m of d.mudados.slice(0, 12)) {
        const quem =
          [
            m.classes && `.${m.classes.trim().split(/\s+/).join(".")}`,
            m.texto && `"${m.texto}"`,
          ]
            .filter(Boolean)
            .join(" ") || m.caminho;
        console.log(`      ${quem}`);
        for (const x of m.difs.slice(0, 6))
          console.log(`         ${x.prop}: ${x.antes}  →  ${x.depois}`);
      }
      if (d.mudados.length > 12)
        console.log(`      ... e mais ${d.mudados.length - 12} elementos`);
      fs.writeFileSync(
        path.join(DIR_OUT, `${etiqueta}.diff.json`),
        JSON.stringify(d, null, 2),
      );
      relatorio.push({
        etiqueta,
        estado: igual ? "igual" : "mudou",
        mudados: d.mudados.length,
        surgiram: d.surgiram.length,
        sumiram: d.sumiram.length,
        problemas,
      });
    }
    if (problemas.length)
      problemas.slice(0, 5).forEach((p) => console.log("      !", p));
  }
}

await pagina.close();
await navegador.close();
pararVite();

const destino = MODO === "referencia" ? DIR_REF : DIR_OUT;
fs.writeFileSync(
  path.join(destino, "relatorio.json"),
  JSON.stringify(relatorio, null, 2),
);

const falharam = relatorio.filter((r) =>
  ["sem-base", "falhou"].includes(r.estado),
);
const mudaram = relatorio.filter((r) => r.estado === "mudou");
console.log(`\n${relatorio.length} alvo(s). Resultado em ${destino}`);
if (MODO === "comparar") {
  console.log(
    `  iguais:  ${relatorio.filter((r) => r.estado === "igual").length}`,
  );
  console.log(
    `  mudaram: ${mudaram.length}${mudaram.length ? " → " + mudaram.map((m) => m.etiqueta).join(", ") : ""}`,
  );
}
if (falharam.length)
  console.log(`  por resolver: ${falharam.map((f) => f.etiqueta).join(", ")}`);
process.exit(falharam.length ? 1 : 0);
