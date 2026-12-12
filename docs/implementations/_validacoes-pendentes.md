# Validações pendentes — trabalho já em `main`

Lista única dos testes com dados reais que ainda faltam em trabalho **já implementado e
já mergeado em `main`**. Substitui as fichas de implementação dessas features, apagadas
em 12/12/2026 na limpeza de `docs/`: o código está em produção e a arquitetura está
descrita em `docs/architecture/`, só estas confirmações no mundo real ficaram em aberto.

**Como usar:** fazer o teste, marcar `[x]` com a data. Quando a última linha de um bloco
ficar marcada, apagar o bloco. Se um teste falhar, abre-se uma ficha nova em
`docs/implementations/` (Plan Mode normal) — esta lista não é sítio para corrigir nada.

Nada aqui bloqueia trabalho novo. Se precisares de ver o diagnóstico ou as fases de uma
destas features, está no histórico do git (`git log --diff-filter=D --name-only` encontra
o ficheiro apagado).

---

## Ecrãs do CRM (lote de Nov–Dez/2026, PRs #148–#161)

### Dashboard — `feat/dashboard-organizado` (PR #154) · `docs/architecture/dashboard.md`
- [ ] Numa conta com leads reais: os números batem com o Kanban e o estado do WhatsApp está correto
- [ ] Marcar um aviso como visto: sai do Dashboard e do cartão no Kanban, e não volta ao recarregar

### Kanban — `feat/kanban-cartoes` (PR #150) e `fix/kanban-largura-ecra` (PR #153) · `docs/architecture/kanban-responsive.md`
- [ ] Quadro de uma conta com leads reais: notificação, compromisso e follow-up do cartão conferem com o lead aberto
- [ ] Mesmo quadro: deslizar, arrastar e pesquisar, no computador e no telemóvel

### Modal do lead — `feat/modal-lead-claro` (PR #160)
- [ ] Abrir alguns leads verdadeiros — um com reunião marcada, um em follow-up e um novo — e confirmar que o essencial se lê de imediato

### Menu lateral — `fix/menu-lateral` (PR #148) e `feat/info-menu-lateral` (PR #149)
- [ ] Abrir o CRM com o backend a correr e iniciar sessão
- [ ] Destaque da página atual, nomes, menu no telemóvel e "Sair" comportam-se como no plano (P1–P4)
- [ ] Os 10 textos de explicação dos ícones de info estão corretos e claros

### Ecrãs de acesso — `feat/ecras-de-acesso` (PR #155)
- [ ] Entrar com a conta de teste e, depois, com uma senha errada
- [ ] O visual agrada nos dois temas (claro e escuro)

### Minha conta — `feat/minha-conta-clara` (PR #161) · `docs/architecture/plans-limits.md`
- [ ] Numa conta verdadeira: nome do plano, data e limites batem com as páginas Assinatura e Uso do Plano

### Pesquisa — `feat/pesquisa-clara` (PR #156)
- [ ] Os envios feitos pelo app aparecem na página, com a hora certa e sem códigos
- [ ] Histórico do app: os mesmos envios, sem registos internos
- [ ] O visual agrada e a página percebe-se sem explicação, no computador e no telemóvel

---

## Follow-up · `docs/architecture/followup.md`

### Página de follow-ups — `feat/followups-simples` (PR #158)
- [ ] Com follow-ups reais: grupos, horas, mensagens e respostas conferem com o WhatsApp
- [ ] A página percebe-se sem explicação, no computador e no telemóvel

### Ações da central — `fix/central-followup-acoes` (PR #157)
- [ ] Retomar o follow-up de um lead de teste que respondeu e esperar o envio
- [ ] Chega uma mensagem nova, coerente com a resposta do lead

### Envios pelo formulário — `fix/envios-follow-up` (PR #159)
- [ ] "Apenas registrar": a página mostra "Só registrado" e nada chega ao WhatsApp
- [ ] Depois de o link de pagamento sair, o carrinho aparece na página e a primeira mensagem chega cerca de 2 h depois

### Destino do envio — `fix/destino-follow-up` (merge `211998a0`)
- [ ] Num WhatsApp real, um follow-up automático chega ao contacto — e não ao número do próprio negócio

---

## Opt-out e avisos ao dono — `feat/opt-out-e-avisos` · `docs/architecture/bot-global-pause.md`
- [ ] "PARAR" de um número de teste: chega a confirmação, o cartão mostra o aviso e não chega mais nada
- [ ] Repetir com telemóveis reais os 3 cenários pulados em 07/12/2026 (não havia telemóveis disponíveis):
  confirmação enviada uma só vez · depois do "PARAR" nem o follow-up pendente chega ·
  "Reativar todos" deixa o contacto desligado e "Reativar bot" no cartão volta a responder

---

## Agenda do agente — baterias do Sensi Vitae · `docs/architecture/agenda.md`
- [ ] `fix/duracao-conhecida-nao-gravada`: repetir a bateria PROD08 com `--prod`, depois do deploy
- [ ] `fix/horario-livre-recusado`: repetir os cenários de horário livre com `--prod`
