"""Build a server-only ICAO/IATA to IANA index from a pinned airportsdata release."""
import csv
import hashlib
import io
import json
import re
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

VERSION = "20261229"
SHA256 = "356f3ec6b3d089047501cef5ff902181a3e33dca7cee02e610da9d9df9dfbb34"
OUTPUT = Path(__file__).resolve().parents[2] / "data/aviation"


def build():
    with urllib.request.urlopen(f"https://pypi.org/pypi/airportsdata/{VERSION}/json", timeout=30) as response:
        url = next(item["url"] for item in json.load(response)["urls"] if item["digests"]["sha256"] == SHA256)
    with urllib.request.urlopen(url, timeout=60) as response:
        package = response.read()
    if hashlib.sha256(package).hexdigest() != SHA256:
        raise ValueError("Unexpected airportsdata archive")

    zones = defaultdict(set)
    with zipfile.ZipFile(io.BytesIO(package)) as archive:
        license_text = archive.read(f"airportsdata-{VERSION}.dist-info/licenses/LICENSE")
        with archive.open("airportsdata/airports.csv") as source:
            for row in csv.DictReader(io.TextIOWrapper(source, encoding="utf-8")):
                for code in (row["icao"], row["iata"]):
                    # Skip synthetic identifiers and the ICAO placeholder.
                    if re.fullmatch("[A-Z]{3,4}", code) and code != "ZZZZ" and row["tz"]:
                        zones[code].add(row["tz"])

    # Group by zone to avoid repeating long IANA names. Skip ambiguous codes.
    codes = defaultdict(list)
    for code, matches in sorted(zones.items()):
        if len(matches) == 1:
            codes[next(iter(matches))].append(code)
    index = {zone: " ".join(group) for zone, group in codes.items()}
    OUTPUT.mkdir(parents=True, exist_ok=True)
    (OUTPUT / "airportsdata-LICENSE.txt").write_bytes(license_text)
    (OUTPUT / "airport-zones.json").write_text(json.dumps(index, sort_keys=True, indent=2) + "\n")
    print(f"{sum(map(len, codes.values()))} codes in {len(index)} zones")


if __name__ == "__main__":
    build()
