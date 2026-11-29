from pathlib import Path
from typing import Any
import json
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool

MODEL_PATH = Path("catboost_spt_priority.cbm")
INPUT_DATA_PATH = Path("spt_synthetic_dataset_10000.csv")

# Те же колонки утечки и целевые метки, которые исключались при обучении
DROP_COLS = {
    "record_id",
    "ИРП",
    "КВЕРИПО",
    "formal_risk_group",
    "hidden_signal_flag",
    "target_priority",
    "target_needs_attention",
}

CAT_COLS = ["org_code", "class_code", "gender"]

# Разделение шкал ЕМ СПТ для аналитики и объяснений
RISK_SCALES = ["ПВГ", "ППЗ", "ПАУ", "ПР", "ПВ", "ПН", "ФР", "ТР", "ИМ", "СЛ", "АГ"]
PROTECTIVE_SCALES = ["ПО", "ПНД", "СП", "СА", "ФУ", "АН", "ДО", "СК"]

PRIORITY_LABELS = {
    0: "routine_low_risk",
    1: "hidden_signal_low_risk",
    2: "high_risk",
    3: "critical_risk",
}


def build_llm_payloads(
    df: pd.DataFrame,
    model: CatBoostClassifier,
    top_k_drivers: int = 4,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Выполняет инференс CatBoost по таблице анкет и возвращает в памяти:
    1) список индивидуальных JSON-словарей для анкет из зоны внимания (predicted_priority > 0);
    2) один сводный JSON-словарь по всей выборке.
    """
    feature_cols = [c for c in df.columns if c not in DROP_COLS]
    X = df[feature_cols].copy()

    present_cat_cols = [c for c in CAT_COLS if c in X.columns]
    for col in present_cat_cols:
        X[col] = X[col].astype(str)

    pool = Pool(X, cat_features=present_cat_cols)

    preds = model.predict(pool).flatten().astype(int)
    probs = model.predict_proba(pool)

    # Локальные SHAP-значения: форма (n_samples, n_classes, n_features + 1)
    shap_values = model.get_feature_importance(pool, type="ShapValues")

    student_payloads: list[dict[str, Any]] = []

    for idx in range(len(df)):
        pred_class = int(preds[idx])
        if pred_class == 0:
            continue  # Анкеты без риска и скрытых сигналов в карточки для LLM не отправляем

        row = df.iloc[idx]
        class_probs = {
            f"class_{c}": round(float(probs[idx, c]), 4)
            for c in range(probs.shape[1])
        }

        # Вклад каждого признака именно в предсказанный класс (без последнего столбца bias)
        row_shap = shap_values[idx, pred_class, :-1]
        driver_indices = np.argsort(np.abs(row_shap))[::-1][:top_k_drivers]

        top_drivers = []
        for f_idx in driver_indices:
            feat_name = feature_cols[f_idx]
            feat_val = row[feat_name]
            if isinstance(feat_val, (np.integer, np.floating)):
                feat_val = feat_val.item()

            top_drivers.append({
                "feature": feat_name,
                "value": feat_val,
                "shap_contribution": round(float(row_shap[f_idx]), 4),
            })

        scale_values = {
            col: int(row[col])
            for col in (RISK_SCALES + PROTECTIVE_SCALES)
            if col in df.columns and pd.notna(row[col])
        }

        student_card = {
            "record_id": str(row["record_id"]) if "record_id" in df.columns else f"row_{idx}",
            "demographics": {
                "year": int(row["year"]) if "year" in df.columns else None,
                "org_code": str(row["org_code"]) if "org_code" in df.columns else None,
                "class_code": str(row["class_code"]) if "class_code" in df.columns else None,
                "gender": str(row["gender"]) if "gender" in df.columns else None,
                "age": int(row["age"]) if "age" in df.columns else None,
            },
            "ml_assessment": {
                "predicted_priority": pred_class,
                "priority_label": PRIORITY_LABELS.get(pred_class, "unknown"),
                "is_hidden_signal_candidate": pred_class == 1,
                "probabilities": class_probs,
                "top_drivers": top_drivers,
            },
            "scales": scale_values,
        }
        student_payloads.append(student_card)

    # Сводный JSON по всей выборке
    total_records = len(df)
    needs_attention_count = int((preds > 0).sum())

    priority_distribution = {
        f"{cls}_{label}": int((preds == cls).sum())
        for cls, label in PRIORITY_LABELS.items()
    }

    elevated_risk_scales = []
    for col in RISK_SCALES:
        if col in df.columns:
            elevated_risk_scales.append({
                "feature": col,
                "mean": round(float(df[col].mean()), 2),
                "high_share_ge_8": round(float((df[col] >= 8).mean()), 4),
            })
    elevated_risk_scales.sort(key=lambda x: x["high_share_ge_8"], reverse=True)

    lowest_protective_scales = []
    for col in PROTECTIVE_SCALES:
        if col in df.columns:
            lowest_protective_scales.append({
                "feature": col,
                "mean": round(float(df[col].mean()), 2),
                "low_share_le_3": round(float((df[col] <= 3).mean()), 4),
            })
    lowest_protective_scales.sort(key=lambda x: x["low_share_le_3"], reverse=True)

    cohort_summary_payload: dict[str, Any] = {
        "scope": {
            "total_records": total_records,
            "needs_attention_count": needs_attention_count,
            "needs_attention_share": round(needs_attention_count / total_records, 4) if total_records else 0.0,
            "hidden_signals_count": int((preds == 1).sum()),
        },
        "priority_distribution": priority_distribution,
        "scales_summary": {
            "top_elevated_risk_scales": elevated_risk_scales[:5],
            "lowest_protective_scales": lowest_protective_scales[:5],
        },
    }

    return student_payloads, cohort_summary_payload


def main() -> None:
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Не найдена модель: {MODEL_PATH.resolve()}")
    if not INPUT_DATA_PATH.exists():
        raise FileNotFoundError(f"Не найден датасет: {INPUT_DATA_PATH.resolve()}")

    model = CatBoostClassifier()
    model.load_model(MODEL_PATH)

    df = pd.read_csv(INPUT_DATA_PATH)
    student_payloads, cohort_summary_payload = build_llm_payloads(df, model)

    print(f"Всего анкет обработано: {len(df)}")
    print(f"Отобрано карточек для LLM (priority > 0): {len(student_payloads)}")

    print("\n=== Пример 1-й индивидуальной JSON-карточки (в памяти) ===")
    if student_payloads:
        print(json.dumps(student_payloads[0], ensure_ascii=False, indent=2))

    print("\n=== Сводный JSON по выборке (в памяти) ===")
    print(json.dumps(cohort_summary_payload, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()