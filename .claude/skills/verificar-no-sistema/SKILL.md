---
name: verificar-no-sistema
description: Verificar no sistema antes de perguntar — quando surge uma dúvida sobre como o produto se comporta ou se configura (uma pergunta ao utilizador sobre o comportamento do agente, "isto já se pode configurar?", "isto já existe?", uma escolha de negócio saída de uma análise). Procura no AI Profile, no resto do CRM e no motor o que já existe e se funciona.
---

# Verificar no sistema antes de perguntar

Ao utilizador chega só o que o sistema não responde. Uma configuração conta quando aparece no ecrã **e**
o motor a lê.

## 1. Escrever as dúvidas

Cada dúvida como um comportamento concreto: "depois do pedido para parar, os lembretes saem?".

**Concluído quando:** cada dúvida cabe numa frase com um só comportamento.

## 2. Procurar nos quatro níveis

Para cada dúvida, por esta ordem:

1. **AI Profile no ecrã:** `frontend-crm/src/components/agente/` e `frontend-crm/src/pages/AiProfile.tsx`;
   a lista de campos é `AgentConfig` em `frontend-crm/src/types/agente.ts`. Lê o texto que o utilizador vê,
   porque o nome do campo pode dizer outra coisa.
2. **Outros controlos do CRM:** cartão do lead, páginas e ações por contacto em `frontend-crm/src/`.
3. **Onde se grava:** `saveConfig` em `frontend-crm/src/services/api.ts`, que separa os campos de topo dos
   que vão dentro de `offer_pack`.
4. **Quem lê:** procura o nome do campo em `backend-crm/`, `backend-executors/app/` e `backend-core/app/`,
   descontando testes e o código que só guarda e devolve. Confirma que lê do mesmo sítio onde se grava, e
   que o caminho em causa (resposta, lembrete, follow-up, prospeção) passa por essa leitura.

O código é a verdade; os docs do AI profile servem para encontrar nomes.

**Concluído quando:** cada dúvida tem `ficheiro:linha` para o que se encontrou, ou a lista do que se
procurou sem encontrar.

## 3. Classificar

| Estado | O que fazer |
|---|---|
| Configura-se e funciona | Responde com o sítio no ecrã. Não há pergunta |
| Está no ecrã e não tem efeito | É um gap: propor ligar o campo existente em vez de criar outro. Antes, ver as decisões já tomadas sobre ativar campos sem efeito (`docs/speed-flow/`, `docs/discovery/`) |
| Existe em parte | Dizer o que já serve e o que falta; pergunta só sobre o que falta |
| Não existe | Pergunta ao utilizador, com recomendação, opção por omissão e se seria campo configurável ou regra fixa |

**Concluído quando:** cada dúvida tem um estado.

## 4. Responder

```markdown
| Dúvida | Já se configura? | Onde | O motor lê? | O que ainda tens de decidir |
```

Em linguagem simples; os `ficheiro:linha` vão para o registo técnico. Se o que se encontrou contrariar uma
decisão já tomada pela skill `analise-fundamentada`, diz qual é o facto novo e leva-o ao passo 7 dela.

**Concluído quando:** o utilizador vê a tabela e só lhe são pedidas as decisões que sobram.
