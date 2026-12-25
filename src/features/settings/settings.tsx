import { clearGroups } from "@/services/session";
import { useSuspenseQuery } from "@tanstack/react-query";
import { resultsQuery } from "@/services/api";
import { useSchools, post } from "@/services/session";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Save, User, Building2, Monitor, Bell, Info, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { PageHeading, Panel, SelectField } from "@/components/common/shared";
import { useSettings, settingsStore } from "@/services/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
const schema = z.object({
  name: z.string().min(2, "Укажите имя и фамилию"),
  email: z.union([z.literal(""), z.email("Укажите корректный адрес электронной почты")]),
  role: z.string().min(2, "Укажите должность"),
  organization: z.string().min(3, "Укажите название организации"),
});
type Profile = z.infer<typeof schema>;
const sections = [
  { name: "Профиль пользователя", icon: User },
  { name: "Образовательная организация", icon: Building2 },
  { name: "Настройки отображения", icon: Monitor },
  { name: "Уведомления", icon: Bell },
  { name: "Информация о системе", icon: Info },
];
export function SettingsPage() {
  const settings = useSettings();
  const schools = useSchools();
  const qc = useQueryClient();
  const [school, setSchool] = useState("");
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState("Профиль пользователя");
  const [notifications, setNotifications] = useState(settings.notifications);
  const [density, setDensity] = useState(settings.density);
  const [rows, setRows] = useState(String(settings.rows));
  const form = useForm<Profile>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: settings.name,
      email: settings.email,
      role: settings.role,
      organization: settings.organization,
    },
  });
  const save = form.handleSubmit((values) => {
    settingsStore.update(values);
    toast.success("Профиль сохранён в этом браузере");
  });
  return (
    <>
      <PageHeading
        title="Настройки"
        subtitle="Профиль, организация и параметры рабочего пространства"
      />
      <div className="settings-layout mb-8">
        <nav className="settings-nav">
          {sections.map((s) => (
            <Button
              key={s.name}
              variant={section === s.name ? "secondary" : "ghost"}
              onClick={() => setSection(s.name)}
            >
              <s.icon />
              {s.name}
            </Button>
          ))}
        </nav>
        <Panel title={section}>
          <div className="section-content">
            {section === "Образовательная организация" && (
              <>
                <p className="field-label">Основная организация для импорта</p>
                <SelectField
                  label="Выбор школы"
                  value={settings.organization}
                  options={schools.map((o) => ({ label: o.name, value: o.name }))}
                  onChange={(organization) => {
                    settingsStore.update({ organization });
                    form.setValue("organization", organization);
                    toast.success("Организация выбрана");
                  }}
                />
                <label className="field-label mt-6" htmlFor="school">
                  Добавить организацию
                </label>
                <input
                  id="school"
                  className="field"
                  placeholder="Полное название школы или колледжа"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                />
                <Button
                  disabled={saving || school.trim().length < 3}
                  className="mt-4"
                  onClick={async () => {
                    setSaving(true);
                    try {
                      const org = await post<{ name: string }>("organizations", { name: school });
                      await qc.invalidateQueries({ queryKey: ["schools"] });
                      await qc.invalidateQueries({ queryKey: ["results"] });
                      settingsStore.update({ organization: org.name });
                      form.setValue("organization", org.name);
                      setSchool("");
                      toast.success("Организация добавлена и выбрана");
                    } catch (e) {
                      toast.error(String(e));
                    } finally {
                      setSaving(false);
                    }
                  }}
                >
                  Добавить и выбрать
                </Button>
                <Classes
                  org={
                    schools.find((o) => o.name === settings.organization)?.id ||
                    schools[0]?.id ||
                    ""
                  }
                />
              </>
            )}
            {section === "Профиль пользователя" && (
              <form onSubmit={save}>
                <div className="flex gap-4 items-center mb-6">
                  <span className="avatar size-14 text-base">
                    {form
                      .watch("name")
                      .split(" ")
                      .slice(0, 2)
                      .map((s) => s[0])
                      .join("")}
                  </span>
                  <div>
                    <strong>{form.watch("name")}</strong>
                    <p className="small-note">{form.watch("role")}</p>
                  </div>
                </div>
                <div className="form-grid">
                  {(section === "Профиль пользователя"
                    ? [
                        { key: "name", label: "Фамилия, имя и отчество" },
                        { key: "email", label: "Электронная почта" },
                        { key: "role", label: "Должность" },
                      ]
                    : [{ key: "organization", label: "Название образовательной организации" }]
                  ).map((f) => (
                    <div key={f.key}>
                      <label htmlFor={f.key} className="field-label">
                        {f.label}
                      </label>
                      <input
                        id={f.key}
                        className="field"
                        {...form.register(f.key as keyof Profile)}
                      />
                      {form.formState.errors[f.key as keyof Profile] && (
                        <p className="text-error">
                          {form.formState.errors[f.key as keyof Profile]?.message}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                <Button className="mt-6" type="submit">
                  <Save />
                  Сохранить изменения
                </Button>
              </form>
            )}
            {section === "Настройки отображения" && (
              <>
                <div className="form-grid">
                  <div>
                    <label className="field-label">Плотность таблиц</label>
                    <SelectField
                      label="Плотность таблиц"
                      value={density}
                      onChange={setDensity}
                      options={[
                        { value: "compact", label: "Компактная" },
                        { value: "normal", label: "Обычная" },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="field-label">Строк на странице по умолчанию</label>
                    <SelectField
                      label="Строк по умолчанию"
                      value={rows}
                      onChange={setRows}
                      options={[10, 20, 50].map((n) => ({ value: String(n), label: String(n) }))}
                    />
                  </div>
                </div>
                <p className="small-note mt-5">Параметры сохраняются на этом устройстве.</p>
                <Button
                  className="mt-6"
                  onClick={() => {
                    settingsStore.update({ density, rows: Number(rows) });
                    toast.success("Параметры отображения сохранены");
                  }}
                >
                  <Save />
                  Сохранить параметры
                </Button>
              </>
            )}
            {section === "Уведомления" && (
              <>
                {[
                  "Завершение обработки файла",
                  "Результаты, требующие внимания",
                  "Дополнительное внимание",
                ].map((name, i) => (
                  <div key={name} className="settings-line">
                    <div>
                      <strong className="text-xs">{name}</strong>
                      <p>Уведомления внутри приложения</p>
                    </div>
                    <Switch
                      aria-label={name}
                      checked={notifications[i] ?? false}
                      onCheckedChange={(v) =>
                        setNotifications((a) => a.map((val, index) => (index === i ? v : val)))
                      }
                    />
                  </div>
                ))}
                <Button
                  className="mt-6"
                  onClick={() => {
                    settingsStore.update({ notifications });
                    toast.success("Настройки уведомлений сохранены");
                  }}
                >
                  <Save />
                  Сохранить настройки
                </Button>
              </>
            )}
            {section === "Информация о системе" && (
              <>
                <div className="flex gap-3 items-center mb-6">
                  <ShieldCheck className="text-primary" size={30} />
                  <div>
                    <strong>СПТ Ассистент</strong>
                    <p className="small-note">Локальная версия · CatBoost и Ollama</p>
                  </div>
                </div>
                <p className="small-note">
                  Система помощи педагогам-психологам в работе с результатами единого
                  социально-психологического тестирования.
                </p>
                <p className="small-note mt-4">
                  СПТ не устанавливает факт употребления наркотических веществ и не является
                  медицинским диагностическим инструментом.
                </p>
                <p className="small-note mt-4">
                  Настройки профиля сохраняются в браузере. Результаты и справочник организаций
                  хранятся в локальной базе PostgreSQL. Архив скрывает записи из сводок и сохраняет
                  историю на диске. Автоматического удаления нет. Срок хранения и резервное
                  копирование согласуйте с организацией.
                </p>
              </>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}

function Classes({ org }: { org: string }) {
  const qc = useQueryClient();
  const { data } = useSuspenseQuery(resultsQuery);
  const [busy, setBusy] = useState(false);
  const groups = new Map<
    string,
    { cycle: string; label: string; original: string; hidden: boolean; n: number }
  >();
  for (const r of data) {
    if (r.organizationId !== org) continue;
    const original = r.originalGroup || r.group;
    const key = JSON.stringify([r.cycle, original]);
    const item = groups.get(key) || {
      cycle: r.cycle,
      label: r.group,
      original,
      hidden: !!r.classArchived,
      n: 0,
    };
    item.n++;
    groups.set(key, item);
  }
  return (
    <div className="mt-8 border-t pt-5">
      <h3 className="font-semibold">Классы и группы · {groups.size}</h3>
      <p className="small-note my-3">
        Появляются после импорта. Изменения действуют в пределах выбранной организации и учебного
        года. Архив скрывает класс из сводок и отчётов, сохраняя все попытки.
      </p>
      {[...groups]
        .sort(
          (a, b) =>
            b[1].cycle.localeCompare(a[1].cycle) ||
            a[1].label.localeCompare(b[1].label, "ru", { numeric: true }),
        )
        .map(([key, g]) => {
          const change = async (rename: boolean) => {
            const label = rename
              ? prompt("Новое название класса или группы", g.label)?.trim()
              : g.label;
            if (!label || (rename && label === g.label)) return;
            const action = rename
              ? "Переименовать «" + g.label + "» в «" + label + "»"
              : (g.hidden ? "Восстановить" : "Архивировать") + " «" + label + "»";
            if (!confirm(action + " за " + g.cycle + "? Анкет — " + g.n + ". Данные сохранятся."))
              return;
            setBusy(true);
            try {
              await post("spt/group", { ...g, org, label, hidden: rename ? g.hidden : !g.hidden });
              clearGroups();
              await qc.invalidateQueries({ queryKey: ["results"] });
              toast.success("Изменения сохранены");
            } catch (e) {
              toast.error(String(e));
            } finally {
              setBusy(false);
            }
          };
          return (
            <div key={key} className="flex items-center flex-wrap gap-2 py-3 border-t">
              <div className="mr-auto min-w-0 break-words">
                <strong>
                  {g.label}
                  {g.hidden ? " · В архиве" : ""}
                </strong>
                <p className="small-note">
                  {g.cycle} · анкет {g.n}
                  {g.original !== g.label ? " · в файле " + g.original : ""}
                </p>
              </div>
              <Button variant="outline" disabled={busy} onClick={() => change(true)}>
                Переименовать
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => change(false)}>
                {g.hidden ? "Восстановить" : "В архив"}
              </Button>
            </div>
          );
        })}
    </div>
  );
}
