# Menu lateral do CRM: página atual, nomes e telemóvel

**Branch:** `fix/menu-lateral`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

O menu lateral do `frontend-crm` tem falhas de uso. A correção mantém os componentes shadcn e as
cores atuais, sem redesenho.

---

## Problemas Identificados (estado anterior)

1. **Página atual sem destaque:** `AppSidebar.tsx` passa uma função em `className` ao `NavLink`,
   dentro de `SidebarMenuButton asChild`. O `Slot` do Radix junta as classes como texto e a função
   nunca é executada.
2. **Menu recolhido sem nomes:** nenhum item passa `tooltip`.
3. **Telemóvel, painel sem fundo:** as cores `sidebar-*` não existem em `tailwind.config.ts` nem em
   `index.css`. Em `sheet.tsx`, o `bg-sidebar` substitui o `bg-background` e não gera estilo.
4. **Telemóvel, menu fica aberto** depois de escolher uma página.
5. **Espaço a dobrar** entre ícone e texto: `mr-2` somado ao `gap-2` do componente.

---

## Abordagem

Tudo em `frontend-crm/src/components/AppSidebar.tsx`, com as opções que o componente shadcn já
oferece (`isActive`, `tooltip`, `useSidebar`). `components/ui/` e os tokens de cor ficam como estão.

---

## Plano de Implementação

### Fase 1 — Página atual, nomes e espaçamento

**Objetivo:** destacar só a página atual e mostrar os nomes no menu recolhido.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/AppSidebar.tsx` | `isActive` e classes em texto a partir de `useLocation()`; `tooltip` em todos os itens; sem `mr-2` |

#### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `876cac37` | Página atual destacada, nomes no menu recolhido, espaçamento |

#### Relatório da Fase 1 — o que mudou na prática

**Antes:** todos os itens do menu apareciam a azul, sem indicar a página atual, e o menu recolhido
mostrava só ícones.
**Agora:** só a página atual fica destacada e cada ícone mostra o nome ao passar o rato.
**Para validar:** Cenários P1 e P2.

### Fase 2 — Telemóvel

**Objetivo:** painel opaco que fecha ao escolher uma página.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/AppSidebar.tsx` | `bg-background` no `SidebarContent`; `setOpenMobile(false)` ao tocar num item |

#### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `b578a8f3` | Fundo no painel e fecho ao escolher uma página |

#### Relatório da Fase 2 — o que mudou na prática

**Antes:** no telemóvel o menu aparecia transparente e continuava aberto depois de escolher uma
página.
**Agora:** o painel tem fundo e fecha sozinho.
**Para validar:** Cenário P3.

---

## Checks de Validação

Os cenários P foram corridos em 30/11/2026 num Chrome sem janela, numa página de teste temporária
com o `AppSidebar` real, sem login nem backend. Os cinco problemas foram reproduzidos nessa página
antes da correção.

### Cenário P1 — Página atual
- [x] Abrir Dashboard, Agenda e Monitoramento
- [x] Confirmar: só o item da página atual fica destacado
- **Validado em:** 30/11/2026 — destaque único em `/dashboard`, `/agenda`, `/monitoramento` e `/`,
  e acompanha a navegação por clique

### Cenário P2 — Menu recolhido
- [x] Recolher o menu e passar o rato por cada ícone
- [x] Confirmar: cada ícone mostra o nome
- **Validado em:** 30/11/2026 — os 15 itens mostraram o nome (recolhido pelo botão do menu)

### Cenário P3 — Telemóvel
- [x] Estreitar a janela (menos de 768 px) e abrir o menu
- [x] Confirmar: o painel tem fundo opaco e fecha ao escolher uma página
- **Validado em:** 30/11/2026 — janela de 390 px, fundo opaco e painel fechado após o clique

### Cenário P4 — Sem regressões
- [x] Confirmar: o selo do "Agente Espião" aparece quando há sessão
- [x] Tocar em "Sair" e confirmar que volta ao ecrã de login
- **Validado em:** 30/11/2026 — selo "Novo" com sessão simulada; "Sair" navegou para `/login`

### Cenário C1 — Aplicação real, com sessão iniciada
- [ ] Abrir o CRM a partir desta branch, com backend, e iniciar sessão
- [ ] Confirmar: destaque, nomes, menu no telemóvel e "Sair" comportam-se como em P1 a P4

---

## Ajustes Possíveis Pós-Implementação

- As cores `sidebar-*` usadas por `components/ui/sidebar.tsx` não estão definidas nos tokens.
- Rever grupos e nomes dos itens (ex.: "Pesquisa" e "Prospecção").
- O painel do menu no telemóvel não tem `DialogTitle`, e a consola avisa que falta para leitores de
  ecrã (`components/ui/sidebar.tsx`).
- No menu recolhido, o selo do "Agente Espião" não aparece.
