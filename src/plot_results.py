from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from catboost import CatBoostClassifier, Pool
from sklearn.metrics import confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import train_test_split

from spt_loader import RISK_LEVEL_LABELS, map_risk_level, prepare_features

CACHE_PATH = Path(r"C:\Users\Karina\spt_cache\spt_24sheets_clean.pkl")
MODEL_PATH = Path(__file__).resolve().parent.parent / "artifacts" / "catboost_spt_v1.cbm"
OUT_DIR = Path(__file__).resolve().parent.parent / "artifacts" / "plots"
RANDOM_SEED = 42
LABELS = [0, 1, 2]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    df = pd.read_pickle(CACHE_PATH).reset_index(drop=True)
    y = map_risk_level(df["Группа риска"]).astype(int)
    X, feature_cols, cat_cols = prepare_features(df)

    indices = np.arange(len(df))
    _, idx_temp, _, y_temp = train_test_split(
        indices, y, test_size=0.30, random_state=RANDOM_SEED, stratify=y
    )
    _, idx_test, y_val_unused, y_test = train_test_split(
        idx_temp, y_temp, test_size=0.50, random_state=RANDOM_SEED, stratify=y_temp
    )
    _ = y_val_unused

    X_test = X.iloc[idx_test]
    test_pool = Pool(X_test, y_test, cat_features=cat_cols)

    model = CatBoostClassifier()
    model.load_model(str(MODEL_PATH))
    preds = model.predict(test_pool).reshape(-1).astype(int)

    tick_labels = [f"{k}: {RISK_LEVEL_LABELS[k]}" for k in LABELS]

    # 1. Матрица ошибок (3x3)
    cm = confusion_matrix(y_test, preds, labels=LABELS)
    fig, ax = plt.subplots(figsize=(6.5, 5.5))
    im = ax.imshow(cm, cmap="Blues")
    ax.set_xticks(LABELS)
    ax.set_yticks(LABELS)
    ax.set_xticklabels(tick_labels, rotation=15, ha="right")
    ax.set_yticklabels(tick_labels)
    ax.set_xlabel("Предсказанный класс")
    ax.set_ylabel("Фактический класс")
    ax.set_title("Матрица ошибок на тестовой выборке")

    thresh = cm.max() / 2.0
    for i in range(cm.shape[0]):
        for j in range(cm.shape[1]):
            color = "white" if cm[i, j] > thresh else "black"
            ax.text(j, i, str(cm[i, j]), ha="center", va="center", color=color)

    fig.colorbar(im, ax=ax)
    fig.tight_layout()
    fig.savefig(OUT_DIR / "confusion_matrix.png", dpi=150)
    plt.close(fig)

    # 2. Precision, Recall, F1 по классам
    prec, rec, f1, _ = precision_recall_fscore_support(
        y_test, preds, labels=LABELS, zero_division=0
    )
    x_idx = np.arange(len(LABELS))
    width = 0.25

    fig, ax = plt.subplots(figsize=(7.5, 4.8))
    ax.bar(x_idx - width, prec, width, label="Precision")
    ax.bar(x_idx, rec, width, label="Recall")
    ax.bar(x_idx + width, f1, width, label="F1-score")
    ax.set_xticks(x_idx)
    ax.set_xticklabels(tick_labels)
    ax.set_ylim(0, 1.12)
    ax.set_ylabel("Значение метрики")
    ax.set_title("Метрики качества по классам риска")
    ax.legend()
    ax.grid(axis="y", linestyle="--", alpha=0.4)
    fig.tight_layout()
    fig.savefig(OUT_DIR / "metrics_by_class.png", dpi=150)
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

    # Укорачиваем/переносим длинные названия, чтобы левый край не разъезжался
    short_labels = (
        fi["feature"]
        .str.replace("Потребность во внимании групп принятия асоциальных (аддиктивных) установок", "Потребность во внимании аддиктивных групп", regex=False)
        .str.replace("Плохая приспосабливаемость, зависимость", "Плохая приспосабливаемость / зависимость", regex=False)
    )

    fig, ax = plt.subplots(figsize=(10.5, 5.8))
    ax.barh(short_labels, fi["importance"])
    ax.set_xlabel("Важность признака")
    ax.grid(axis="x", linestyle="--", alpha=0.4)

    # Заголовок выравниваем по всей фигуре, а не по узкому ax
    fig.suptitle("Топ-12 признаков по влиянию на модель", x=0.03, ha="left", fontsize=13)
    fig.savefig(OUT_DIR / "feature_importance.png", dpi=150, bbox_inches="tight", pad_inches=0.2)
    plt.close(fig)

    print(f"Графики сохранены в: {OUT_DIR}")


if __name__ == "__main__":
    main()