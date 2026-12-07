"""Convertit la table Ciqual (Excel officiel ANSES) en ciqual.json compact pour l'appli.

Usage : python3 tools/build_ciqual.py "Table Ciqual 2025_FR_2025_11_03.xlsx" ciqual.json

Valeurs Ciqual : "-" = non mesuré (null), "traces" = 0, "< x" = x/2 (sous le seuil de mesure).
"""
import json, sys, re, openpyxl

# clé appli -> (début du libellé de colonne Ciqual, colonne de repli éventuelle)
COLS = [
    ("kcal", "Energie, Règlement UE N° 1169 2011 (kcal 100 g)", "Energie, N x facteur Jones, avec fibres (kcal 100 g)"),
    ("prot", "Protéines, N x facteur de Jones (g 100 g)", "Protéines, N x 6.25 (g 100 g)"),
    ("glu", "Glucides (g 100 g)"),
    ("suc", "Sucres (g 100 g)"),
    ("lip", "Lipides (g 100 g)"),
    ("ags", "AG saturés (g 100 g)"),
    ("fib", "Fibres alimentaires (g 100 g)"),
    ("sel", "Sel chlorure de sodium (g 100 g)"),
    ("ca", "Calcium (mg 100 g)"),
    ("fe", "Fer (mg 100 g)"),
    ("mg", "Magnésium (mg 100 g)"),
    ("k", "Potassium (mg 100 g)"),
    ("zn", "Zinc (mg 100 g)"),
    ("vA", "Activité vitaminique A, équivalents rétinol (µg 100 g)"),
    ("vD", "Vitamine D (µg 100 g)"),
    ("vE", "Vitamine E (mg 100 g)", "Alpha-tocophérol (vitamine E) (mg 100 g)"),
    ("vC", "Vitamine C (mg 100 g)"),
    ("b1", "Vitamine B1 ou Thiamine (mg 100 g)"),
    ("b2", "Vitamine B2 ou Riboflavine (mg 100 g)"),
    ("b3", "Vitamine B3 ou PP ou Niacine (mg 100 g)"),
    ("b6", "Vitamine B6 (mg 100 g)"),
    ("b9", "Vitamine B9 ou Folates totaux (µg 100 g)"),
    ("b12", "Vitamine B12 (µg 100 g)"),
]

def norm(s): return re.sub(r"\s+", " ", str(s or "")).strip()

def val(v):
    if v is None: return None
    s = norm(v).replace(",", ".")
    if s in ("", "-"): return None
    if s.lower() == "traces": return 0
    m = re.match(r"^<\s*([\d.]+)$", s)
    if m: return round(float(m.group(1)) / 2, 3)
    try: return float(s)
    except ValueError: return None

def main(src, dst):
    ws = openpyxl.load_workbook(src, read_only=True).worksheets[0]
    rows = ws.iter_rows(values_only=True)
    head = [norm(h) for h in next(rows)]
    idx = {}
    for spec in COLS:
        key, names = spec[0], spec[1:]
        found = [head.index(n) for n in names if n in head]
        if not found: raise SystemExit(f"colonne introuvable : {names[0]}")
        idx[key] = found
    H = {h: i for i, h in enumerate(head)}
    groups, foods = [], []
    for r in rows:
        if not r[H["alim_code"]]: continue
        name = norm(r[H["alim_nom_fr"]])
        if "(aliment moyen)" in name: continue  # moyennes de catégorie, peu utiles pour peser son assiette
        g = norm(r[H["alim_ssgrp_nom_fr"]]) or norm(r[H["alim_grp_nom_fr"]]) or "Autres"
        if g == "-": g = norm(r[H["alim_grp_nom_fr"]]) or "Autres"
        if g not in groups: groups.append(g)
        vals = []
        for spec in COLS:
            v = None
            for i in idx[spec[0]]:
                v = val(r[i])
                if v is not None: break
            vals.append(None if v is None else (int(v) if v == int(v) else round(v, 3)))
        keys = [c[0] for c in COLS]
        if vals[0] is None:  # calories absentes : estimées à partir des macros (4/4/9, fibres 2)
            v = dict(zip(keys, vals))
            if v["prot"] is not None and v["glu"] is not None and v["lip"] is not None:
                vals[0] = round(v["prot"] * 4 + v["glu"] * 4 + v["lip"] * 9 + (v["fib"] or 0) * 2)
        foods.append([int(r[H["alim_code"]]), name, groups.index(g), vals])
    out = {
        "source": "Anses. 2025. Table de composition nutritionnelle des aliments Ciqual. https://ciqual.anses.fr/",
        "version": "Ciqual 2025 (03/11/2025)",
        "keys": [c[0] for c in COLS],
        "groups": groups,
        "foods": foods,
    }
    with open(dst, "w", encoding="utf-8") as f: json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(len(foods), "aliments,", len(groups), "groupes")

if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
