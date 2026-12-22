"""Batch inference. Preserve the positional feature order used in spt_loader.py."""
import json, sys
from pathlib import Path
from catboost import CatBoostClassifier

root = Path(__file__).resolve().parents[1]
model = CatBoostClassifier()
model.load_model(str(root / 'artifacts/catboost_spt_v1.cbm'))
meta = json.loads((root / 'artifacts/model_meta.json').read_text('utf8'))
if model.feature_names_ != meta['feature_cols']:
    raise ValueError('Несовместимые признаки модели')
rows = json.load(sys.stdin)
def features(row):
    x = row['profile']
    if len(x) != 38:
        raise ValueError('Нужны 38 признаков')
    return [str(v) if i in (0,2,3,4) else float(v) if v is not None else float('nan') for i,v in enumerate(x)]
pred = model.predict([features(r) for r in rows], thread_count=3)
json.dump([int(v) for v in pred.reshape(-1)], sys.stdout)
