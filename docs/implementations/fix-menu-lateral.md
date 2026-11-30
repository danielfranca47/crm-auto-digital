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

### Fase 2 — Telemóvel

**Objetivo:** painel opaco que fecha ao escolher uma página.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/AppSidebar.tsx` | `bg-background` no `SidebarContent`; `setOpenMobile(false)` ao tocar num item |

---

## Checks de Validação

### Cenário P1 — Página atual
- [ ] Abrir Dashboard, Agenda e Monitoramento
- [ ] Confirmar: só o item da página atual fica destacado

### Cenário P2 — Menu recolhido
- [ ] Recolher o menu (Ctrl+B) e passar o rato por cada ícone
- [ ] Confirmar: cada ícone mostra o nome

### Cenário P3 — Telemóvel
- [ ] Estreitar a janela (menos de 768 px) e abrir o menu
- [ ] Confirmar: o painel tem fundo opaco e fecha ao escolher uma página

### Cenário P4 — Sem regressões
- [ ] Confirmar: o selo do "Agente Espião" aparece quando há sessão
- [ ] Tocar em "Sair" e confirmar que volta ao ecrã de login

---

## Ajustes Possíveis Pós-Implementação

- As cores `sidebar-*` usadas por `components/ui/sidebar.tsx` não estão definidas nos tokens.
- Rever grupos e nomes dos itens (ex.: "Pesquisa" e "Prospecção").
