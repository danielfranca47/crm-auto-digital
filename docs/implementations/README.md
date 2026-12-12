# docs/implementations — Guia para o Developer

## O que é esta pasta

Documentos de trabalho para features e fixes em desenvolvimento. Cada arquivo
acompanha uma implementação do início ao fim — do diagnóstico inicial aos testes
validados. São documentos temporários: quando tudo estiver validado, o conteúdo
relevante é migrado para `docs/architecture/` e o arquivo é deletado.

---

## Ficheiros

### Ficheiros com `_` — guias e processos (permanentes)

| Ficheiro | Para que serve |
|---|---|
| `_guia-documentar-implementacao.md` | Processo completo: como o Claude cria e mantém um arquivo de implementação (Plan Mode, estrutura, ciclo de vida) |
| `_template-implementacao.md` | Exemplo concreto preenchido — como fica um arquivo bem estruturado na prática |
| `_processo-graduacao-implementacao.md` | O que fazer quando um arquivo está completo: migrar para architecture, deletar, sugerir próximos passos |
| `_guia-resolucao-conflitos.md` | Como resolver um conflito de `git merge` sozinho: mecânico vs. comportamento, heurística de decisão, relatório pós-merge |
| `_validacoes-pendentes.md` | Lista única dos testes com dados reais que faltam em trabalho **já mergeado em `main`** — substitui as fichas dessas features, apagadas em 12/12/2026 |

### Ficheiros de dados de sessão (gitignored, não são guias)

| Ficheiro | Para que serve |
|---|---|
| `_conta-teste-local.md` | Credenciais da conta de teste — preenchido uma única vez, referenciado pelas sessões de teste em vez de repetido |
| `_sessao-teste-corrente.md` | Rascunho de trabalho de uma sessão de teste automatizado via browser (MCP) — sobrescrito a cada sessão nova, nunca acumula |

### Ficheiros regulares — implementações activas

Arquivos em andamento ou recém-completados. Seguem o padrão do template. Nenhum deles
tem código em `main`: o que já foi entregue está descrito em `docs/architecture/` e o
que falta confirmar com dados reais está em `_validacoes-pendentes.md`.

Em 12/12/2026 (estado depois da limpeza de `docs/`):

| Ficheiro | Estado |
|---|---|
| `feat-backup-volumes-producao.md` | Fase 1 feita na branch `feat/backup-volumes-producao` (worktree activa), por juntar |
| `feat-fila-turno-do-dia-avaliador.md` | Fase 3 da fila automática — código em `main`, 9 confirmações operacionais em aberto (rotina nocturna, consumo, autor do push) |
| `feat-fila-poder-de-merge.md` | Fase 4 da fila — aguarda Plan Mode |
| `feat-fila-arranque-de-dia-e-painel.md` | Fase 5 da fila — aguarda Plan Mode |
| `feat-tags-de-contato.md` | Aguarda Plan Mode; a noite deixou o diagnóstico na branch `claude/feat-tags-de-contato` |
| `feat-workflows-por-gatilho.md` | Aguarda Plan Mode; diagnóstico na branch `claude/feat-workflows-por-gatilho` |
| `feat-workflows-canvas-de-nos.md` | Aguarda Plan Mode; decisões em aberto na branch `claude/feat-workflows-canvas-de-nos` |
| `fix-agendamento-le-fluxo-de-venda.md` | Aguarda Plan Mode; dependências todas em `main` (ver `docs/plans/plano-sprint-2026-10-26-agenda-sensi-vitae.md`) |
| `otimizar-imagem-hero-lara-desktop.md` | Aguarda Plan Mode |

> **Status `Aguardando Plan Mode`:** um arquivo pode aparecer aqui já criado mas sem
> Plan Mode ter rodado ainda, com só a secção "Motivação" preenchida — normalmente
> gerado pelo comando `/statusplans-avancar` (ver
> [`.claude/commands/statusplans-avancar.md`](../../.claude/commands/statusplans-avancar.md) e
> [`docs/plans/_guia-analise-planos.md`](../plans/_guia-analise-planos.md)) para não
> gastar tokens investigando código em vários itens de um sprint de uma vez. Para
> retomar um desses, basta pedir para continuar aquele arquivo — o Passo 0 roda nesse
> momento, usando a Motivação já escrita como ponto de partida.
>
> **Linha `**Autonomia:**` e fila automática:** um ficheiro "Aguardando Plan Mode"
> pode ser pego pelo agente que executa a fila sozinho, a não ser que tenha
> `**Autonomia:** manual` no cabeçalho (sem a linha vale `noturna`). O trabalho
> desse agente fica numa branch `claude/<slug>`, com um destes estados no
> ficheiro: `Implementado de noite — por validar`, `Só plano — precisa da tua
> decisão`, `Interrompido de noite — continuar`, `À espera da tua decisão`,
> `Avaliado: não passou`. Regras em
> [`docs/ops/fila-automatica.md`](../ops/fila-automatica.md).
>
> O mesmo formato é usado pelos comandos de discovery (`/discovery-levantar` para bugs
> confirmados, `/discovery-decidir` para investigações promovidas — ver
> [`docs/discovery/`](../discovery/)); nesse caso a linha `**Origem:**` aponta para o
> levantamento ou para a investigação.

---

## Como funciona o ciclo de vida

```
Tu describes uma melhoria ou bug
  → Claude: Plan Mode (diagnóstico + plano)
  → Tu aprovares
  → Claude cria o arquivo + implementa + commit
  → Claude escreve checks + "Relatório da Fase N" (linguagem simples)
  → Claude pergunta: testar agora via browser (MCP)?

Testes executados (ao vivo ou reportados por ti, mesmo numa conversa nova)
  → Claude actualiza [x] neste arquivo

Arquivo com todos os checks obrigatórios [x]
  → Claude segue _processo-graduacao-implementacao.md
  → Migra para docs/architecture/
  → Triagem da secção "Ajustes Possíveis" (Passo 5b): pergunta quais são
    válidos e a prioridade; migra para implementations/ (urgente) ou plans/
    (não-urgente)
  → Deleta este arquivo
```

---

## Prompts úteis

### Quero começar uma nova feature ou fix

```
Segue o processo em docs/implementations/_guia-documentar-implementacao.md.
Quero [descrever a feature/bug].
```

### Quero continuar uma feature que estava em andamento

```
Abre docs/implementations/[nome-do-arquivo].md, lê o estado actual e
continua de onde ficou. Qual é a próxima fase?
```

### Quero saber o estado de tudo o que está em desenvolvimento

```
Lê todos os arquivos docs/implementations/ (exceto os com _) e dá-me
um resumo: o que está completo, o que está em andamento, o que falta.
```

> **Atalho:** o comando `/statusdev` faz exactamente isto — tabela com impacto,
> % concluído, worktree activa e prioridade recomendada — ver
> [`.claude/commands/statusdev.md`](../../.claude/commands/statusdev.md).

### Quero graduar um arquivo que está completo

```
O arquivo docs/implementations/[nome].md está com todos os checks validados.
Segue docs/implementations/_processo-graduacao-implementacao.md.
```

### Quero ver o que falta para completar um arquivo específico

```
Lê docs/implementations/[nome].md e lista só os checks pendentes [ ].
O que falta para estar completo?
```

### Quero que o Claude saiba o contexto antes de trabalhar

```
Antes de começar, lê docs/implementations/[nome].md e docs/architecture/_mapa-sistema.md
para teres contexto completo.
```

---

## O que esperar do Claude

**Ao criar um arquivo:**
- Entra em Plan Mode e faz diagnóstico antes de escrever código
- Aguarda a tua aprovação antes de avançar
- Cria o arquivo com estrutura completa (motivação, problemas, abordagem, fases, checks)
- Cada fase tem um commit associado com o hash registado no arquivo

**Ao actualizar um arquivo (testes ou nova fase):**
- Marca `[x]` com data e observação após cada cenário validado
- Adiciona nova fase ao final se um bug for encontrado (não edita o que já existia)
- Actualiza o `**Status:**` quando tudo estiver validado

**Ao graduar um arquivo:**
- Lê `_processo-graduacao-implementacao.md` e segue os passos
- Antes de deletar, faz a triagem obrigatória da secção "Ajustes Possíveis" /
  "Fora do Escopo" (Passo 5b): pergunta quais itens são válidos e qual a
  prioridade, e migra os validados para `docs/implementations/` (urgente) ou
  `docs/plans/` (não-urgente) — nunca descarta esses itens em silêncio
- Só migra o que é arquitecturalmente relevante (comportamentos, schemas, fluxos)
- Deixa o histórico de fases no git log

---

## Quando um arquivo fica "completo"

Um arquivo está pronto para graduação quando:
- `**Status:**` diz `Todos os cenários validados`
- Todos os checks obrigatórios têm `[x]` (edge cases com `[⏭️]` são aceitáveis)
- Não há fases abertas sem commit associado

Se tiveres dúvida, pede:
```
O arquivo [nome].md está pronto para graduar? O que falta?
```
