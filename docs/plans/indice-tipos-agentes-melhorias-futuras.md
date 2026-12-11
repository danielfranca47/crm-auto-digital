# Índice da página Tipos de Agentes — melhorias futuras

Itens deixados de fora da implementação `indice-tipos-agentes.md`.

## M1 — Barra do topo não fica fixa nas páginas Orion

**Prioridade: por definir**

O `overflow-x: hidden` do `.orion-shell` (`frontend-crm/src/styles/orion.css`) anula o `position: sticky` da
`.o-topbar`, que sai do ecrã ao rolar. Trocar por `overflow-x: clip` resolveria; mexe em todas as páginas Orion,
por isso cada uma tem de ser verificada.

## M2 — Índice em ecrã estreito

**Prioridade: por definir**

Abaixo de 1280px o índice não aparece. Podia virar um menu compacto no topo.
