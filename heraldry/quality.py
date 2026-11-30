"""Quarantine reference artwork with an explicitly different object, colorway or disputed type."""
import re

def review_reason(record):
    title=record["name"].casefold()
    if record.get("categoryConflict"):return "conflicting Commons DUI/SSI categories"
    labels=set()
    for kind,pattern in {"DUI":r"\bdui\b|distinctive unit insignia", "SSI":r"\bssi\b|shoulder sleeve insignia", "RDI":r"\brdi\b|regimental distinctive insignia"}.items():
        if re.search(pattern,title):labels.add(kind)
    if labels and labels!={record["kind"]}:
        return "title and source disagree on heraldic type"
    if re.search(r"coat[s]?[ -]*of[ -]*arms|\bcoa\b|\b(?:flags?|guidons?|banners?|seal|plaques?|armbands?|medals?|maps?|letters?|cover page|poster|book cover|tab|beret flash|csib|logo)\b|combat service identification badge",title):
        return "different depicted object"
    if re.search(r"official military photo|\bportrait\b|inspection of troops|\bdvids\b|\b(?:patch|div|insignia) types\b|\bcollection of\b",title):
        return "photo, comparison or multi-design composition"
    if re.search(r"\b(?:subdued|ocp|ucp|acu|multicam|scorpion|desert patch|desert subdued)\b|multi[ -]cam|ocppatch|\(desert\)|\bdesert$|foliage green|olive and black",title):
        return "alternate colorway"
    if re.search(r"\b(?:obsolete|rescinded|old version|unauthorized|unofficial|fantasy|proposed)\b",title):
        return "explicitly obsolete or unapproved"
    return None

