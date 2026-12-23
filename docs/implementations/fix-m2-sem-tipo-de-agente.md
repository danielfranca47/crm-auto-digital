# fix — Conta sem tipo de agente escolhido: o que cada ecrã mostra

**Branch:** `fix/m2-sem-tipo-de-agente`
**Status:** Em andamento
**Autonomia:** manual
**Fecha:** M2 de `docs/plans/ai-profile-pagina-melhorias-futuras.md`
**Aberto em:** 2026-12-23

---

## Motivação

O M2 diz que o card «Seções críticas» do Resumo mostra `0 de 0 preenchidas` com
selo de completo *«quando a conta tem um `template_key` que a página não
conhece»*, e deixa em aberto o que mostrar nesse caso.

Ao investigar, a premissa muda de natureza em dois pontos.

### 1. Só existe um `template_key` desconhecido, e quem o escreve é o backend

`_validate_template_key` (`backend-core/app/api/ai_profiles.py:373`) só aceita as
4 chaves de `AI_TEMPLATES`, e essas 4 são exactamente as que o frontend conhece
em `KNOWLEDGE_CATEGORIES_BY_TEMPLATE` e `TEMPLATE_KEY_LABELS`
(`frontend-crm/src/types/agente.ts:536,1002`). **Não há chave legada por aí.** O
único valor desconhecido é a string vazia — e ela nasce no próprio backend:

```python
# backend-core/app/api/ai_profiles.py:529-550 — GET /ai-profiles/me
if not profile:
    profile = _upsert_ai_profile(db=db, user_id=current_user.id,
        data={"template_key": "", "name": "", ...})
```

Nada mais a define antes disso: o `OnboardingWizard` não lhe toca, e nenhuma
rota leva a `/onboarding`. Logo isto não é um caso raro de contas estranhas — é
o estado de **todas as contas novas**, na primeira vez que abrem `/ai-profile`.

O nome honesto do estado não é «não reconhecido». É **«ainda não escolheu o tipo
de agente»**.

### 2. A mesma causa produz mais dois efeitos

A string vazia atravessa o `??` de `api.ts:1482`, porque `??` só apanha
`null`/`undefined`. A partir daí:

| # | Onde | O que acontece |
|---|---|---|
| a | `AiProfile.tsx:373,208` | `KNOWLEDGE_CATEGORIES_BY_TEMPLATE[""] ?? []` → 0/0 → `criticalFilled === criticalTotal` → **selo verde «Configurado»** — o item M2 |
| b | `CamadaConhecimento.tsx:1030,1231` | a mesma consulta dá lista vazia e o `{guidedCategories.length > 0 && …}` não desenha nada: a Base de Conhecimento aparece **em branco, sem dizer porquê** |
| c | `api.ts:1674` → `ai_profiles.py:575` | o PUT envia `template_key: ""`, o backend valida e devolve **400 Invalid template_key**: a conta nova **não consegue gravar** nada até escolher um tipo |

### Decisões do utilizador (conversa de 2026-12-23)

- O card diz **«Escolha o tipo de agente»**, sem selo, e leva à Camada 1.
- Corrigem-se **os três** efeitos, não só o card.

---

## Abordagem

Uma ideia só, em três sítios: **a string vazia quer dizer «ainda não escolheu», e
cada ecrã di-lo em vez de inventar uma resposta.**

### O que não vai ser feito, e porquê

**Não trocar `""` por `sdr_padrao` em lado nenhum.** É a correcção de uma linha
que resolve os três sintomas de uma vez, e é exactamente a mentira que o M2 veio
tirar da página: passaria a mostrar «SDR Padrão» como tipo de agente a quem não
escolheu nada — um indicador falso a tapar outro. O precedente contra isso já
está na mesma grelha: o card «Tipo de agente» mostra `—` sem selo
(`AiProfile.tsx:149`).

---

## Plano de Implementação

### Fase 1 — A rede

O guião de regressão já tem API simulada, mas o `PERFIL` que serve **não traz
`template_key` nenhum** — logo cai no `??` e vale `sdr_padrao`. O caminho
partido nunca é exercitado.

- `orion-regressao.mjs`: o `corpo()` passa a fundir `alvo.perfil` no `PERFIL`
  servido, para um alvo poder semear o seu próprio estado de conta.
- `alvos.json`: dois alvos no Resumo (`/ai-profile`) — `resumo-com-tipo`
  (perfil normal) e `resumo-sem-tipo` (`template_key: ""`).
- Referência tirada **na `main`** só para `resumo-com-tipo`. O `resumo-sem-tipo`
  não pode ter referência na `main`: lá ele mostra o defeito.

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `26ae4419` | `alvo.perfil` no guião, dois alvos no Resumo, referência tirada |

### Relatório da Fase 1, em linguagem simples

O guião de testes servia **a mesma conta de mentira a todos os ecrãs**, e essa
conta nem sequer tinha tipo de agente definido — o que caía no caminho «não
veio nada, usa o padrão» e dava `sdr_padrao`. Resultado: o estado que o M2
descreve nunca era testado por ninguém.

Agora um alvo pode semear a sua própria conta. Com isso, a prova do defeito,
com a base de conhecimento **igualmente vazia** nas duas:

| Conta | O card diz | Selo |
|---|---|---|
| **sem** tipo escolhido | «0 de 0 preenchidas» | **verde, «Configurado»** |
| com tipo escolhido | «0 de 3 preenchidas» | vermelho, «Crítico» |

O mesmo ecrã, com o mesmo nada preenchido, diz a uma conta que está tudo bem e
à outra que está crítico. É isto que a Fase 2 corrige.

### Fase 2 — Os três sítios

**`frontend-crm/src/pages/AiProfile.tsx`** — o `KnowledgeSummary` (linha 27)
ganha o estado em vez de o esconder num zero: `criticalTotal` passa a
`number | null`, com `null` quando `KNOWLEDGE_CATEGORIES_BY_TEMPLATE[template_key]`
é `undefined` (linha 373). Com `null`, o card mostra «Escolha o tipo de agente»,
**sem `status`** e sem `critical`, e navega para `'c1'`; o contador da navegação
(linha 351) não conta nada.

Passar `status` indefinido é o contrato escrito do componente — *«Indefinido = o
card não mostra selo (use isto quando o estado não é aferível)»*
(`ui/EditCard.tsx:6`).

**`frontend-crm/src/components/agente/CamadaConhecimento.tsx`** — no
`{guidedCategories.length > 0 && (` (linha 1231) entra o outro ramo: quando
`rawBaseCategories.length === 0`, um `.o-alert .o-alert-info` com ligação a
`/ai-profile/identidade`. Condicionado a `rawBaseCategories` e não a
`guidedCategories`, para não aparecer quando é só um filtro sem resultados —
esse caso já tem mensagem própria (linha 1283).

**`frontend-crm/src/services/api.ts`** — no corpo do `PUT /ai-profiles/me`
(linha 1674), o `template_key` só vai quando tem valor. O backend fica como
está: continua a recusar chaves inválidas, que é o que deve fazer.

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `(a registar)` | Os tres sitios: o card do Resumo, o aviso da Camada 4, o corpo do PUT |

### Relatório da Fase 2, em linguagem simples

Uma conta nova, antes de escolher o tipo de agente, via três coisas erradas.
Esta fase arruma as três.

**1. O card «Seções críticas» dizia que estava tudo configurado.** Mostrava «0 de
0 preenchidas» com o selo verde *Configurado*. Zero de zero dá certo na conta,
mas a frase era falsa: não havia seções nenhumas porque ainda não havia tipo de
agente escolhido. Agora o card diz **«Escolha o tipo de agente»**, explica por
baixo que as seções dependem dessa escolha, **não mostra selo nenhum** (porque
não há nada que se possa aferir) e, ao ser clicado, leva à Camada 1, que é onde
a escolha se faz. O contador ao lado de «Conhecimento», na navegação lateral,
também deixa de aparecer: não há nada por contar.

**2. A Base de Conhecimento (Camada 4) abria em branco, sem dizer porquê.** As
seções dessa camada vêm todas do tipo de agente, e sem tipo escolhido a lista
vinha vazia — a página desenhava-se sem nada e sem explicação. Agora mostra um
aviso a dizer que as seções dependem do tipo de agente, com uma ligação directa
à Camada 1.

**3. A conta nova não conseguia gravar nada.** Este era o mais grave, e não
estava no pedido original — apareceu ao investigar. Ao gravar qualquer alteração
no agente, o CRM mandava ao servidor o tipo de agente «vazio». O servidor só
aceita os quatro tipos que conhece, recusava o vazio e devolvia erro — ou seja,
uma conta nova não conseguia guardar o nome do agente, a empresa, nem nada, até
escolher um tipo primeiro. Agora o CRM só manda esse campo quando ele tem valor.
O servidor fica como está: continua a recusar tipos inválidos, que é o correcto.

**O que não foi feito, de propósito:** não se pôs «SDR Padrão» como tipo por
omissão. Era a correcção de uma linha que resolvia os três sintomas de uma vez,
e é exactamente a mentira que este trabalho veio tirar da página — passaria a
mostrar um tipo de agente escolhido a quem não escolheu nenhum.

### A prova de que na `main` isto estava partido

O mesmo guião, contra o servidor que serve o código de `main` e contra o da
branch, com o perfil semeado com o tipo de agente vazio:

| O que se mede | `main` | Esta branch |
|---|---|---|
| Texto do card | `0 de 0 preenchidas` | `Escolha o tipo de agente` |
| Selo do card | `o-badge-ok = Configurado` | **nenhum** |
| Contador na navegação | sem contador | sem contador |
| Aviso na Camada 4 | **nenhum** | aviso + ligação a `/ai-profile/identidade` |
| `template_key` no corpo do PUT | presente, com `""` | **ausente** |

Com o tipo `sdr_padrao` semeado, a branch mostra `0 de 3 preenchidas` com selo
`Crítico`, contador `3` na navegação, nenhum aviso na Camada 4, e manda
`template_key: "sdr_padrao"` no PUT — ou seja, quem já escolheu tipo continua
exactamente como estava.

---

## Checks de Validação

### Cenário A — As varreduras mecânicas
- [x] `npx tsc --noEmit` limpo nas duas fases — 2026-12-23 (saída 0, sem erros)
- [x] `classes-em-falta.mjs` continua a zero — 2026-12-23
      (`todas as classes o-* usadas existem (82 definidas)`)
- [x] `var(--o-x, fallback)` continua a zero em todo o `src` — 2026-12-23

### Cenário B — Quem já tem tipo escolhido não vê diferença
- [x] `resumo-com-tipo` **IGUAL** nos dois temas — 2026-12-23
- [x] Os 5 alvos que já existiam continuam IGUAL nos dois temas — 2026-12-23
      (12 de 14 fotografias IGUAL; as 2 que mudaram são as do `resumo-sem-tipo`,
      com `0 com estilo diferente, 1 novos, 1 desaparecidos` — o `<span>` do selo
      substituído pelo `<div>` da linha explicativa, que é a troca pretendida)

### Cenário C — A conta sem tipo escolhido
- [x] `resumo-sem-tipo`, nos dois temas: o texto «Escolha o tipo de agente»
      presente e **nenhum `.o-badge-ok`** no card das seções críticas —
      2026-12-23 (`selos: []` nos dois temas; na `main`, `o-badge-ok=Configurado`)
- [x] A navegação lateral não mostra contador na Camada 4 — 2026-12-23
      (`Conhecimento` sem número; com `sdr_padrao` semeado dá `Conhecimento 3`)
- [x] `/ai-profile/conhecimento` com o perfil semeado: o aviso aparece e tem
      ligação à Camada 1 — 2026-12-23 (`href="/ai-profile/identidade"`; na
      `main`, nenhum aviso)

### Cenário D — A gravação (efeito c)
- [x] Guião avulso que intercepta o `PUT /ai-profiles/me`: com
      `template_key: ""` o campo **não** vai no corpo; com `sdr_padrao` vai —
      2026-12-23. A volta é a real: `api.agente.getConfig()` lê o perfil semeado
      e `api.agente.saveConfig()` monta o corpo. Na `main` o mesmo guião mostra
      `template_key: ""` no corpo, que é o que o backend recusa com 400.
      Tem de ser avulso — a API simulada devolve 200 a tudo e nunca reproduz
      o 400 que o backend real dá

---

## Ajustes Possíveis Pós-Implementação

- **Os checks de comportamento ficaram num guião de rascunho, fora do
  repositório.** A fotografia de estilos (`orion-regressao.mjs`) prova o aspecto,
  mas não prova texto, ausência de selo, nem o corpo de um pedido. Esses três
  ficaram num guião à parte, que teve de copiar a API simulada do guião oficial
  para a página sequer desenhar. Torná-los permanentes implica o guião oficial
  exportar a sua API simulada — mudança ao próprio guião, fora do âmbito aprovado
  aqui.
- **O `OnboardingWizard` existe mas não tem rota.** Nenhum caminho leva a
  `/onboarding`, e é por isso que o tipo de agente fica vazio até alguém ir à
  Camada 1 por iniciativa própria. Esta implementação torna esse estado honesto;
  não resolve a ausência de um primeiro passo guiado.
- **A gaveta de edição da Camada 1 não abre por clique programático.** Clicar o
  card por código não abre a gaveta, o que travou a primeira tentativa de provar
  a gravação pela interface. Pode ser só o modo headless, mas vale confirmar que
  um clique real a abre sempre.
