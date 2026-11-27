# Decisão 02 · Envios de agenda e ordem do trabalho

Decidida pelo agente consultor a 27/11/2026, depois dos ciclos 1 a 3. Caso completo:
`C:\projetos\modelos-agents\briefings\2026-11-27-gaps-envios-agenda.md` (sem commit); sessão
`46ae612b-91aa-4886-968e-d0360528fb6e`. O utilizador vê e corrige.

## Factos

| Facto | Prova |
|---|---|
| Lembretes de marcação nunca são enviados e ficam como enviados | `feat-opt-out-e-avisos.md`; produção 2 de 2 |
| Dossiê nunca é enviado | `fix-dossie-antecedencia.md`; produção: 1 tarefa pendente, 0 tentativas |
| Dossiê e lembrete mostram a hora em UTC; o fuso do perfil também decide a hora da marcação | `meeting_scheduler.py:225`; `types/agente.ts:393` (ecrã propõe São Paulo) |
| Follow-up, lembrete e check-in iriam para o número do negócio se o campo da ligação for preenchido | `followup_channel_context.py:51`; hoje 0 de 4 ligações |
| Por verificar: envios do Fluxo de Venda pelo tipo de tarefa do programa local | `routes/executor.py:247-352` |

## Decisões

**Ordem**
1. B1 (opt-out), sem esperar pelos lembretes. Só está pronto com um envio real verificado num telemóvel de
   teste.
2. Inventário dos envios, só de leitura, numa sessão.
3. `fix/envios-de-agenda` (um ramo, cinco fases: fuso; destino, publicável sozinho; lembrete envia de
   facto; não enviar tarefas antigas; deixar de criar tarefas de dossiê).
4. Correção mínima do atalho de transferência: tirar de `fast_path.py` as palavras soltas, com teste da
   lista de frases.
5. Análise do AI Profile + Fluxo de Venda (usa o inventário; em sequência, não em paralelo).
6. Resto do B2. 7. C.

**Condição:** nenhum cliente novo liga o WhatsApp antes de estar publicada a correção do destino.

**Lembrete:** corrigir. **Dossiê:** esconder no MVP (sai do ecrã e deixa de criar tarefas). A parte A não
se publica sozinha; fica guardada.

**"Retomar todos":** corrigir no B1; salta quem pediu para parar e mostra quantos ficaram de fora.

**Fuso:** o ecrã obriga a escolher, com Lisboa e São Paulo à cabeça. Perfis e reuniões existentes: só
contar; corrigir pede "sim", conta a conta.

**Tarefas antigas:** regra em código, sem mexer em dados: não enviar se a reunião já começou ou se a hora de
envio passou há mais de 2 horas.

**Inventário, âmbito:** resposta da IA, follow-up, lembrete, ações do Fluxo de Venda, confirmação do
opt-out (quem cria, por onde sai, se respeita o opt-out, criados contra enviados em produção) e três
contagens: fuso do perfil contra indicativo do número; transferências por palavra-chave em 30 dias; se o
core preenche o número do negócio ao ligar o WhatsApp.

**Entregue nesta semana:** plano da análise (AI Profile + Fluxo de Venda) aprovado e os 3 agentes a passar a
bancada por API. Se faltar tempo, caem o resto do B2 e o C.

## O que faria o consultor mudar

- Muitas transferências por palavra-chave em produção: o atalho passa à frente da agenda.
- O envio real do B1 falhar: o B1 espera pelo inventário.
- O inventário mostrar um envio reutilizável depois do lembrete: o dossiê e a parte A entram como fase.
- Um cliente pagante em que quem dá a sessão não é o dono: corrigir o dossiê em vez de o esconder.
- "Retomar todos" deixar o agente calado na mesma: aceita-se como limitação escrita.
- Fusos todos certos e só clientes brasileiros na fila: o fuso obrigatório desce para depois do lembrete.

## Escolhas de negócio do utilizador (segue-se o que está acima até ele dizer outra coisa)

Esconder o dossiê; corrigir o lembrete; fuso obrigatório no ecrã; limite de 2 horas nas tarefas antigas.
