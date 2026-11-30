# Menu lateral do CRM: ícone de info com explicação das páginas

**Branch:** `feat/info-menu-lateral`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Os nomes do menu não bastam para saber o que cada página faz. O utilizador pediu uma explicação
simples em 10 links, aberta por um ícone de info.

---

## Problemas Identificados (estado anterior)

1. **Sem explicação das páginas:** `AppSidebar.tsx` só mostra o nome, e só com o menu recolhido.
2. **Nomes ambíguos:** "Pesquisa" é o histórico do app Gerador de Leads, e "Assistente IA" é a
   importação de planilhas.

---

## Abordagem

```
Link com explicação → ícone de info ao lado (fora do link)
  ├─ computador → Tooltip (rato ou Tab)
  ├─ telemóvel → Popover (o tooltip do Radix não abre ao toque)
  └─ menu recolhido → ícone escondido, continua só o nome
```

- O ícone é o `SidebarMenuAction` do shadcn, que já reserva espaço à direita. `components/ui/` fica
  intacto.
- O tooltip usa `Portal` do Radix: sem ele, ficaria por baixo do conteúdo da página.
- Sem ícone, por não estarem no pedido: Dashboard, Minha conta, Uso do plano, Assinatura e Sair.

---

## Plano de Implementação

### Fase 1 — Ícone e explicações

**Objetivo:** os 10 links pedidos passam a ter um ícone de info com explicação.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/AppSidebar.tsx` | Campo `description` nos itens; componente `InfoHint` |

#### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `PENDENTE` | Ícone de info e explicações |

#### Relatório da Fase 1 — o que mudou na prática

**Antes:** o menu só mostrava os nomes das páginas.
**Agora:** 10 links têm um ícone de info que explica a página em uma ou duas frases, no computador
(rato ou teclado) e no telemóvel (toque).
**Para validar:** Cenários P1 a P4 (feitos) e C1.

---

## Checks de Validação

Os cenários P foram corridos em 30/11/2026 num Chrome sem janela, numa página de teste temporária
com o `AppSidebar` real, sem login nem backend.

### Cenário P1 — Computador
- [x] Passar o rato por cada ícone de info
- [x] Confirmar: 10 ícones, texto certo, visível por cima da página; fecha ao sair com o rato
- [x] Clicar no ícone: a explicação continua aberta e a página não muda
- **Validado em:** 30/11/2026 — o teste apanhou o fecho ao clicar (o Radix trata o ícone como "clique
  fora"); corrigido com `onPointerDownOutside` antes do commit

### Cenário P2 — Teclado
- [x] Com o foco em "Agenda", carregar em Tab
- [x] Confirmar: a explicação da Agenda abre
- **Validado em:** 30/11/2026

### Cenário P3 — Telemóvel
- [x] Com 390 px, tocar em cada ícone
- [x] Confirmar: a explicação cabe no ecrã, fecha com novo toque e o menu continua aberto
- **Validado em:** 30/11/2026

### Cenário P4 — Sem regressões
- [x] Confirmar: links navegam, selo do Agente Espião visível e sem sobreposição, e o menu recolhido
  mostra só o nome
- **Validado em:** 30/11/2026

### Cenário C1 — Aplicação real, com sessão iniciada
- [ ] Abrir o CRM a partir desta branch, com backend, e iniciar sessão
- [ ] Confirmar: ícones e explicações comportam-se como em P1 a P4
- [ ] Confirmar: os 10 textos estão corretos e claros

---

## Ajustes Possíveis Pós-Implementação

- O nome mostrado no menu recolhido não usa `Portal` e fica por baixo de conteúdo com `z-index` acima
  de 10 (visto na página de teste).
- `vite.config.ts` fixa `hmr.clientPort` em 5173: noutra porta, a página recarrega em ciclo.
