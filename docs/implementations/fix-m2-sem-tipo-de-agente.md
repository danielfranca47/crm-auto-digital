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
| 1 | `(a registar)` | — |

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
| 1 | `(a registar)` | — |

---

## Checks de Validação

### Cenário A — As varreduras mecânicas
- [ ] `npx tsc --noEmit` limpo nas duas fases
- [ ] `classes-em-falta.mjs` continua a zero
- [ ] `var(--o-x, fallback)` continua a zero em todo o `src`

### Cenário B — Quem já tem tipo escolhido não vê diferença
- [ ] `resumo-com-tipo` **IGUAL** nos dois temas
- [ ] Os 5 alvos que já existiam continuam IGUAL nos dois temas

### Cenário C — A conta sem tipo escolhido
- [ ] `resumo-sem-tipo`, nos dois temas: o texto «Escolha o tipo de agente»
      presente e **nenhum `.o-badge-ok`** no card das seções críticas
- [ ] A navegação lateral não mostra contador na Camada 4
- [ ] `/ai-profile/conhecimento` com o perfil semeado: o aviso aparece e tem
      ligação à Camada 1

### Cenário D — A gravação (efeito c)
- [ ] Guião avulso que intercepta o `PUT /ai-profiles/me`: com
      `template_key: ""` o campo **não** vai no corpo; com `sdr_padrao` vai.
      Tem de ser avulso — a API simulada devolve 200 a tudo e nunca reproduz
      o 400 que o backend real dá

---

## Ajustes Possíveis Pós-Implementação

_(a preencher no fecho da última fase)_
