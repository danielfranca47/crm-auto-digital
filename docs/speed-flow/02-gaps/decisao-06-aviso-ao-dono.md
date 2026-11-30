# Decisão 06 · O dono lê as conversas no telemóvel, e as dúvidas C1-C6 da F1

Decidida pelo agente consultor a 30/11/2026, com uma revisão crítica (3 ajustes aceites, nenhum recusado).
Ajusta a [decisão 05](decisao-05-transferencia-e-carrinho.md). Caso completo:
`C:\projetos\modelos-agents\briefings\2026-11-30-conversas-no-telemovel-e-duvidas-f1.md` (sem commit);
sessão `17c00e72-0e55-4c4c-9c51-f4ec909e3671`.

**Facto novo (utilizador, 30/11):** o dono lê as conversas do agente no próprio telemóvel "em muitos casos".

## A fatia do ciclo 21 parte-se em duas

**Fica antes da F3 e na condição do primeiro cliente** (ramo `fix/atalho-transferencia`, fase nova):

- Entram no atalho, inteiras e por palavras inteiras: "quero fazer uma reclamação", "quero reclamar",
  "quero falar com o responsável", "quero falar com alguém, não com um robô".
- O sinal das Filhas ("vou confirmar com a equipa") cria o aviso que já existe no CRM; não transfere e não se
  mede o aviso falso.
- Bancada: as frases novas transferem 3 em 3; não transferem "não quero fazer uma reclamação, é só uma
  dúvida" nem "quero reclamar o meu desconto". Se "quero reclamar" falhar, sai do atalho.

**Desce para depois da bancada e da agenda, e sai da condição:** o sinal da Mãe a transferir (ciclo 22).

**O que faria mudar:** os donos não abrem o CRM (o canal passa a ser WhatsApp, com a agenda); as Filhas dizem
"vou confirmar" em mais de 1 em 10 conversas normais (a frase passa a um texto que não promete nada).

## F1: C1 a C6 confirmadas (enviadas à sessão do ciclo 14)

| # | Decisão |
|---|---|
| C1 | Com "preço só depois", o código apaga só valores em dinheiro; sem moeda, avisa no Resumo em vez de apagar |
| C2 | Aviso no ecrã das contas que usam o "preço antigo" como atual; contagem em produção só de leitura |
| C3 | O link não vai no exportar/importar; o Resumo avisa quando falta |
| C4 | O G52 entra na mesma fase: marcação e carrinho leem a resposta inteira |
| C5 | A saudação não recebe a oferta; um cenário com "quanto custa?" na primeira mensagem |
| C6 | Sem regra nova; medir na bancada |

## Ordem

Envio real do opt-out → conversa inteira (feito) → **F1 + G52** → **atalho com as frases + aviso das
Filhas** → F3 → bancada → fim da semana. Depois: F2 → agenda → **sinal da Mãe** → F4 → V4 → F5 → resto de B2
→ F6 → C.

**Condição do primeiro cliente:** fase 1 da agenda + F2 + o atalho com as frases novas e o aviso das Filhas.

## Escolhas de negócio (segue-se a primeira até o utilizador dizer outra coisa)

1. O aviso ao dono aparece no CRM · ou vai por WhatsApp (envio que ainda não existe).
2. As frases novas entram no atalho, com o bot ligado · ou ficam fora.
3. As contas que usam o "preço antigo" como atual são avisadas no ecrã antes de publicar · ou não.
