# ML-модуль приоритизации СПТ (CatBoost)

Модуль классификации анкет СПТ на базе `CatBoostClassifier` с расчётом локальных SHAP-драйверов и формированием JSON/JSONL-структур для последующей интеграции с LLM-модулем.

## Что реализовано в ветке `ml-catboost`

- **Загрузка и подготовка признаков** (`src/spt_loader.py`) — загрузка кэша/таблиц СПТ, сборка признаков (`prepare_features`), расчёт отладочных флагов скрытых рисков (`compute_hidden_risk_flags`) и константы шкал.
- **Обучение и оценка модели** (`src/train_catboost.py`, `src/plot_results.py`) — обучение многоклассового классификатора по уровням риска (`0..2`) и построение графиков метрик/важности признаков (`artifacts/plots/`).
- **Инференс и сборка JSON-пайлоадов** (`src/infer_and_build_json.py`) — функция `build_llm_payloads` и сохранение результатов в `artifacts/`:
  - `attention_cards.jsonl` — индивидуальные карточки для записей с `predicted_risk > 0` (вероятности по классам, `top_drivers` по SHAP, `needs_manual_review`, `validity_check`, значения `scales_sten`);
  - `cohort_summary.json` — сводка по выборке (распределение по классам, доля требующих внимания и отладочных скрытых сигналов, сводка по шкалам).
- **Артефакты модели** (`artifacts/`) — обученная модель `catboost_spt_v1.cbm`, метаданные и контракт признаков `model_meta.json`, важность признаков `feature_importance.csv` и графики `plots/`.
- **Примеры выходных данных** (`examples/`) — обезличенные образцы для тестирования LLM (`attention_cards_example.jsonl`, `cohort_summary_example.json`).

## Классы риска

- `0` — `low_risk` (в индивидуальные карточки для LLM не попадает, учитывается в сводке по выборке)
- `1` — `high_risk`
- `2` — `extreme_high_risk`

## Настройка окружения и запуск

1. Убедитесь, что в `artifacts/` лежат `catboost_spt_v1.cbm` и `model_meta.json`.
2. Укажите путь к кэшу анкет через переменную окружения `SPT_CACHE_PATH` (если не задана, используется локальный fallback-путь из `src/infer_and_build_json.py`):

   ```powershell
   $env:SPT_CACHE_PATH="C:\path\to\spt_24sheets_clean.pkl"
   python src/infer_and_build_json.py
