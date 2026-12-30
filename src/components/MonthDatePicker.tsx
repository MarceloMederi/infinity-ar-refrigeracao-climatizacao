import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';

interface MonthDatePickerProps {
  minDate: string;
  maxDate: string;
  value: string;
  onSelect: (date: string) => void;
}

interface CalendarDay {
  date: string;
  day: number;
  disabled: boolean;
  label: string;
}

function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function fromIsoDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export const MonthDatePicker: React.FC<MonthDatePickerProps> = ({
  minDate,
  maxDate,
  value,
  onSelect,
}) => {
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const today = fromIsoDate(minDate);
    return new Date(today.getFullYear(), today.getMonth(), 1);
  });

  const minMonth = fromIsoDate(minDate);
  const maxMonth = fromIsoDate(maxDate);
  const monthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
  const previousMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() - 1, 1);
  const nextMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 1);
  const canGoPrevious =
    previousMonth.getFullYear() > minMonth.getFullYear() ||
    (previousMonth.getFullYear() === minMonth.getFullYear() &&
      previousMonth.getMonth() >= minMonth.getMonth());
  const canGoNext =
    nextMonth.getFullYear() < maxMonth.getFullYear() ||
    (nextMonth.getFullYear() === maxMonth.getFullYear() &&
      nextMonth.getMonth() <= maxMonth.getMonth());

  const days = useMemo(() => {
    const year = visibleMonth.getFullYear();
    const month = visibleMonth.getMonth();
    const leadingDays = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cellCount = Math.ceil((leadingDays + daysInMonth) / 7) * 7;

    return Array.from({ length: cellCount }, (_, index): CalendarDay | null => {
      const day = index - leadingDays + 1;
      if (day < 1 || day > daysInMonth) return null;
      const date = toLocalIsoDate(new Date(year, month, day));
      const label = new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(new Date(year, month, day));
      return { date, day, disabled: date < minDate || date > maxDate, label };
    });
  }, [maxDate, minDate, visibleMonth]);

  const monthLabel = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(monthStart);

  return (
    <section aria-labelledby="calendar-title" className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-[#0B3B75]">
          <CalendarDays className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h3 id="calendar-title" className="font-display text-lg font-bold text-[#0B172A]">
            Escolha o melhor dia
          </h3>
          <p className="text-sm text-slate-600">Toque em uma data para ver os horários.</p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setVisibleMonth(previousMonth)}
            disabled={!canGoPrevious}
            aria-label="Mês anterior"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <p className="text-base font-bold capitalize text-[#0B172A]" aria-live="polite">
            {monthLabel}
          </p>
          <button
            type="button"
            onClick={() => setVisibleMonth(nextMonth)}
            disabled={!canGoNext}
            aria-label="Próximo mês"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mb-2 grid grid-cols-7 gap-1 text-center text-xs font-semibold text-slate-500">
          {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((weekday) => (
            <span key={weekday} className="py-1.5 sm:py-2" aria-label={weekday}>
              {weekday}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1" role="group" aria-label={`Dias de ${monthLabel}`}>
          {days.map((day, index) =>
            day ? (
              <button
                key={day.date}
                type="button"
                disabled={day.disabled}
                aria-label={day.label}
                aria-pressed={value === day.date}
                onClick={() => onSelect(day.date)}
                className={`aspect-square min-h-0 w-full rounded-lg text-sm font-semibold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 ${
                  day.disabled
                    ? 'cursor-not-allowed text-slate-300'
                    : value === day.date
                      ? 'bg-[#0B3B75] text-white shadow-sm'
                      : 'bg-white text-slate-700 hover:bg-sky-100 hover:text-[#0B3B75]'
                }`}
              >
                {day.day}
              </button>
            ) : (
              <span key={`empty-${index}`} aria-hidden="true" className="aspect-square min-h-0 w-full" />
            )
          )}
        </div>
      </div>
      <p className="text-center text-xs text-slate-500">
        Você pode escolher uma data entre hoje e os próximos 30 dias.
      </p>
    </section>
  );
};
