# Base de conhecimento em camadas e busca semântica · parecer inicial

30/11/2026. Pedido do utilizador como missão da próxima semana. Nenhum código mudou. Não ouvido o consultor.

## O pedido

Os agentes recebem um contexto grande em cada mensagem, gastam muitos tokens e inventam. Ideia: outra base de
dados com busca semântica, ligações por etiquetas (como no Obsidian) e hierarquia: modelo padrão do agente,
que o cliente importa e personaliza. Mantém-se a divisão Mãe e Filhas.

## Medido

**Produção** (só leitura, só contagens): 4 perfis; conhecimento ativo da maior conta 11 082 caracteres em 13
itens (23/09: 2 580); outras duas 2 580 e 2 083. Gatilho combinado para busca vetorial: 40 000
(`docs/discovery/rag-busca-vetorial-conhecimento.md`). Maiores regras gerais: 6 232, depois 1 304 e 436.

**Texto enviado à IA**, montado sem chamar a IA, ramo `feat/opt-out-e-avisos--verdade-1`. A conta de teste 903
tem os mesmos tamanhos de perfil e conhecimento da maior conta de produção. Em caracteres:

| Parte | Conta pequena (902) | Conta grande (903) | Do dono na 903 | 903 sem cópias repetidas |
|---|---|---|---|---|
| Mãe | 12 542 | 25 057 | 56% | 18 825 (-25%) |
| Qualificação | 13 064 | 29 830 | 71% | 23 598 (-21%) |
| Apresentação | 15 194 | 36 706 | 69% | 30 474 (-17%) |
| Pré-agendamento | 9 267 | 35 346 | 84% | 22 882 (-35%) |
| Agendamento | 9 813 | 37 843 | 84% | 25 379 (-33%) |
| Follow-up | 10 605 | 31 526 | 79% | 25 294 (-20%) |

Cada mensagem usa pelo menos a Mãe e uma Filha: na conta grande, cerca de 55 a 63 mil caracteres, perto de 14
a 16 mil tokens (estimativa de 4 caracteres por token). Janela do `gpt-4o-mini`: cerca de 128 mil por chamada.

**Repetição:** as regras gerais do dono aparecem 2 vezes na Mãe e na maioria das Filhas, e 3 no
pré-agendamento e no agendamento: blocos próprios e ainda dentro dos dados em JSON
(`backend-executors/app/services/decision_engine.py`, "INSTRUÇÕES DO NEGÓCIO", "INSTRUÇÕES PERSONALIZADAS DO
OPERADOR", `"custom_instructions": ai_profile.get(...)`). As mesmas linhas existem no código publicado. Há
ainda preços escritos nas regras e na tabela de preços da base.

**Invenções vistas nos testes:** com perfis de pouca informação (12 de 12, decisão 07) e em temas sem
informação (8 de 9, ciclo 23; `gpt-4o` 17 de 18). Com o campo preenchido, o `gpt-4o-mini` contrariou o texto no
caso da trombose (3 de 3). **Não foi medido** se um texto mais curto reduz erros.

## Avaliação

1. A ideia de camadas é boa e resolve um problema de produto: reaproveitar um modelo e personalizar por
   cliente. Vale desenhar.
2. A causa "contexto grande leva a inventar" não está provada. A falta de informação explica as invenções
   medidas.
3. Busca semântica só corta o conhecimento (cerca de 9 mil dos 38 mil no agendamento da conta grande). As regras
   do dono e as instruções fixas continuam a ir. Retirar as cópias repetidas corta mais, com muito menos obra.
4. Risco novo: a busca não encontrar o trecho certo e o agente inventar. Temas de risco (alergia, saúde,
   pagamento, preço) têm de ser buscados por etiqueta, de forma certa, e nunca só por semelhança.
5. Não é preciso outro servidor de base de dados: SQLite com tabelas de fichas, etiquetas e ligações, e
   `sqlite-vec` ou vetores guardados em tabela.

## Esboço a desenhar

- Camadas: plataforma (regras fixas) → modelo do agente 01/02/03 → cliente. O cliente ganha ao modelo; as regras
  de segurança da plataforma ninguém substitui. Hoje o modelo vive no código do ecrã (`AGENT_PRESETS`).
- Ficha: um assunto, texto, etiquetas, ligações, fases, "vai sempre" ou "só quando se pergunta".
- Cada mensagem: núcleo curto sempre + fichas por etiqueta + poucos trechos por semelhança.
- Importar um modelo: ligação com alterações do cliente (melhorias do modelo chegam, com aprovação) ou cópia.
  Por decidir.
- Registar, em cada resposta, que fichas foram enviadas.

## Ordem proposta

1. Retirar as cópias repetidas (mexe nas instruções da IA: precisa do "sim" para juntar).
2. Medir os mesmos casos com texto completo e reduzido, para saber o que o tamanho causa.
3. Desenhar a base em camadas em Plan Mode; atualizar a investigação de setembro.
4. Implementar, começando por um agente.

Antes de F6 (mudar falas antigas para o Fluxo): decidir o desenho, para não migrar duas vezes.

## O que faria mudar

Erros que desaparecem com texto curto (a busca passa à frente); um cliente acima de 40 mil caracteres; várias
contas a partilhar o mesmo modelo.
