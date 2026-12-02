import os

# Unit tests do not need a running database. Integration tests override get_db.
os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://aero@127.0.0.1/aero")
os.environ.setdefault("SECRET_KEY", "aero-tests-only-key-never-use-in-production")
