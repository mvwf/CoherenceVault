"""Small OpenAlex helpers shared by the intake scripts (suggest.py, intake_prep.py, intake_round.py).

OpenAlex metadata is CC0 and its API is fast and not throttled the way the arXiv search API is, so the intake
scripts ask it first: for the arXiv copy of a published paper, its abstract, and its open-access status.
No contact details are sent with the requests.
"""
from __future__ import annotations

import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

UA = {"User-Agent": "citation-graph-script/1.0"}   # generic client name: no project, repository or contact details
API = "https://api.openalex.org"


def get(url: str, tries: int = 4):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code in (429, 500, 502, 503) and i < tries - 1:
                time.sleep(3 * 2 ** i)
                continue
            raise
        except (urllib.error.URLError, TimeoutError):
            if i < tries - 1:
                time.sleep(3 * 2 ** i)
                continue
            raise


def arxiv_from_locations(work: dict) -> str:
    """The arXiv ID among a work's locations (landing page or PDF), without its version, or ""."""
    for loc in work.get("locations") or []:
        for u in (loc.get("landing_page_url") or "", loc.get("pdf_url") or ""):
            m = re.search(r"arxiv\.org/(?:abs|pdf)/([\w./-]+?)(?:v\d+)?(?:\.pdf)?$", u)
            if m:
                return m.group(1)
    return ""


def abstract(work: dict) -> str:
    """Plain abstract text rebuilt from OpenAlex's inverted index (used only to score relevance, never stored)."""
    inv = work.get("abstract_inverted_index") or {}
    pos = sorted((p, w) for w, ps in inv.items() for p in ps)
    return " ".join(w for _, w in pos)


def work_by_doi(doi: str, select: str = "id,doi,title,locations,abstract_inverted_index,open_access,best_oa_location"):
    return get(f"{API}/works/doi:{urllib.parse.quote(doi, safe='/')}?select={select}")


def works_by_ids(ids: list[str], select: str) -> list[dict]:
    """Works for OpenAlex IDs (W...) or DOIs, 40 per request."""
    out = []
    for i in range(0, len(ids), 40):
        chunk = ids[i:i + 40]
        key = "doi" if "/" in chunk[0] else "openalex"
        filt = "|".join(urllib.parse.quote(x, safe="/") for x in chunk)
        res = get(f"{API}/works?filter={key}:{filt}&select={select}&per-page=50") or {}
        out += res.get("results", [])
        time.sleep(0.5)
    return out
