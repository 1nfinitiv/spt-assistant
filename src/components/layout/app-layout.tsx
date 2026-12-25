import { useQuery } from "@tanstack/react-query";
import { resultsQuery, jobsQuery } from "@/services/api";
import { latest } from "@/services/session";
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  LayoutDashboard,
  ClipboardList,
  Upload,
  ChartNoAxesCombined,
  Files,
  Settings,
  Building2,
  Bell,
  ChevronDown,
  ShieldCheck,
  CircleHelp,
  Menu,
  X,
  Sparkles,
} from "lucide-react";
import { useSettings } from "@/services/settings";
import { Button } from "@/components/ui/button";
const nav = [
  { to: "/", label: "Обзор", icon: LayoutDashboard },
  { to: "/results", label: "Результаты СПТ", icon: ClipboardList },
  { to: "/import", label: "Импорт данных", icon: Upload },
  { to: "/analytics", label: "Аналитика", icon: ChartNoAxesCombined },
  { to: "/reports", label: "Отчёты", icon: Files },
  { to: "/settings", label: "Настройки", icon: Settings },
] as const;
export function AppLayout({ children }: { children: ReactNode }) {
  const settings = useSettings();
  const { data: all = [] } = useQuery({ ...resultsQuery, enabled: notificationsEnabled() });
  const { data: jobs = [] } = useQuery({ ...jobsQuery, enabled: notificationsEnabled() });
  function notificationsEnabled() {
    return typeof window !== "undefined";
  }
  const active = latest(all);
  const review = active.filter((r) => r.priority === "additional").length;
  const first = active.filter((r) => r.priority === "first").length;
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [help, setHelp] = useState(false);
  return (
    <>
      <aside className={`app-sidebar ${open ? "open" : ""}`}>
        <Button
          className="mobile-close"
          variant="ghost"
          size="icon"
          aria-label="Закрыть меню"
          onClick={() => setOpen(false)}
        >
          <X />
        </Button>
        <Link to="/" className="brand">
          <span className="brand-icon">
            <ChartNoAxesCombined size={22} />
          </span>
          <span>
            СПТ Ассистент
            <span className="block text-[9px] font-normal text-sidebar-muted mt-1">
              Помощь специалисту
            </span>
          </span>
        </Link>
        <p className="nav-caption">Рабочее пространство</p>
        <nav>
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              activeOptions={{ exact: n.to === "/" }}
              className="nav-item"
              onClick={() => setOpen(false)}
            >
              <n.icon />
              {n.label}
              {n.to === "/results" && <span className="nav-count">СПТ</span>}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Button
            variant="ghost"
            className="w-full justify-start text-sidebar-muted"
            onClick={() => setHelp(!help)}
          >
            <CircleHelp />
            Помощь и поддержка
          </Button>
          {help && (
            <div className="sidebar-note">
              Выберите школу и учебный год при импорте. Используйте обезличенную выгрузку СПТ с
              баллами и стэнами. Все данные вымышлены.
            </div>
          )}
          <div className="sidebar-note">
            <strong className="flex items-center gap-2">
              <ShieldCheck size={15} />
              Конфиденциальность данных
            </strong>
            Не вводите имена и контакты учащихся. Доступ к устройству должен быть ограничен.
          </div>
          <div className="sidebar-footer">
            <span>СПТ Ассистент</span>
            <span>v. 1.0 · Демо</span>
          </div>
        </div>
      </aside>
      <div className={`app-body ${settings.density === "normal" ? "comfortable" : ""}`}>
        <header className="app-header">
          <div className="header-org">
            <Button
              variant="ghost"
              size="icon"
              className="mobile-menu"
              aria-label="Открыть меню"
              onClick={() => setOpen(true)}
            >
              <Menu />
            </Button>
            <Building2 className="organization-mark" size={36} />
            <span>
              {settings.organization}
              <span className="block mt-1 text-[10px] font-normal text-muted-foreground">
                Организация по умолчанию
              </span>
            </span>
          </div>
          <div className="header-tools">
            <span className="cycle-badge">
              <span className="dot" />
              Локальный режим
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Уведомления"
              title="Уведомления"
              onClick={() => setNotifications(!notifications)}
              className="relative text-muted-foreground"
            >
              <Bell size={18} />
              {((settings.notifications[2] && review > 0) ||
                (settings.notifications[1] && first > 0)) && (
                <span className="absolute right-2 top-1.5 size-1.5 rounded-full bg-attention" />
              )}
            </Button>
            <Link to="/settings" className="profile">
              <span className="avatar">
                {settings.name
                  .split(" ")
                  .slice(0, 2)
                  .map((s) => s[0])
                  .join("")}
              </span>
              <span className="profile-copy">
                <strong className="block font-semibold">{settings.name}</strong>
                <span className="block text-muted-foreground mt-1 text-[9px]">{settings.role}</span>
              </span>
              <ChevronDown size={13} className="text-muted-foreground" />
            </Link>
          </div>
          {notifications && (
            <div className="notification-popover">
              <strong>Уведомления</strong>
              {settings.notifications[0] && jobs[0] && (
                <p className="small-note mt-3">
                  Последняя загрузка · {jobs[0].name} · {jobs[0].count} анкет
                </p>
              )}
              {settings.notifications[1] && (
                <p className="small-note mt-3">Первоочередное внимание · {first}</p>
              )}
              {settings.notifications[2] && (
                <p className="small-note mt-3">Дополнительное внимание · {review}</p>
              )}
              <Link
                to="/results"
                onClick={() => setNotifications(false)}
                className="text-primary text-xs"
              >
                Все результаты
              </Link>
            </div>
          )}
        </header>
        <main className="page-content">
          {children}
          <footer className="page-footer">
            <span>СПТ Ассистент · Система помощи педагогам-психологам</span>
            <span className="flex items-center gap-1.5">
              <Sparkles size={11} />
              Окончательное решение всегда принимает специалист
            </span>
          </footer>
        </main>
      </div>
    </>
  );
}
