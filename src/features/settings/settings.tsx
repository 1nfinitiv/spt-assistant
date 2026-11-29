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
  email: z.email("Укажите корректный адрес электронной почты"),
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
    toast.success("Настройки сохранены в состоянии демонстрационного приложения");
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
            {(section === "Профиль пользователя" || section === "Образовательная организация") && (
              <form onSubmit={save}>
                <div className="flex gap-4 items-center mb-6">
                  <span className="avatar size-14 text-base">АС</span>
                  <div>
                    <strong>{form.watch("name")}</strong>
                    <p className="small-note">{form.watch("role")}</p>
                  </div>
                </div>
                <div className="form-grid">
                  {(section === "Профиль пользователя"
                    ? [
                        { key: "name", label: "Имя и фамилия" },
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
                <p className="small-note mt-5">
                  Параметры сохраняются в текущей демонстрационной сессии.
                </p>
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
                  "Обновления системы",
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
                    <p className="small-note">Версия 1.0 · Frontend-прототип</p>
                  </div>
                </div>
                <p className="small-note">
                  Система помощи педагогам-психологам в работе с результатами единого
                  социально-психологического тестирования.
                </p>
                <p className="small-note mt-4">
                  Все данные демонстрационные. СПТ не устанавливает факт употребления наркотических
                  веществ и не является медицинским диагностическим инструментом.
                </p>
                <p className="small-note mt-4">
                  Внешний сервер не подключён. Изменения сохраняются в текущей сессии и сбрасываются
                  при перезагрузке страницы.
                </p>
              </>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
