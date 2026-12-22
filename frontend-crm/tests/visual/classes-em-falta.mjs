/**
 * Varredura: toda a classe `o-*` escrita num `className` existe no orion.css?
 *
 * Uma classe CSS inexistente e silenciosa -- nao ha erro de build, nao ha aviso
 * na consola, e o TypeScript nao olha para dentro de uma string de `className`.
 * Quando falta a base (`"o-btn-sm"` sem `"o-btn"`), o preflight do Tailwind poe
 * `border: 0` e `padding: 0` no `button` e o resultado nem parece um botao:
 * parece texto. Foi assim que `o-btn-sm`, `o-btn-ghost` e `o-input-error`
 * estiveram escritas em 18 sitios sem existir em lado nenhum.
 *
 *   node frontend-crm/tests/visual/classes-em-falta.mjs
 *
 * Sai com 1 se faltar alguma -- serve como teste.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const raiz = 'frontend-crm/src';

// Os comentarios saem primeiro: varios explicam uma classe escrevendo-lhe o
// nome com ponto (`.o-input-error`), e sem os tirar a varredura leia-os como
// definicoes -- dava-se por definida uma classe que so existe no comentario.
const css = readFileSync(join(raiz, 'styles/orion.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, ' ');

const definidas = new Set([...css.matchAll(/\.(o-[a-z0-9-]+)/g)].map(m => m[1]));

function tsx(dir) {
  return readdirSync(dir).flatMap(nome => {
    const p = join(dir, nome);
    return statSync(p).isDirectory() ? tsx(p) : (nome.endsWith('.tsx') ? [p] : []);
  });
}

const faltam = new Map();

for (const ficheiro of tsx(raiz)) {
  const txt = readFileSync(ficheiro, 'utf8');
  for (const m of txt.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{\s*'([^']*)'\s*\})/g)) {
    const bruto = m[1] ?? m[2] ?? m[3] ?? '';
    // Dentro de `${...}` ha expressoes (ternarios) com as suas proprias strings
    // de classes: tirar a expressao e ficar com o conteudo das strings dela.
    const expr = [...bruto.matchAll(/\$\{([^}]*)\}/g)].map(e => e[1]).join(' ');
    const deDentro = [...expr.matchAll(/['"]([^'"]*)['"]/g)].map(e => e[1]).join(' ');
    const limpo = `${bruto.replace(/\$\{[^}]*\}/g, ' ')} ${deDentro}`;

    for (const cls of limpo.split(/\s+/)) {
      if (cls.startsWith('o-') && !definidas.has(cls)) {
        if (!faltam.has(cls)) faltam.set(cls, new Set());
        faltam.get(cls).add(basename(ficheiro));
      }
    }
  }
}

for (const [cls, ficheiros] of [...faltam].sort()) {
  console.log(`  ${cls}  em  ${[...ficheiros].sort().join(', ')}`);
}
console.log(
  faltam.size
    ? `FALHA: ${faltam.size} classe(s) usadas e nao definidas no orion.css`
    : `OK: todas as classes o-* usadas existem (${definidas.size} definidas no orion.css)`,
);
process.exit(faltam.size ? 1 : 0);
