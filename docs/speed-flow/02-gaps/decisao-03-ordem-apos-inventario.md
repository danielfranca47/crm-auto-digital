# Decisão 03 · Ordem revista depois do inventário

Decidida pelo agente consultor a 28/11/2026, com uma revisão crítica (5 ajustes aceites). Substitui a ordem
da [decisão 02](decisao-02-envios-agenda.md). Caso completo:
`C:\projetos\modelos-agents\briefings\2026-11-28-ordem-apos-inventario-envios.md` (sem commit); sessão
`17c00e72-0e55-4c4c-9c51-f4ec909e3671`. Factos: [inventário](inventario-envios.md). O utilizador vê e corrige.

## Ordem

| # | Trabalho | Cai se faltar tempo? |
|---|---|---|
| 1 | Opt-out: envio real em dois telemóveis + "sim" (depende do utilizador) | Não, e não trava o resto |
| 2 | Análise do AI Profile + Fluxo de Venda (inclui a parte de reenvio do G45, o G46 e o G48) | Não (entregável 1) |
| 3 | G44 + registo do G45 (resposta falhada deixa de aparecer como enviada), ramo a partir do opt-out | A parte do G45 cai primeiro |
| 4 | Atalho de transferência | Não |
| 5 | Bancada por API dos 3 agentes, sobre o ramo do G44 com o atalho | Não (entregável 2) |
| 6 | Agenda: fase 1 (destino + fuso obrigatório + esconder), depois lembrete e check-in, depois tarefas antigas | Sai da semana |
| 7 | Resto da transferência para humano (B2) | Cai |
| 8 | Texto por preencher (C) | Cai primeiro |

## Decisões

- **Condição para o primeiro cliente:** a fase 1 da agenda tem de estar publicada antes de qualquer cliente
  ligar o WhatsApp.
- **Esconder no MVP:** "Enviar agora", prospeção pelo ecrã, pós-compra (o backend deixa de criar as
  tarefas), anexo do follow-up e dossiê. O dossiê só volta a ser corrigido se se verificarem as duas
  condições: caminho de envio reutilizável e um cliente em que quem dá a sessão não é o dono.
- **MVP entregue** (publicar não conta): análise fechada com o plano aprovado; os 3 agentes passam a
  bancada neste computador; pelo menos um cenário passa pelo caminho real e confirma que a conversa ficou
  guardada inteira.

## O que faria o consultor mudar

- Haver data de cliente esta semana, ou ser o cliente a ligar o WhatsApp sozinho: a fase 1 da agenda passa
  para logo a seguir ao G44.
- O envio real do opt-out falhar nos mesmos ficheiros: o G44 espera pela correção do opt-out.

## Do utilizador (segue-se o que está entre parênteses até ele dizer outra coisa)

- Quando chega o primeiro cliente e quem liga o WhatsApp? (Sem data; liga o utilizador. É uma premissa.)
- Dossiê escondido.
- Os outros quatro envios escondidos em vez de corrigidos.
