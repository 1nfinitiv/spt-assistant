from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import train_test_split

DATA_PATH = Path("spt_synthetic_dataset_10000.csv")
MODEL_PATH = Path("catboost_spt_priority.cbm")
TARGET_COL = "target_priority"
RANDOM_SEED = 42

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
    df = pd.read_csv(DATA_PATH)
    feature_cols = [c for c in df.columns if c not in DROP_COLS]
    X = df[feature_cols].copy()

    present_cat_cols = [c for c in CAT_COLS if c in X.columns]
    for col in present_cat_cols:
        X[col] = X[col].astype(str)

    y = df[TARGET_COL].astype(int)

    # То же самое разбиение, что и при обучении, чтобы взять тот же test
    _, X_temp, _, y_temp = train_test_split(
        X, y, test_size=0.30, random_state=RANDOM_SEED, stratify=y
    )
    _, X_test, _, y_test = train_test_split(
        X_temp, y_temp, test_size=0.50, random_state=RANDOM_SEED, stratify=y_temp
    )

    model = CatBoostClassifier()
    model.load_model(MODEL_PATH)

    test_pool = Pool(X_test, y_test, cat_features=present_cat_cols)
    preds = model.predict(test_pool).flatten().astype(int)

    # 1. Матрица ошибок
    cm = confusion_matrix(y_test, preds, labels=[0, 1, 2, 3])
    fig, ax = plt.subplots(figsize=(6, 5))
    im = ax.imshow(cm, cmap="Blues")
    ax.set_xticks([0, 1, 2, 3])
    ax.set_yticks([0, 1, 2, 3])
    ax.set_xticklabels(["Класс 0", "Класс 1", "Класс 2", "Класс 3"])
    ax.set_yticklabels(["Класс 0", "Класс 1", "Класс 2", "Класс 3"])
    ax.set_xlabel("Предсказанный класс")
    ax.set_ylabel("Фактический класс")
    ax.set_title("Матрица ошибок на тестовой выборке")

    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            ax.text(j, i, str(cm[i, j]), ha="center", va="center", color="black")

    fig.colorbar(im, ax=ax)
    fig.tight_layout()
    fig.savefig("confusion_matrix.png", dpi=150)
    plt.close(fig)

    # 2. Precision, Recall, F1 по классам
    prec, rec, f1, _ = precision_recall_fscore_support(
        y_test, preds, labels=[0, 1, 2, 3], zero_division=0
    )
    x_idx = np.arange(4)
    width = 0.25

    fig, ax = plt.subplots(figsize=(7, 4.5))
    ax.bar(x_idx - width, prec, width, label="Precision")
    ax.bar(x_idx, rec, width, label="Recall")
    ax.bar(x_idx + width, f1, width, label="F1-score")
    ax.set_xticks(x_idx)
    ax.set_xticklabels(["Класс 0", "Класс 1", "Класс 2", "Класс 3"])
    ax.set_ylim(0, 1.1)
    ax.set_ylabel("Значение метрики")
    ax.set_title("Метрики качества по классам приоритета")
    ax.legend()
    ax.grid(axis="y", linestyle="--", alpha=0.4)
    fig.tight_layout()
    fig.savefig("metrics_by_class.png", dpi=150)
    plt.close(fig)

    # 3. Топ-12 важных признаков
    fi = (
        pd.DataFrame({
            "feature": feature_cols,
            "importance": model.get_feature_importance(test_pool),
        })
        .sort_values("importance", ascending=True)
        .tail(12)
    )

    fig, ax = plt.subplots(figsize=(7, 5))
    ax.barh(fi["feature"], fi["importance"])
    ax.set_xlabel("Важность признака")
    ax.set_title("Топ-12 признаков по влиянию на модель")
    ax.grid(axis="x", linestyle="--", alpha=0.4)
    fig.tight_layout()
    fig.savefig("feature_importance.png", dpi=150)
    plt.close(fig)

    print("Графики сохранены: confusion_matrix.png, metrics_by_class.png, feature_importance.png")


if __name__ == "__main__":
    main()