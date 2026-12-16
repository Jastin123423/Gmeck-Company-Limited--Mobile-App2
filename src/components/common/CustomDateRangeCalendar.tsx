import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getLocalYMD, parseYMDLocal } from '../../utils/saleDate';

interface CustomDateRangeCalendarProps {
  startDate: string;
  endDate: string;
  onChangeStartDate: (date: string) => void;
  onChangeEndDate: (date: string) => void;
  openTrigger?: number;
  accent?: 'amber' | 'blue' | 'emerald';
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const CustomDateRangeCalendar: React.FC<CustomDateRangeCalendarProps> = ({
  startDate,
  endDate,
  onChangeStartDate,
  onChangeEndDate,
  openTrigger = 0,
  accent = 'amber',
}) => {
  const todayYMD = getLocalYMD(new Date());
  const initialDate = parseYMDLocal(startDate) || new Date();

  const [isOpen, setIsOpen] = useState(true);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  useEffect(() => {
    if (openTrigger > 0) {
      setIsOpen(true);
    }
  }, [openTrigger]);

  const accentClasses = useMemo(() => {
    if (accent === 'blue') {
      return {
        border: 'border-blue-500/40',
        text: 'text-blue-300',
        selected: 'bg-blue-500 text-white font-bold shadow-sm',
        inRange: 'bg-blue-500/20 text-blue-200',
        todayRing: 'ring-1 ring-blue-400/60',
      };
    }
    if (accent === 'emerald') {
      return {
        border: 'border-emerald-500/40',
        text: 'text-emerald-300',
        selected: 'bg-emerald-500 text-slate-950 font-bold shadow-sm',
        inRange: 'bg-emerald-500/20 text-emerald-200',
        todayRing: 'ring-1 ring-emerald-400/60',
      };
    }
    return {
      border: 'border-amber-500/40',
      text: 'text-amber-300',
      selected: 'bg-amber-500 text-slate-950 font-bold shadow-sm',
      inRange: 'bg-amber-500/20 text-amber-200',
      todayRing: 'ring-1 ring-amber-400/60',
    };
  }, [accent]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{ ymd: string; day: number } | null> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const m = String(viewMonth + 1).padStart(2, '0');
      const d = String(day).padStart(2, '0');
      cells.push({ ymd: `${viewYear}-${m}-${d}`, day });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handleDayClick = (ymd: string) => {
    if (!startDate || (startDate && endDate)) {
      onChangeStartDate(ymd);
      onChangeEndDate('');
      return;
    }
    if (ymd < startDate) {
      onChangeEndDate(startDate);
      onChangeStartDate(ymd);
    } else {
      onChangeEndDate(ymd);
    }
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear(y => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(y => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth(m => m + 1);
    }
  };

  const applyPreset = (preset: 'today' | '7days' | 'month') => {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    if (preset === 'today') {
      const d = getLocalYMD(now);
      onChangeStartDate(d);
      onChangeEndDate(d);
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
      return;
    }
    if (preset === '7days') {
      const past = new Date(now);
      past.setDate(past.getDate() - 6);
      onChangeStartDate(getLocalYMD(past));
      onChangeEndDate(getLocalYMD(now));
      setViewYear(now.getFullYear());
      setViewMonth(now.getMonth());
      return;
    }
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    onChangeStartDate(getLocalYMD(first));
    onChangeEndDate(getLocalYMD(now));
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  const rangeLabel =
    startDate && endDate
      ? startDate === endDate
        ? startDate
        : `${startDate} → ${endDate}`
      : startDate
        ? `${startDate} → Select end date`
        : 'Select date range';

  return (
    <div className={`rounded-2xl bg-slate-900 border ${accentClasses.border} p-3 space-y-3`}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsOpen(o => !o)}
          className="flex items-center gap-2 text-xs font-semibold text-white min-w-0"
        >
          <Calendar className={`w-4 h-4 shrink-0 ${accentClasses.text}`} />
          <span className="font-mono truncate">{rangeLabel}</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                onChangeStartDate('');
                onChangeEndDate('');
              }}
              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] font-semibold text-slate-300 transition"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(o => !o)}
            className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
            aria-label={isOpen ? 'Close calendar' : 'Open calendar'}
          >
            {isOpen ? <X className="w-3.5 h-3.5" /> : <Calendar className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="space-y-2.5 pt-2 border-t border-slate-800">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('today')}
              className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-[10px] font-semibold text-slate-300 transition"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => applyPreset('7days')}
              className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-[10px] font-semibold text-slate-300 transition"
            >
              Last 7 Days
            </button>
            <button
              type="button"
              onClick={() => applyPreset('month')}
              className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 text-[10px] font-semibold text-slate-300 transition"
            >
              This Month
            </button>
          </div>

          {/* Month Header */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-300 transition"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-xs font-bold text-white">
              {MONTHS[viewMonth]} {viewYear}
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 hover:bg-slate-800 text-slate-300 transition"
              aria-label="Next month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-500">
            {WEEKDAYS.map(w => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1">
            {calendarDays.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-8" />;
              }
              const isStart = cell.ymd === startDate;
              const isEnd = cell.ymd === endDate;
              const isSelected = isStart || isEnd;
              const isInRange = Boolean(
                startDate && endDate && cell.ymd > startDate && cell.ymd < endDate
              );
              const isToday = cell.ymd === todayYMD;

              return (
                <button
                  key={cell.ymd}
                  type="button"
                  onClick={() => handleDayClick(cell.ymd)}
                  className={`h-8 rounded-lg text-xs font-mono transition ${
                    isSelected
                      ? accentClasses.selected
                      : isInRange
                        ? accentClasses.inRange
                        : 'text-slate-300 hover:bg-slate-800'
                  } ${isToday && !isSelected ? accentClasses.todayRing : ''}`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
