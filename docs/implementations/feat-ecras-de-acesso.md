# Ecrãs de acesso alinhados ao CRM

**Branch:** `feat/ecras-de-acesso`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Login, registo, recuperação e redefinição de senha pareciam outro produto: fundo claro e azul-céu fixos, sem tokens de tema nem componentes shadcn/ui. O desejado é que pertençam visualmente ao CRM, nos dois temas.

---

## Problemas Identificados (estado anterior)

1. **Visual fora do sistema:** `Login.tsx`, `Register.tsx`, `ForgotPassword.tsx` e `ResetPassword.tsx` repetiam as mesmas classes `slate-*`/`sky-*`.
2. **Acessibilidade:** etiquetas sem ligação aos campos; erro sem `role="alert"`; sem mostrar/ocultar senha.
3. **Aviso fora do sítio:** "Conta criada" aparecia entre o email e a senha.
4. **Marca e idioma:** `index.html` usava "CRM HOT" e `lang="en"`.

---

## Abordagem

Rota de layout com uma cena ilustrativa (conversa de WhatsApp → cartão do Kanban) à esquerda e o formulário à direita; abaixo de `lg` fica só o formulário. Só tokens e componentes existentes. A lógica de autenticação não muda.

Descartado: painel com slogan e números (serviria a qualquer SaaS); alterar `--primary` no tema claro (afetaria todo o CRM), por isso o botão destes ecrãs usa texto escuro sobre o azul.

---

## Plano de Implementação

### Fase 1 — Redesenho dos 4 ecrãs

**Objetivo:** um layout partilhado, acessível e nos dois temas.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/auth/AuthLayout.tsx` | Rota de layout dos ecrãs de acesso |
| `frontend-crm/src/components/auth/ConversationToLead.tsx` | Cena ilustrativa; etapas vêm de `SALES_FLOW_PHASES_BY_AGENT_MODE.agenda` |
| `frontend-crm/src/components/auth/AuthForm.tsx` | Título, campo, botão, aviso e link partilhados |
| `frontend-crm/src/pages/{Login,Register,ForgotPassword,ResetPassword}.tsx` | Só a apresentação e os textos |
| `frontend-crm/src/App.tsx` | 4 rotas dentro de `AuthLayout` |
| `frontend-crm/index.html` | Marca "AutoDigital" e `lang="pt"` |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `ca81c7d8` | Layout partilhado e redesenho dos 4 ecrãs de acesso |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** os ecrãs de acesso eram brancos e azul-céu, diferentes do CRM.
**Agora:** usam o visual do CRM, seguem o tema escolhido, mostram um exemplo do produto, avisam melhor dos erros e deixam ver a senha escrita.
**Para validar:** Cenários P1 a P4 (já testados com API simulada) e C1.

---

## Checks de Validação

### Cenário P1 — Aspeto
- [x] 4 ecrãs (e link inválido), em 1366×768 nos dois temas, 768×1024 escuro e 360×740 nos dois temas: sem scroll horizontal e com etiquetas ligadas
- **Validado em:** 01/12/2026 — Chrome automatizado sobre o build; capturas vistas: login escuro, registo claro, login telemóvel, erro de login

### Cenário P2 — Login (API simulada)
- [x] Credenciais recusadas: erro anunciado, que desaparece ao escrever; mostrar senha funciona
- [x] Credenciais aceites: entra em `/`
- **Validado em:** 01/12/2026 — Chrome automatizado

### Cenário P3 — Registo, recuperação e redefinição (API simulada)
- [x] Senhas diferentes são recusadas; registo volta ao login com aviso
- [x] Recuperação mostra "Verifique o seu email"; redefinição volta ao login com aviso
- **Validado em:** 01/12/2026 — Chrome automatizado

### Cenário P4 — Menos animação
- [x] Com "reduzir movimento" ativo, o cartão não anima
- **Validado em:** 01/12/2026 — Chrome automatizado

### Cenário C1 — Com o backend-core real
- [ ] Entrar com a conta de teste e com uma senha errada
- [ ] Confirmar que o visual agrada, nos dois temas

---

## Ajustes Possíveis Pós-Implementação

- `index.html` ainda tem `twitter:site` "@crm_hot" e imagens de partilha da Lovable; falta saber o perfil e a imagem corretos.
- O contraste branco sobre `--primary` no tema claro (cerca de 3,7:1) continua nos botões do resto do CRM.
