"""Generate distinct local credentials once. Existing configuration is never overwritten."""
import os
import secrets
from pathlib import Path

if Path(".env").exists():
    print("Keeping the existing .env file.")
else:
    with os.fdopen(os.open(".env", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as out:
        for name in ("DB_PASSWORD", "READER_KEY", "WRITER_KEY"):
            print(name + "=" + secrets.token_hex(32), file=out)
    print("Local keys created in .env. Keep this file private.")
