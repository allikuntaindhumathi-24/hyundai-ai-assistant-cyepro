"""CLI script to load shared read-only central Hyundai PDF brochures during setup/deployment.

Usage:
    python -m app.cli.load_central_brochures --file path/to/creta.pdf --model Creta
"""

import argparse
from pathlib import Path
import sys

from app.core.config import get_settings
from app.db.session import SessionLocal
from app.services.central_loader import load_central_brochure_file


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Load a shared read-only central Hyundai PDF brochure into storage."
    )
    parser.add_argument("--file", required=True, help="Path to the local PDF file")
    parser.add_argument("--model", required=True, help="Hyundai vehicle model name")
    parser.add_argument(
        "--replace",
        action="store_true",
        help="Replace existing central brochure with matching filename and model",
    )
    args = parser.parse_args(argv)

    settings = get_settings()
    db = SessionLocal()
    try:
        doc = load_central_brochure_file(
            pdf_path=Path(args.file),
            vehicle_model=args.model,
            db=db,
            settings=settings,
            replace_existing=args.replace,
        )
        print(
            f"Central brochure '{doc.original_filename}' ({doc.vehicle_model}): "
            f"status={doc.status.value}, pages={doc.page_count}"
        )
        return 0 if doc.status.value == "Completed" else 1
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
