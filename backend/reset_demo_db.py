from pathlib import Path
from core.database import Base, engine

# Import all models before create_all.
import auth.models  # noqa: F401
import tickets.models  # noqa: F401

DB_FILES = [
    Path("support_copilot.db"),
    Path("support.db"),
    Path("../support_copilot.db"),
    Path("../support.db"),
]

MEMORY_FILES = [
    Path("storage/customer_memory.json"),
    Path("customer_memory.json"),
]

if __name__ == "__main__":
    engine.dispose()
    for path in DB_FILES:
        if path.exists():
            path.unlink()
            print(f"Deleted {path}")
    for path in MEMORY_FILES:
        if path.exists():
            path.write_text("{}", encoding="utf-8")
            print(f"Cleared {path}")
    Base.metadata.create_all(bind=engine)
    print("Created fresh database schema.")
    import seed_data
    seed_data.seed()
