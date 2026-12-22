from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    f1_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split

from spt_loader import RISK_LEVEL_LABELS, map_risk_level, prepare_features

CACHE_PATH = Path(r"C:\Users\Karina\spt_cache\spt_24sheets_clean.pkl")
OUT_DIR = Path(__file__).resolve().parent.parent / "artifacts"
RANDOM_SEED = 42


def print_slice_metrics(df_slice: pd.DataFrame, title: str) -> None:
    print(f"\n=== Метрики по срезу: {title} ===")
    for key, grp in df_slice.groupby("group", dropna=False):
        y_true = grp["y_true"].to_numpy()
        y_pred = grp["y_pred"].to_numpy()
        unique_classes = np.unique(y_true)
        avg_mode = "macro" if len(unique_classes) > 1 else "weighted"
        score = f1_score(y_true, y_pred, average=avg_mode, zero_division=0)
        classes_str = ",".join(str(int(c)) for c in unique_classes)
        print(
            f"{key}: n={len(grp)} | classes=[{classes_str}] | "
            f"{avg_mode}_f1={score:.4f}"
        )


def main() -> None:
    if not CACHE_PATH.exists():
        raise FileNotFoundError(
            f"Не найден кэш датасета: {CACHE_PATH}\n"
            "Сначала собери его из исходного Excel через load_spt_dataset() и to_pickle()."
        )

    OUT_DIR.mkdir(parents=True, exist_ok=True)

    df = pd.read_pickle(CACHE_PATH).reset_index(drop=True)
    if "Группа риска" not in df.columns:
        raise KeyError("В кэше отсутствует колонка 'Группа риска'.")

    y = map_risk_level(df["Группа риска"]).astype(int)
    X, feature_cols, cat_cols = prepare_features(df)

    # Диагностика точных дублей по признакам (для контроля возможных утечек)
    dup_count = int(X.duplicated().sum())
    print(f"Строк в кэше: {len(df)} | Признаков в X: {len(feature_cols)} | Дублей по X: {dup_count}")
    print("Распределение классов (0/1/2):", y.value_counts().sort_index().to_dict())

    indices = np.arange(len(df))

    # 1. Сплит 70% train / 15% val / 15% test
    idx_train, idx_temp, y_train, y_temp = train_test_split(
        indices,
        y,
        test_size=0.30,
        random_state=RANDOM_SEED,
        stratify=y,
    )
    idx_val, idx_test, y_val, y_test = train_test_split(
        idx_temp,
        y_temp,
        test_size=0.50,
        random_state=RANDOM_SEED,
        stratify=y_temp,
    )

    X_train, X_val, X_test = X.iloc[idx_train], X.iloc[idx_val], X.iloc[idx_test]

    train_pool = Pool(X_train, y_train, cat_features=cat_cols)
    val_pool = Pool(X_val, y_val, cat_features=cat_cols)
    test_pool = Pool(X_test, y_test, cat_features=cat_cols)

    # 2. Обучение CatBoostClassifier
    model = CatBoostClassifier(
        iterations=1500,
        learning_rate=0.06,
        depth=6,
        loss_function="MultiClass",
        eval_metric="MultiClass",
        auto_class_weights="Balanced",
        random_seed=RANDOM_SEED,
        verbose=250,
    )

    model.fit(
        train_pool,
        eval_set=val_pool,
        early_stopping_rounds=100,
        use_best_model=True,
    )

    # 3. Оценка на отложенном test
    test_pred = model.predict(test_pool).reshape(-1).astype(int)
    test_proba = model.predict_proba(test_pool)

    macro_f1 = float(f1_score(y_test, test_pred, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_test, test_pred, average="weighted", zero_division=0))
    roc_auc_ovr = float(
        roc_auc_score(y_test, test_proba, multi_class="ovr", average="macro")
    )

    print("\n=== Метрики на TEST ===")
    print(f"Macro F1:        {macro_f1:.4f}")
    print(f"Weighted F1:     {weighted_f1:.4f}")
    print(f"OVR ROC-AUC:     {roc_auc_ovr:.4f}")

    print("\n=== Матрица ошибок (строки — факт, столбцы — прогноз) ===")
    print(confusion_matrix(y_test, test_pred, labels=[0, 1, 2]))

    print("\n=== Отчёт по классам ===")
    target_names = [f"{k}:{RISK_LEVEL_LABELS[k]}" for k in (0, 1, 2)]
    print(
        classification_report(
            y_test,
            test_pred,
            labels=[0, 1, 2],
            target_names=target_names,
            digits=4,
            zero_division=0,
        )
    )

    # 4. Метрики по срезам
    meta_test = pd.DataFrame({
        "y_true": y_test.to_numpy(),
        "y_pred": test_pred,
    })
    if "source_form" in df.columns:
        meta_test["group"] = df.iloc[idx_test]["source_form"].to_numpy()
        print_slice_metrics(meta_test, "source_form")

    if "source_ovz" in df.columns:
        meta_test["group"] = df.iloc[idx_test]["source_ovz"].to_numpy()
        print_slice_metrics(meta_test, "source_ovz")

    # 5. Важность признаков
    fi = pd.DataFrame({
        "feature": feature_cols,
        "importance": model.get_feature_importance(test_pool),
    }).sort_values("importance", ascending=False)

    print("\n=== Топ-15 важных признаков ===")
    print(fi.head(15).to_string(index=False))

    # 6. Сохранение артефактов
    model_path = OUT_DIR / "catboost_spt_v1.cbm"
    model.save_model(str(model_path))
    np.save(OUT_DIR / "test_proba.npy", test_proba)
    fi.to_csv(OUT_DIR / "feature_importance.csv", index=False)

    meta_out = {
        "cache_path": str(CACHE_PATH),
        "best_iteration": int(model.get_best_iteration()),
        "risk_labels": RISK_LEVEL_LABELS,
        "feature_cols": feature_cols,
        "cat_cols": cat_cols,
        "split_sizes": {
            "train": int(len(idx_train)),
            "val": int(len(idx_val)),
            "test": int(len(idx_test)),
        },
        "test_metrics": {
            "macro_f1": macro_f1,
            "weighted_f1": weighted_f1,
            "roc_auc_ovr_macro": roc_auc_ovr,
        },
    }
    with open(OUT_DIR / "model_meta.json", "w", encoding="utf-8") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=2)

    print(f"\nАртефакты сохранены в: {OUT_DIR}")


if __name__ == "__main__":
    main()