# Decisão 05 · Transferência depois do atalho novo, e a recuperação de carrinho (G52)

Decidida pelo agente consultor a 30/11/2026, com uma revisão crítica (4 ajustes aceites, nenhum recusado).
Ajusta a ordem da [decisão 04](decisao-04-ai-profile.md). Caso completo:
`C:\projetos\modelos-agents\briefings\2026-11-30-transferencia-e-g52.md` (sem commit); sessão
`17c00e72-0e55-4c4c-9c51-f4ec909e3671`.

## Factos (confirmados no código a 30/11)

- Com o atalho novo, "Quero fazer uma reclamação" e "Preciso de suporte" deixam de transferir; "Quero falar
  com o responsável" nunca transferiu.
- Para um pedido do cliente, só o atalho transfere. O sinal da Mãe só é registado
  (`decision_engine.py:6210`).
- As Filhas prometem "Vou confirmar essa informação com a equipa" (`decision_engine.py:159-168`) e ninguém é
  avisado (gap G30).
- A recuperação de carrinho procura "http" quando só a 1.ª bolha está gravada (`routes/executor.py:1613-1635`);
  o resto entra depois por `sent-body` (`:1656-1680`) sem nova verificação.

## Pergunta 1 · Transferência

**Uma fatia pequena de B2 entra como nova fase do ramo `fix/atalho-transferencia`; publicam-se juntos.**

1. O sinal da Mãe passa pela política de transferência que já existe (por omissão: bot ligado, aviso no CRM).
2. O sinal das Filhas só avisa o dono, sem transferir.
3. Os pedidos completos de reclamação voltam ao atalho ("quero fazer uma reclamação", "quero reclamar").

**Primeiro passo da fase:** confirmar, 3 frases × 3, que a Mãe dá o sinal ("o responsável", "alguém, não um
robô", "reclamação"). Se não der, essas frases entram no atalho e a fatia fica só com as Filhas.

**Na bancada:** as frases que devem avisar avisam 3 em 3; no máximo 1 aviso falso em cerca de 10 conversas
normais de venda; um cenário pelo caminho real confirma o aviso no CRM.

## Pergunta 2 · G52: dentro da F1

1. A verificação do carrinho corre com a resposta completa (sem criar dois follow-ups).
2. O critério passa a "link do domínio do link de pagamento guardado"; com o campo vazio, fica o "http".

Se a F1 passar de uma sessão, a parte 1 sai sozinha para uma fase do ramo do G44.

## Ordem

Aprovar o plano → envio real do opt-out → conversa inteira (feito) → **F1 + G52** → **atalho + fatia** → F3
→ bancada → fim da semana. Depois: F2 → agenda → F4 → V4 → F5 → resto de B2 → F6 → C.

**Condição do primeiro cliente (muda):** fase 1 da agenda + F2 + **o atalho com a fatia, publicados juntos**.

## O que faria mudar

- O dono lê todas as conversas no próprio telemóvel: a fatia sai da condição e desce para depois da bancada.
- Mais de 1 aviso falso em 10 conversas normais: o sinal da Mãe passa a só avisar.

## Escolhas de negócio (segue-se a primeira até o utilizador dizer outra coisa)

1. Numa transferência, o bot continua ligado e o dono é avisado · ou o bot cala-se.
2. A reclamação volta ao atalho · ou depende só da IA.
