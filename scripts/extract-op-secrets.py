"""Writes data/runtime/op-secrets.json on the deploy host from 1Password items.

Run by scripts/deploy.sh in the deploy directory, with the 1Password CLI (op) signed in through
OP_SERVICE_ACCOUNT_TOKEN. Environment variables:
  OP_MF_ITEM_ID  comma-separated item IDs (default: MF_Main)
  OP_VAULT       vault of the items (optional)

The output is {"items": {<item ID>: {"username", "password", "otp_uri"}}}, bind-mounted into the
app container. If any item cannot be read, the script exits with 1 and keeps the existing file.
"""

import json
import os
import subprocess
import sys
import tempfile

SECRETS_DIR = "data/runtime"
SECRETS_PATH = os.path.join(SECRETS_DIR, "op-secrets.json")
DEFAULT_ITEM_ID = "MF_Main"
# uid 1001 in the container must read the bind mount; the 0700 directory keeps other host users out
SECRETS_FILE_MODE = 0o644


def parse_item_ids(raw: str) -> list[str]:
    """Splits the comma-separated OP_MF_ITEM_ID value into item IDs, falling back to the default."""
    item_ids = [part.strip() for part in raw.split(",") if part.strip()]
    return item_ids or [DEFAULT_ITEM_ID]


def fetch_item_fields(item_id: str, vault: str) -> dict[str, str]:
    """Reads one item with op and returns its username, password and otp_uri (empty dict on failure)."""
    command = ["op", "item", "get", item_id]
    if vault:
        command.extend(["--vault", vault])
    command.extend(["--reveal", "--format", "json"])
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        print(f"  Warning: Failed to get item {item_id}: {result.stderr.strip()}", flush=True)
        return {}

    fields = json.loads(result.stdout).get("fields", [])
    values: dict[str, str | None] = {}
    otp_uri = None

    for field in fields:
        label = str(field.get("label", "")).strip().lower()
        field_type = str(field.get("type", "")).strip().upper()
        value = field.get("value")

        if field_type == "PASSWORD" and str(field.get("purpose", "")).lower() != "otp":
            values["password"] = str(value) if value else None
        elif label in ("username", "email", "acct_id"):
            values["username"] = str(value) if value else None

        if field_type == "OTP" and isinstance(value, str):
            otp_uri = value
        elif label in ("otp", "totp") and isinstance(value, str) and value.startswith("otpauth://"):
            otp_uri = value

    # Items without a PASSWORD-type field keep the password in a field labelled "password"
    if "password" not in values:
        for field in fields:
            if str(field.get("label", "")).strip().lower() == "password" and field.get("value") is not None:
                values["password"] = str(field["value"])
                break

    if otp_uri:
        values["otp_uri"] = otp_uri

    return {key: value for key, value in values.items() if value is not None}


def write_secrets_atomically(items: dict[str, dict[str, str]]) -> None:
    """Writes the secrets file through a temporary file and a rename, so a failed write leaves the old file."""
    fd, tmp_path = tempfile.mkstemp(dir=SECRETS_DIR, prefix=".op-secrets.", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as file:
        json.dump({"items": items}, file, ensure_ascii=False)
    os.chmod(tmp_path, SECRETS_FILE_MODE)
    # The running container keeps the old inode; deploy.sh re-creates the app container to mount the new one
    os.replace(tmp_path, SECRETS_PATH)


def main() -> int:
    """Fetches every configured item and writes the secrets file only if all of them were read."""
    vault = os.environ.get("OP_VAULT", "")
    item_ids = parse_item_ids(os.environ.get("OP_MF_ITEM_ID", DEFAULT_ITEM_ID))

    items: dict[str, dict[str, str]] = {}
    failed_item_ids: list[str] = []
    for item_id in item_ids:
        print(f"Fetching item {item_id} from 1Password...", flush=True)
        fields = fetch_item_fields(item_id, vault)
        if fields:
            items[item_id] = fields
            print(f"  Got: {list(fields.keys())}", flush=True)
        else:
            failed_item_ids.append(item_id)
            print(f"  WARNING: MF item {item_id} is empty!", flush=True)

    # Keep the previous file: otherwise the failure would only show at the next scheduled sync
    if failed_item_ids:
        print(f"ERROR: Could not get 1Password items: {failed_item_ids}", flush=True)
        return 1

    os.makedirs(SECRETS_DIR, exist_ok=True)
    os.chmod(SECRETS_DIR, 0o700)
    write_secrets_atomically(items)
    print(f"Saved op-secrets.json with items: {list(items.keys())}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
