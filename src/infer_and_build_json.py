from __future__ import annotations
import os
import json
import time
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool

from spt_loader import (
    PROTECTIVE_BASE_SCALES,
    RISK_BASE_SCALES,
    RISK_LEVEL_LABELS,
    compute_hidden_risk_flags,
    prepare_features,
)
DEFAULT_CACHE_PATH = Path(r"C:\Users\Karina\spt_cache\spt_24sheets_clean.pkl")
CACHE_PATH = Path(os.getenv("SPT_CACHE_PATH", str(DEFAULT_CACHE_PATH)))
OUT_DIR = Path(__file__).resolve().parent.parent / "artifacts"
MODEL_PATH = OUT_DIR / "catboost_spt_v1.cbm"
META_PATH = OUT_DIR / "model_meta.json"
SUMMARY_PATH = OUT_DIR / "cohort_summary.json"
CARDS_PATH = OUT_DIR / "attention_cards.jsonl"


def _to_python_scalar(val: Any) -> Any:
    if pd.isna(val):
        return None
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating,)):
        return round(float(val), 4)
    return val


def build_llm_payloads(
    df: pd.DataFrame,
    model: CatBoostClassifier,
    expected_feature_cols: list[str] | None = None,
    top_k_drivers: int = 4,
    include_shap: bool = True,
    shap_batch_size: int = 5000,
    max_cards: int | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Выполняет инференс CatBoost по таблице анкет СПТ и формирует:
    1) список карточек для LLM (predicted_risk > 0);
    2) сводный JSON по выборке.
    """
    t0 = time.perf_counter()
    work_df = df.reset_index(drop=True)
    X, feature_cols, cat_cols = prepare_features(work_df)

    if expected_feature_cols:
        for col in expected_feature_cols:
            if col not in X.columns:
                X[col] = np.nan
        X = X[expected_feature_cols]
        feature_cols = expected_feature_cols
        cat_cols = [c for c in cat_cols if c in feature_cols]

    pool = Pool(X, cat_features=cat_cols)
    preds = model.predict(pool).reshape(-1).astype(int)
    probs = model.predict_proba(pool)

    hidden_flags, hidden_reasons = compute_hidden_risk_flags(work_df)

    risk_idx = np.flatnonzero(preds > 0)
    if max_cards is not None:
        risk_idx = risk_idx[:max_cards]

    # Считаем SHAP только для анкет из зоны риска и батчами
    shap_by_idx: dict[int, np.ndarray] = {}
    shap_sec = 0.0
    if include_shap and len(risk_idx) > 0:
        t_shap = time.perf_counter()
        for start in range(0, len(risk_idx), shap_batch_size):
            batch_idx = risk_idx[start : start + shap_batch_size]
            batch_pool = Pool(X.iloc[batch_idx], cat_features=cat_cols)
            batch_shap = model.get_feature_importance(batch_pool, type="ShapValues")
            for local_i, orig_idx in enumerate(batch_idx):
                shap_by_idx[int(orig_idx)] = batch_shap[local_i]
        shap_sec = round(time.perf_counter() - t_shap, 2)

    risk_sten_cols = [f"{c}_sten" for c in RISK_BASE_SCALES if f"{c}_sten" in work_df.columns]
    prot_sten_cols = [f"{c}_sten" for c in PROTECTIVE_BASE_SCALES if f"{c}_sten" in work_df.columns]

    student_payloads: list[dict[str, Any]] = []

    for idx in risk_idx:
        idx = int(idx)
        pred_class = int(preds[idx])
        row = work_df.iloc[idx]

        class_probs = {
            f"{c}_{RISK_LEVEL_LABELS[c]}": round(float(probs[idx, c]), 4)
            for c in range(probs.shape[1])
        }

        top_drivers: list[dict[str, Any]] = []
        if idx in shap_by_idx:
            row_shap = shap_by_idx[idx][pred_class, :-1]
            driver_indices = np.argsort(np.abs(row_shap))[::-1][:top_k_drivers]
            for f_idx in driver_indices:
                feat_name = feature_cols[f_idx]
                top_drivers.append({
                    "feature": feat_name,
                    "value": _to_python_scalar(row[feat_name]),
                    "shap_contribution": round(float(row_shap[f_idx]), 4),
                })

        scales_sten = {
            col: _to_python_scalar(row[col])
            for col in (risk_sten_cols + prot_sten_cols)
            if pd.notna(row[col])
        }

        source_form = str(row["source_form"]) if "source_form" in work_df.columns else None
        missing_sten_share = (
            round(float(work_df.loc[idx, risk_sten_cols + prot_sten_cols].isna().mean()), 4)
            if (risk_sten_cols + prot_sten_cols)
            else 0.0
        )

        p_pred = float(probs[idx, pred_class])
        needs_manual_review = bool(
            pred_class == 2
            or p_pred < 0.70
            or (source_form == "А-130" and missing_sten_share > 0.20)
        )

        student_card = {
            "record_index": idx,
            "context": {
                "source_form": source_form,
                "source_ovz": str(row["source_ovz"]) if "source_ovz" in work_df.columns else None,
                "form": _to_python_scalar(row["Форма тестирования"]) if "Форма тестирования" in work_df.columns else None,
                "gender": _to_python_scalar(row["Пол"]) if "Пол" in work_df.columns else None,
                "class_group": _to_python_scalar(row["Класс/Группа"]) if "Класс/Группа" in work_df.columns else None,
                "age": _to_python_scalar(row["Возраст"]) if "Возраст" in work_df.columns else None,
                "missing_sten_share": missing_sten_share,
            },
            "ml_assessment": {
                "predicted_risk": pred_class,
                "risk_label": RISK_LEVEL_LABELS.get(pred_class, "unknown"),
                "probabilities": class_probs,
                "needs_manual_review": needs_manual_review,
                "top_drivers": top_drivers,
            },
            "validity_check": {
                "status": "uncalibrated_debug",
                "hidden_risk_flag": int(hidden_flags[idx]),
                "reasons": hidden_reasons[idx],
            },
            "scales_sten": scales_sten,
        }
        student_payloads.append(student_card)

    total_records = len(work_df)
    attention_count = int((preds > 0).sum())

    risk_distribution = {
        f"{cls}_{label}": int((preds == cls).sum())
        for cls, label in RISK_LEVEL_LABELS.items()
    }

    elevated_risk_scales = []
    for col in risk_sten_cols:
        s = pd.to_numeric(work_df[col], errors="coerce")
        if s.notna().any():
            elevated_risk_scales.append({
                "feature": col,
                "mean": round(float(s.mean()), 2),
                "high_share_ge_8": round(float((s >= 8).mean()), 4),
            })
    elevated_risk_scales.sort(key=lambda x: x["high_share_ge_8"], reverse=True)

    lowest_protective_scales = []
    for col in prot_sten_cols:
        s = pd.to_numeric(work_df[col], errors="coerce")
        if s.notna().any():
            lowest_protective_scales.append({
                "feature": col,
                "mean": round(float(s.mean()), 2),
                "low_share_le_3": round(float((s <= 3).mean()), 4),
            })
    lowest_protective_scales.sort(key=lambda x: x["low_share_le_3"], reverse=True)

    cohort_summary_payload: dict[str, Any] = {
        "scope": {
            "total_records": total_records,
            "attention_count": attention_count,
            "attention_share": round(attention_count / total_records, 4) if total_records else 0.0,
            "extreme_high_risk_count": int((preds == 2).sum()),
            "uncalibrated_hidden_flag_share": round(float(hidden_flags.mean()), 4) if total_records else 0.0,
            "shap_rows_computed": int(len(shap_by_idx)),
            "shap_seconds": shap_sec,
            "total_seconds": round(time.perf_counter() - t0, 2),
        },
        "risk_distribution": risk_distribution,
        "scales_summary": {
            "top_elevated_risk_scales": elevated_risk_scales[:5],
            "lowest_protective_scales": lowest_protective_scales[:5],
        },
    }

    return student_payloads, cohort_summary_payload


def save_outputs(cards: list[dict[str, Any]], summary: dict[str, Any]) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SUMMARY_PATH.write_text(
        json.dumps(summary, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    with CARDS_PATH.open("w", encoding="utf-8") as f:
        for card in cards:
            f.write(json.dumps(card, ensure_ascii=False) + "\n")


def main() -> None:
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Не найдена модель: {MODEL_PATH}")
    if not CACHE_PATH.exists():
        raise FileNotFoundError(f"Не найден кэш: {CACHE_PATH}")

    expected_cols = None
    if META_PATH.exists():
        meta = json.loads(META_PATH.read_text(encoding="utf-8"))
        expected_cols = meta.get("feature_cols")

    model = CatBoostClassifier()
    model.load_model(str(MODEL_PATH))

    df = pd.read_pickle(CACHE_PATH)
    # 1. Для замера времени и проверки формата сначала можно взять срез:
    # target_df = df.sample(5000, random_state=42)
    # 2. Для полной выгрузки подставить весь df:
    target_df = df

    student_payloads, cohort_summary = build_llm_payloads(
        target_df,
        model,
        expected_feature_cols=expected_cols,
        include_shap=True,
        shap_batch_size=5000,
        max_cards=None,
    )

    save_outputs(student_payloads, cohort_summary)

    print(f"Сохранено карточек: {len(student_payloads)} -> {CARDS_PATH}")
    print(f"Сохранена сводка -> {SUMMARY_PATH}")
    print(
        f"Время: total={cohort_summary['scope']['total_seconds']}s, "
        f"shap={cohort_summary['scope']['shap_seconds']}s"
    )


if __name__ == "__main__":
    main()