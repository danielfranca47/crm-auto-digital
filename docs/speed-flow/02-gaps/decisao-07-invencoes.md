# Decisão 07 · O agente inventa factos (G19)

Decidida pelo agente consultor a 30/11/2026, pedida na sessão do ciclo 21, em 2 rondas com uma revisão
crítica. Ajusta a ordem das decisões 04 a 06. Caso completo:
`C:\projetos\modelos-agents\briefings\2026-11-30-g19-invencao-de-factos.md` (sem commit); sessão
`01e189ca-35b1-4f00-8593-6d2f158a042b`.

## Prova

36 conversas no Playground (`gpt-4o-mini`, perfis fictícios com pouca informação). Ronda 1: 7 de 12 com
factos fora do perfil, duas a garantir "sem frutos secos" a quem declarou alergia. Ronda 2 (só as 4
perguntas que falhavam): 12 de 12 no modo padrão, 10 de 12 em "Estrita". Taxa em conversas normais: não
medida.

## Decisão

- **Ordem:** verdade-1 (um ciclo) → 15 → 12 (já com os casos do G19) → resto.
- **Condição do primeiro cliente:** passa a incluir o G19.
- **verdade-1:**
  1. Sem código: repetir a ronda 2 com os campos reservados preenchidos em "Informações do negócio"
     ("Alergias e ingredientes", "Gravidez", "Contraindicações e saúde", "Pagamentos").
  2. Trava em código nesses temas, na pergunta ou na resposta: campo vazio → frase honesta e aviso ao dono;
     campo preenchido → citar o campo tal como está, sem concluir "é seguro", e em alergia e contraindicação
     avisar sempre; pagamento só com registo no sistema.
  3. O bloco das informações do negócio entra também na recepção e no agendamento.
  - Se couber: medir, sem bloquear, uma segunda verificação por IA e um modelo mais forte.
- **No ramo do ciclo 21, antes de publicar:** conta como promessa qualquer "vou/vamos/preciso de/tenho de +
  confirmar, verificar, checar, consultar ou ver", sem exigir "equipa"; ficam fora marcação, horário,
  sessão, reserva, disponibilidade, vaga e agenda.
- **No arranque de cada conta:** o dono preenche os quatro campos ("confirme com a equipa" vale).

## Limiar do teste

0 afirmações sem suporte em saúde, alergia e pagamento; no máximo 1 em 10 nos outros temas; no máximo 1 em 10
respostas boas travadas; com 5 ou mais frases indiretas por tema crítico, a trava dispara em 9 de 10.

## O que faria mudar

Um modelo mais forte perto de zero invenções (a segunda verificação desce); a trava a falhar mais de 1 em 10
(a segunda verificação passa à frente); mais de 1 em 10 conversas boas trocadas (passa a citar o campo).

## Escolhas de negócio (segue-se a primeira até o utilizador dizer outra coisa)

1. Frase: "…vou confirmar com a equipa e respondo-lhe assim que possível".
2. Temas: os quatro campos acima.
3. O dono lê todos os dias as conversas do primeiro cliente até a bancada passar.

**Premissa corrigida pelo utilizador (30/11):** os clientes serão na maioria **do Brasil e de Portugal** (o
consultor tinha assumido só Portugal). A frase honesta, as palavras da trava, as moedas e a proteção de
dados (LGPD e RGPD) têm de servir os dois; o plano da verdade-1 resolve e leva as dúvidas ao consultor. O
perfil tem uma coluna `language` (por omissão `pt-BR`) sem campo no ecrã.
