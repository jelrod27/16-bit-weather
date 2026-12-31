"""Build the server-only aviation index from one FAA 28-day NASR CSV release."""
import csv
import gzip
import io
import json
import sys
import urllib.request
import zipfile
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path


def build(archive, cycle):
    def rows(table):
        with archive.open(table + ".csv") as source:
            for row in csv.DictReader(io.TextIOWrapper(source, encoding="latin-1")):
                if row["EFF_DATE"].replace("/", "-") != str(cycle):
                    raise ValueError(f"Wrong cycle in {table}")
                yield row

    def position(row):
        lat = round(float(row["LAT_DECIMAL"]), 5)
        lon = round(float(row["LONG_DECIMAL"]), 5)
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ValueError("Invalid NASR coordinates")
        return lat, lon

    points = defaultdict(set)
    for row in rows("FIX_BASE"):
        points[row["FIX_ID"]].add(position(row))
    for row in rows("NAV_BASE"):
        if row["NAV_TYPE"] not in ("VOT", "FAN MARKER") and row["NAV_STATUS"] != "SHUTDOWN":
            points[row["NAV_ID"]].add(position(row))
    # Do not choose an arbitrary location for ambiguous identifiers.
    fixes = {code: next(iter(locations)) for code, locations in points.items() if len(locations) == 1}
    airports = {}
    for row in rows("APT_BASE"):
        if row["ICAO_ID"] and row["ARPT_STATUS"] == "O":
            airports[row["ICAO_ID"]] = [*position(row), row["ARPT_ID"], row["ARPT_NAME"], row["CITY"]]
    airways = defaultdict(list)
    for row in rows("AWY_BASE"):
        airways[row["AWY_ID"]].append(row["AIRWAY_STRING"].split())
    if len(fixes) < 60000 or len(airports) < 2000 or len(airways) < 1000:
        raise ValueError("Incomplete NASR archive")
    return dict(cycle=str(cycle), fixes=fixes, airports=airports, airways=airways)


if __name__ == "__main__":
    anchor = date(2026, 12, 24)
    today = datetime.now(timezone.utc).date()
    cycle = date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else (
        anchor + timedelta(days=28 * ((today - anchor).days // 28)))
    url = f"https://nfdc.faa.gov/webContent/28DaySub/extra/{cycle:%d_%b_%Y}_CSV.zip"
    if len(sys.argv) > 2:
        source = Path(sys.argv[2])
    else:
        with urllib.request.urlopen(url, timeout=90) as response:
            source = io.BytesIO(response.read())
    with zipfile.ZipFile(source) as archive:
        data = build(archive, cycle)
    output = Path(__file__).resolve().parents[2] / "data/aviation/nasr.json.gz"
    output.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, separators=(",", ":"), sort_keys=True).encode()
    output.write_bytes(gzip.compress(payload, compresslevel=9, mtime=0))
    print(url)
    print(f"{len(data['fixes'])} fixes and navaids, {len(data['airports'])} airports, {len(data['airways'])} airways")
