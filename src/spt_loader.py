from pathlib import Path
import re
import warnings
import numpy as np
import pandas as pd

BASE_SCALES = [
    "Плохая приспосабливаемость, зависимость",
    "Потребность во внимании групп принятия асоциальных (аддиктивных) установок",
    "Стремление к риску",
    "Импульсивность",
    "Тревожность",
    "Фрустрированность",
    "Склонность к делинквентности",
    "Принятие родителями",
    "Принятие одноклассниками",
    "Социальная активность",
    "Самоконтроль поведения",
    "Самоэффективность",
    "Адаптированность к нормам",
    "Фрустрационная устойчивость",
    "Дружелюбие, открытость",
]

PROTECTIVE_BASE_SCALES = [
    "Принятие родителями",
    "Принятие одноклассниками",
    "Социальная активность",
    "Самоконтроль поведения",
    "Самоэффективность",
    "Адаптированность к нормам",
    "Фрустрационная устойчивость",
    "Дружелюбие, открытость",
]

RISK_BASE_SCALES = [
    "Плохая приспосабливаемость, зависимость",
    "Потребность во внимании групп принятия асоциальных (аддиктивных) установок",
    "Стремление к риску",
    "Импульсивность",
    "Тревожность",
    "Фрустрированность",
    "Склонность к делинквентности",
]

# Пороги «сырых» баллов шкалы лжи
LIE_THRESHOLDS_BY_FORM = {
    "A": 38,
    "B": 39,
    "C": 38,
}

# Зарезервированные коэффициенты таблицы 3
TABLE3_CORRECTION_FACTORS = {
    ("A", "hearing"): 0.23,
    ("A", "vision"): 0.30,
    ("A", "oda"): 0.38,
    ("B", "hearing"): 0.17,
    ("B", "vision"): 0.15,
    ("B", "oda"): 0.25,
    ("C", "hearing"): 0.18,
    ("C", "vision"): 0.35,
    ("C", "oda"): 0.32,
}

# Колонки, которые нельзя пускать в X (ID, таргеты, служебные поля и утечки разметки)
DROP_COLS = {
    "Логин",
    "record_id",
    "Группа риска",
    "Уязвимость",
    "Агрессивность (экстремизм и терроризм)",
    "Возможная склонность к агрессивному/аутоагрессивному поведению",
    "Возможная ситуация травли",
    "risk_level",
    "hidden_risk_flag",
    "hidden_risk_reasons",
    "source_file",
    "source_form",
    "source_ovz",
    "source_gender",
    "source_sheet",
}

# Категориальные признаки, которые остаются в X
CAT_COLS = [
    "Форма тестирования",
    "Пол",
    "Класс/Группа",
    "Ограниченные возможности здоровья",
]

# 3 категории риска: 0 = Низкая, 1 = Высокая, 2 = Высочайшая
RISK_LEVEL_LABELS = {
    0: "low_risk",
    1: "high_risk",
    2: "extreme_high_risk",
}

RISK_MAP = {
    "низкая": 0,
    "низкий": 0,
    "норма": 0,
    "0": 0,
    "высокая": 1,
    "высокий": 1,
    "1": 1,
    "высочайшая": 2,
    "высочайший": 2,
    "критическая": 2,
    "2": 2,
}


def _normalize_form_code(raw_form: str | None) -> str:
    if not raw_form:
        return ""
    s = str(raw_form).strip().upper()
    s = s.replace("А", "A").replace("В", "B").replace("С", "C")
    m = re.search(r"\b([ABC])\s*-?\s*(130|170)?\b", s)
    return m.group(1) if m else ""


def _cast_numeric_cols(df: pd.DataFrame) -> pd.DataFrame:
    numeric_candidates = [
        c for c in df.columns
        if c.endswith("_raw") or c.endswith("_sten") or c == "Возраст"
    ]
    for col in numeric_candidates:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    return df


def _parse_sheet_df(df: pd.DataFrame, path: Path, sheet_name: str) -> pd.DataFrame:
    df = df.copy()
    df.columns = [str(c).strip() for c in df.columns]
    df = df.loc[:, ~pd.Series(df.columns).str.startswith("Unnamed:").to_numpy()]

    if "Логин" in df.columns:
        df = df.drop(columns=["Логин"])

    cols = list(df.columns)
    rename_map: dict[str, str] = {}

    if (
        "Шкала лжи" in cols
        and "Ограниченные возможности здоровья" in cols
        and "Группа риска" in cols
    ):
        lj_idx = cols.index("Шкала лжи")
        raw_start = cols.index("Ограниченные возможности здоровья") + 1
        sten_start = lj_idx + 1
        target_start = cols.index("Группа риска")

        raw_cols = cols[raw_start:lj_idx]
        sten_cols = cols[sten_start:target_start]

        if len(raw_cols) != len(BASE_SCALES) or len(sten_cols) != len(BASE_SCALES):
            warnings.warn(
                f"[{path.name} / {sheet_name}] Несовпадение числа шкал с BASE_SCALES "
                f"({len(BASE_SCALES)}): raw={len(raw_cols)}, sten={len(sten_cols)}. "
                f"Лишние колонки получат суффикс scale_<i>.",
                RuntimeWarning,
                stacklevel=2,
            )

        for i, col_name in enumerate(raw_cols):
            base = BASE_SCALES[i] if i < len(BASE_SCALES) else f"scale_{i}"
            rename_map[col_name] = f"{base}_raw"

        rename_map["Шкала лжи"] = "lj_raw"

        for i, col_name in enumerate(sten_cols):
            base = BASE_SCALES[i] if i < len(BASE_SCALES) else f"scale_{i}"
            rename_map[col_name] = f"{base}_sten"

    df = df.rename(columns=rename_map)

    stem_and_sheet = f"{path.stem}_{sheet_name}".lower()
    if "source_form" not in df.columns:
        form_series = df["Форма тестирования"].dropna() if "Форма тестирования" in df.columns else pd.Series(dtype=str)
        form_from_col = _normalize_form_code(form_series.iloc[0]) if not form_series.empty else ""
        if form_from_col == "A":
            df["source_form"] = "А-130"
        elif form_from_col in {"B", "C"}:
            df["source_form"] = f"{'В' if form_from_col == 'B' else 'С'}-170"
        else:
            for form in ("а-130", "в-170", "с-170", "a-130", "b-170", "c-170"):
                if form in stem_and_sheet:
                    df["source_form"] = form.upper()
                    break
            else:
                df["source_form"] = "UNKNOWN"

    if "source_ovz" not in df.columns:
        if "зрен" in stem_and_sheet:
            df["source_ovz"] = "vision"
        elif "ода" in stem_and_sheet or "опорно" in stem_and_sheet or "нода" in stem_and_sheet:
            df["source_ovz"] = "oda"
        elif "слух" in stem_and_sheet:
            df["source_ovz"] = "hearing"
        else:
            df["source_ovz"] = "norm"

    if "source_gender" not in df.columns:
        if "муж" in stem_and_sheet or "_m" in stem_and_sheet:
            df["source_gender"] = "male"
        elif "жен" in stem_and_sheet or "_f" in stem_and_sheet:
            df["source_gender"] = "female"
        else:
            df["source_gender"] = "mixed"

    df["source_file"] = path.name
    df["source_sheet"] = sheet_name

    for meta_col in ("source_form", "source_ovz", "source_gender", "source_file", "source_sheet"):
        df[meta_col] = df[meta_col].astype(str)

    return _cast_numeric_cols(df)


def load_single_spt_file(
    path: Path,
    sheets: list[str] | None = None,
    skip_empty: bool = True,
) -> pd.DataFrame:
    if path.suffix.lower() not in {".xlsx", ".xls"}:
        df = pd.read_csv(path, sep=None, engine="python")
        return _parse_sheet_df(df, path, sheet_name="csv")

    frames: list[pd.DataFrame] = []
    with pd.ExcelFile(path) as xls:
        target_sheets = sheets if sheets is not None else xls.sheet_names
        for sheet_name in target_sheets:
            preview = pd.read_excel(xls, sheet_name=sheet_name, header=None, nrows=10)
            if preview.dropna(how="all").empty and skip_empty:
                continue

            header_row = 0
            found_header = False
            for idx, row in preview.iterrows():
                values = {str(v).strip() for v in row.dropna().tolist()}
                if "Логин" in values or "Шкала лжи" in values or "Группа риска" in values:
                    header_row = int(idx)
                    found_header = True
                    break

            df = pd.read_excel(xls, sheet_name=sheet_name, header=header_row)
            if df.dropna(how="all").empty and skip_empty:
                continue

            parsed = _parse_sheet_df(df, path, sheet_name=sheet_name)
            has_scales = any(c.endswith("_raw") or c.endswith("_sten") for c in parsed.columns)
            if not found_header and not has_scales and "Группа риска" not in parsed.columns and skip_empty:
                continue

            frames.append(parsed)

    if not frames:
        return pd.DataFrame()
    return _cast_numeric_cols(pd.concat(frames, ignore_index=True))


def load_spt_dataset(paths: list[Path]) -> pd.DataFrame:
    frames = [load_single_spt_file(p) for p in paths if not load_single_spt_file(p).empty]
    if not frames:
        return pd.DataFrame()
    df = pd.concat(frames, ignore_index=True)
    return _cast_numeric_cols(df)


def map_risk_level(series: pd.Series, fill_na_with: int = 0) -> pd.Series:
    def _to_int(val) -> int:
        if pd.isna(val):
            return fill_na_with
        key = str(val).strip().lower()
        if key in RISK_MAP:
            return RISK_MAP[key]
        try:
            num = int(float(key))
            return int(np.clip(num, 0, 2))
        except ValueError:
            return fill_na_with

    return series.map(_to_int).astype(int)


def compute_hidden_risk_flags(df: pd.DataFrame) -> tuple[np.ndarray, list[list[str]]]:
    """
    Вспомогательный флаг проверки достоверности / скрытого риска.
    Опирается на пороги шкалы лжи и на расхождение защиты/уязвимости при формально низком уровне риска.
    """
    work_df = df.reset_index(drop=True)
    n = len(work_df)
    flags = np.zeros(n, dtype=int)
    reasons_all: list[list[str]] = []

    prot_sten_cols = [
        f"{c}_sten" for c in PROTECTIVE_BASE_SCALES if f"{c}_sten" in work_df.columns
    ]
    risk_group = (
        map_risk_level(work_df["Группа риска"])
        if "Группа риска" in work_df.columns
        else pd.Series(0, index=work_df.index)
    )

    has_form = "Форма тестирования" in work_df.columns
    has_source_form = "source_form" in work_df.columns
    has_lj = "lj_raw" in work_df.columns
    has_vuln = "Уязвимость" in work_df.columns

    for idx in range(n):
        reasons: list[str] = []

        form_raw = work_df.at[idx, "Форма тестирования"] if has_form else None
        form_code = _normalize_form_code(form_raw) or (
            _normalize_form_code(work_df.at[idx, "source_form"]) if has_source_form else ""
        )
        lie_thr = LIE_THRESHOLDS_BY_FORM.get(form_code)

        lj_val = work_df.at[idx, "lj_raw"] if has_lj and pd.notna(work_df.at[idx, "lj_raw"]) else None
        if lie_thr is not None and lj_val is not None and lj_val >= lie_thr:
            reasons.append(f"lie_scale_ge_{lie_thr}_form_{form_code}")

        if prot_sten_cols:
            prot_vals = pd.to_numeric(work_df.loc[idx, prot_sten_cols], errors="coerce").dropna()
            if len(prot_vals) > 0 and (prot_vals <= 3).sum() >= 2 and risk_group.iat[idx] == 0:
                reasons.append("low_protective_sten_in_low_risk")

        if has_vuln and pd.notna(work_df.at[idx, "Уязвимость"]):
            vuln = str(work_df.at[idx, "Уязвимость"]).strip().lower()
            if vuln in {"высокая", "высокий"} and risk_group.iat[idx] == 0:
                reasons.append("vulnerability_mismatch")

        flags[idx] = 1 if reasons else 0
        reasons_all.append(reasons)

    return flags, reasons_all


def prepare_features(df: pd.DataFrame) -> tuple[pd.DataFrame, list[str], list[str]]:
    feature_cols = [c for c in df.columns if c not in DROP_COLS]
    X = df[feature_cols].copy()

    cat_cols = [c for c in CAT_COLS if c in feature_cols]
    for col in cat_cols:
        X[col] = X[col].fillna("MISSING").astype(str)

    return X, feature_cols, cat_cols