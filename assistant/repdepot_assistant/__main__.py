"""``python -m repdepot_assistant`` (or the ``repdepot-assistant`` script)."""

from __future__ import annotations

import logging

import uvicorn

from .app import create_app
from .config import get_settings


def main() -> None:
    settings = get_settings()
    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    uvicorn.run(
        create_app(settings),
        host=settings.host,
        port=settings.port,
        log_level=settings.log_level,
        ws_ping_interval=25,  # protocol-level heartbeat too, so proxies keep the socket open
        ws_ping_timeout=20,
        ws_max_size=256 * 1024,  # audio arrives in small frames; a huge frame is abuse
        proxy_headers=True,
        forwarded_allow_ips="127.0.0.1",
    )


if __name__ == "__main__":
    main()
