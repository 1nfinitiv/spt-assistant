from pathlib import Path
import numpy as np
import pandas as pd

# Настройки генерации
N_SAMPLES = 10_000
SEED = 42
OUTPUT_PATH = Path("spt_synthetic_dataset_10000.csv")

RISK_COLS = ["ППЗ", "ПВГ", "ПАУ", "СР", "ИМ", "ТР", "ФР", "ДЕ"]
PROT_COLS = ["ПР", "ПО", "СА", "СП", "СЭ", "АН", "ФУ", "ДО"]


def generate_dataset(n_samples: int = 10_000, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)

    # 1. Обезличенные метаданные и контекст
    record_ids = [f"SPT_{i:05d}" for i in range(1, n_samples + 1)]
    years = rng.choice([2024, 2025], size=n_samples, p=[0.5, 0.5])
    orgs = [f"OO_{i:03d}" for i in range(1, 51)]
    org_codes = rng.choice(orgs, size=n_samples)

    parallels = rng.choice([7, 8, 9, 10, 11], size=n_samples, p=[0.18, 0.24, 0.26, 0.17, 0.15])
    letters = rng.choice(["А", "Б", "В"], size=n_samples, p=[0.45, 0.35, 0.20])
    class_codes = [f"{p}{l}" for p, l in zip(parallels, letters)]
    ages = parallels + 6 + rng.choice([0, 1], size=n_samples, p=[0.7, 0.3])
    genders = rng.choice(["М", "Ж"], size=n_samples, p=[0.49, 0.51])

    # 2. Архетипы респондентов (стэны 1..10):
    # 0 — благополучный низкий риск (~78%)
    # 1 — формально низкий риск со скрытым тревожным паттерном (~10%)
    # 2 — высокий риск (~8.5%)
    # 3 — высочайший риск (~3.5%)
    archetypes = rng.choice([0, 1, 2, 3], size=n_samples, p=[0.78, 0.10, 0.085, 0.035])

    risk_data = np.zeros((n_samples, len(RISK_COLS)), dtype=int)
    prot_data = np.zeros((n_samples, len(PROT_COLS)), dtype=int)
    lie_scale = np.zeros(n_samples, dtype=int)

    for idx, arch in enumerate(archetypes):
        if arch == 0:
            r = rng.normal(loc=4.2, scale=1.2, size=8)
            p = rng.normal(loc=6.5, scale=1.2, size=8)
            lie = rng.choice([3, 4, 5, 6, 7, 8], p=[0.15, 0.25, 0.25, 0.20, 0.10, 0.05])
        elif arch == 1:
            r = rng.normal(loc=4.0, scale=1.0, size=8)
            p = rng.normal(loc=6.6, scale=1.0, size=8)
            pattern = rng.integers(0, 3)
            if pattern == 0:
                r[5] = rng.integers(8, 11)
                r[6] = rng.integers(8, 10)
                p[1] = rng.integers(1, 4)
                p[5] = rng.integers(2, 5)
            elif pattern == 1:
                r[4] = rng.integers(8, 11)
                r[5] = rng.integers(8, 11)
                p[6] = rng.integers(1, 4)
                p[3] = rng.integers(2, 4)
            else:
                r[1] = rng.integers(8, 11)
                r[2] = rng.integers(8, 11)
                p[2] = rng.integers(1, 4)
            lie = rng.choice([3, 4, 5, 6, 7], p=[0.15, 0.30, 0.30, 0.15, 0.10])
        elif arch == 2:
            r = rng.normal(loc=6.8, scale=1.1, size=8)
            p = rng.normal(loc=4.3, scale=1.1, size=8)
            lie = rng.choice([3, 4, 5, 6, 7, 8, 9], p=[0.10, 0.20, 0.25, 0.20, 0.12, 0.08, 0.05])
        else:
            r = rng.normal(loc=8.2, scale=0.9, size=8)
            p = rng.normal(loc=2.9, scale=0.9, size=8)
            lie = rng.choice([2, 3, 4, 5, 6, 7, 8, 9], p=[0.08, 0.15, 0.22, 0.22, 0.15, 0.08, 0.05, 0.05])

        risk_data[idx] = np.clip(np.round(r), 1, 10).astype(int)
        prot_data[idx] = np.clip(np.round(p), 1, 10).astype(int)
        lie_scale[idx] = lie

    df = pd.DataFrame({
        "record_id": record_ids,
        "year": years,
        "org_code": org_codes,
        "class_code": class_codes,
        "age": ages,
        "gender": genders,
        "ЛЖ": lie_scale,
    })

    for i, col in enumerate(RISK_COLS):
        df[col] = risk_data[:, i]

    for i, col in enumerate(PROT_COLS):
        df[col] = prot_data[:, i]

    # 3. Расчёт ИРП, КВЕРИПО и формальной группы риска
    sum_fr = df[RISK_COLS].sum(axis=1)
    sum_fz = df[PROT_COLS].sum(axis=1)
    sum_fr_corr = np.where(df["ЛЖ"] >= 8, sum_fr * 1.15, sum_fr)

    df["ИРП"] = np.round((sum_fr_corr / (sum_fr_corr + sum_fz)) * 100, 2)
    df["КВЕРИПО"] = np.round(sum_fr_corr / sum_fz, 3)

    df["formal_risk_group"] = np.select(
        [df["ИРП"] >= 62.0, df["ИРП"] >= 50.0],
        ["critical", "high"],
        default="low",
    )

    # 4. Скрытый тревожный сигнал внутри формально низкого риска
    hidden_bullying = (df["ТР"] >= 8) & (df["ФР"] >= 8) & ((df["ПО"] <= 3) | (df["АН"] <= 4))
    hidden_auto = (df["ИМ"] >= 8) & (df["ТР"] >= 8) & ((df["ФУ"] <= 3) | (df["СП"] <= 3))
    hidden_group = (df["ПВГ"] >= 8) & (df["ПАУ"] >= 8) & (df["СА"] <= 3)

    df["hidden_signal_flag"] = (
        (df["formal_risk_group"] == "low") & (hidden_bullying | hidden_auto | hidden_group)
    ).astype(int)

    # 5. Целевые переменные для CatBoost
    df["target_priority"] = np.select(
        [
            df["formal_risk_group"] == "critical",
            df["formal_risk_group"] == "high",
            df["hidden_signal_flag"] == 1,
        ],
        [3, 2, 1],
        default=0,
    )
    df["target_needs_attention"] = (df["target_priority"] > 0).astype(int)

    return df


df = generate_dataset(n_samples=N_SAMPLES, seed=SEED)
OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
df.to_csv(OUTPUT_PATH, index=False, encoding="utf-8-sig")

print(f"Готово! Файл сохранён: {OUTPUT_PATH.resolve()}")
print(f"Размер таблицы: {df.shape[0]} строк, {df.shape[1]} колонок")
print("\nРаспределение target_priority (%):")
print((df["target_priority"].value_counts(normalize=True).sort_index() * 100).round(2))