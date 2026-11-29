from pathlib import Path
import pandas as pd
from sklearn.metrics import (
    classification_report,
    confusion_matrix,
    f1_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from catboost import CatBoostClassifier, Pool

DATA_PATH = Path("spt_synthetic_dataset_10000.csv")
MODEL_PATH = Path("catboost_spt_priority.cbm")
TARGET_COL = "target_priority"
RANDOM_SEED = 42

# Убираем ID, производные индексы/флаги и целевые колонки, чтобы не было утечки данных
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


def main() -> None:
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Не найден файл датасета: {DATA_PATH.resolve()}")

    df = pd.read_csv(DATA_PATH)

    feature_cols = [c for c in df.columns if c not in DROP_COLS]
    X = df[feature_cols].copy()

    # CatBoost ожидает категориальные признаки в виде строк или целых чисел
    present_cat_cols = [c for c in CAT_COLS if c in X.columns]
    for col in present_cat_cols:
        X[col] = X[col].astype(str)

    y = df[TARGET_COL].astype(int)

    # 1. Разбиение: 70% train, 15% val, 15% test
    X_train, X_temp, y_train, y_temp = train_test_split(
        X, y, test_size=0.30, random_state=RANDOM_SEED, stratify=y
    )
    X_val, X_test, y_val, y_test = train_test_split(
        X_temp, y_temp, test_size=0.50, random_state=RANDOM_SEED, stratify=y_temp
    )

    train_pool = Pool(X_train, y_train, cat_features=present_cat_cols)
    val_pool = Pool(X_val, y_val, cat_features=present_cat_cols)
    test_pool = Pool(X_test, y_test, cat_features=present_cat_cols)

    # 2. Инициализация и обучение модели
    model = CatBoostClassifier(
        iterations=1000,
        learning_rate=0.05,
        depth=6,
        loss_function="MultiClass",
        eval_metric="MultiClass",
        auto_class_weights="Balanced",
        random_seed=RANDOM_SEED,
        verbose=200,
    )

    model.fit(
        train_pool,
        eval_set=val_pool,
        early_stopping_rounds=60,
        use_best_model=True,
    )

    # 3. Оценка на отложенной тестовой выборке
    preds = model.predict(test_pool).flatten().astype(int)
    probs = model.predict_proba(test_pool)

    print("\n=== Метрики на TEST ===")
    print("Macro F1:", round(f1_score(y_test, preds, average="macro"), 4))
    print("Weighted F1:", round(f1_score(y_test, preds, average="weighted"), 4))
    print(
        "OVR ROC-AUC (macro):",
        round(roc_auc_score(y_test, probs, multi_class="ovr", average="macro"), 4),
    )

    print("\n=== Матрица ошибок (строки — факт, столбцы — прогноз) ===")
    print(confusion_matrix(y_test, preds))

    print("\n=== Отчёт по классам ===")
    print(classification_report(y_test, preds, digits=4))

    # 4. Важность признаков
    fi = pd.DataFrame({
        "feature": feature_cols,
        "importance": model.get_feature_importance(test_pool),
    }).sort_values("importance", ascending=False)

    print("=== Топ-12 важных признаков ===")
    print(fi.head(12).to_string(index=False))

    # 5. Сохранение обученной модели
    model.save_model(MODEL_PATH)
    print(f"\nМодель сохранена: {MODEL_PATH.resolve()}")


if __name__ == "__main__":
    main()