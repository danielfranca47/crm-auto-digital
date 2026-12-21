"""Timeouts e repetição de rede partilhados pelos clientes HTTP do agent-local.

Vive num módulo neutro porque `crm_client.py` importa de `auth.py`
(`refresh_access_token`): pôr estas constantes em qualquer um dos dois criaria um
import circular assim que o outro as usasse.

**Porque é que os timeouts são generosos:** o backend de produção arranca a frio,
e a primeira chamada de uma sessão pode demorar dezenas de segundos. Com reads
curtos o cliente desistia de operações que o servidor tinha concluído, e o ecrã
reportava erro numa operação bem-sucedida.
"""
from __future__ import annotations

import logging
import time
from typing import Callable, TypeVar

import requests

logger = logging.getLogger(__name__)

T = TypeVar("T")

# ── Timeouts (connect, read) ───────────────────────────────────────────────
T_READ = (10, 30)    # GETs de leitura e polling
T_WRITE = (10, 45)   # POST/PATCH/PUT/DELETE de escrita, e autenticação
T_HEAVY = (10, 120)  # upload, LLM e testes de ligação SMTP

#: Esperas entre tentativas, em segundos. O comprimento define quantas
#: repetições há (2 esperas = até 3 tentativas no total).
RETRY_BACKOFF = (1.0, 3.0)

#: Falhas em que vale a pena tentar outra vez: a resposta nunca chegou.
FALHAS_DE_REDE = (requests.exceptions.Timeout, requests.exceptions.ConnectionError)


def repetir_em_falha_de_rede(
    fn: Callable[[], T],
    *,
    descricao: str = "pedido",
    backoff: tuple | None = None,
) -> T:
    """Corre `fn()` e repete-o em falha de rede, com espera crescente.

    **Só para operações idempotentes** — repetir tem de dar o mesmo resultado que
    uma chamada só. Erros HTTP não são repetidos aqui: o servidor respondeu, e
    repetir não muda a resposta.

    `backoff` permite encurtar as esperas nos testes.
    """
    esperas = RETRY_BACKOFF if backoff is None else backoff
    tentativas = len(esperas) + 1
    for i in range(tentativas):
        try:
            return fn()
        except FALHAS_DE_REDE as exc:
            if i == tentativas - 1:
                logger.warning(
                    "%s falhou por rede nas %s tentativas: %s", descricao, tentativas, exc
                )
                raise
            espera = esperas[i]
            logger.info(
                "%s falhou por rede (%s) — a repetir em %.0fs (tentativa %s/%s)",
                descricao, type(exc).__name__, espera, i + 2, tentativas,
            )
            time.sleep(espera)
    raise AssertionError("inalcançável")  # pragma: no cover
