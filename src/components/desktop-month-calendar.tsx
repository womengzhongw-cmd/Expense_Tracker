"use client";

import { useMemo } from "react";
import type { DaySummary, Transaction } from "@/lib/ledger-types";

type DesktopMonthCalendarProps = {
  month: Date;
  transactions: Transaction[];
  daySummaries: ReadonlyMap<string, DaySummary>;
  getCategoryIcon: (category: string) => string;
  isLoading: boolean;
  onMonthChange: (month: Date) => void;
  onEdit: (transaction: Transaction) => void;
};

type CalendarDay = {
  dateKey: string;
  day: number;
};

type CalendarCell = CalendarDay | null;

const WEEKDAY_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const compactAmountFormatter = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function formatDateKey(year: number, monthIndex: number, day: number) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(
    day,
  ).padStart(2, "0")}`;
}

function getTodayKey() {
  const today = new Date();

  return formatDateKey(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
}

function getAbsoluteAmount(amount: number | string) {
  const normalizedAmount =
    typeof amount === "string" ? amount.trim().replace(/,/g, ".") : amount;
  const numericAmount = Number(normalizedAmount);

  return Number.isFinite(numericAmount) ? Math.abs(numericAmount) : 0;
}

function formatCompactAmount(amount: number) {
  return compactAmountFormatter.format(Math.abs(amount));
}

function buildMonthWeeks(month: Date): CalendarCell[][] {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const leadingEmptyDays = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cellCount = Math.ceil((leadingEmptyDays + daysInMonth) / 7) * 7;
  const cells: CalendarCell[] = Array.from(
    { length: cellCount },
    (_item, index) => {
      const day = index - leadingEmptyDays + 1;

      if (day < 1 || day > daysInMonth) {
        return null;
      }

      return {
        dateKey: formatDateKey(year, monthIndex, day),
        day,
      };
    },
  );

  return Array.from({ length: cellCount / 7 }, (_item, weekIndex) =>
    cells.slice(weekIndex * 7, weekIndex * 7 + 7),
  );
}

function shiftMonth(month: Date, offset: number) {
  return new Date(month.getFullYear(), month.getMonth() + offset, 1);
}

function MonthTransactionCard({
  transaction,
  getCategoryIcon,
  onEdit,
}: {
  transaction: Transaction;
  getCategoryIcon: (category: string) => string;
  onEdit: (transaction: Transaction) => void;
}) {
  const isIncome = transaction.type === "income";
  const amount = getAbsoluteAmount(transaction.amount);
  const icon = getCategoryIcon(transaction.category);
  const fullLabel = transaction.note
    ? `${transaction.category} | ${transaction.note}`
    : transaction.category;
  const displayAmount = `${isIncome ? "" : "-"}${formatCompactAmount(amount)}`;

  return (
    <button
      type="button"
      onClick={() => onEdit(transaction)}
      aria-label={`编辑交易：${fullLabel}，${displayAmount}`}
      title={`${fullLabel} · ${displayAmount}（点击编辑）`}
      className={`block w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:-translate-y-px hover:border-emerald-300 hover:shadow-[0_4px_12px_-6px_rgba(15,23,42,0.28)] focus:outline-none focus:ring-2 focus:ring-emerald-500/25 ${
        isIncome ? "hover:bg-emerald-50/30" : "hover:bg-rose-50/30"
      }`}
    >
      <span className="block max-w-full truncate text-[11px] font-semibold leading-4 text-slate-700 lg:text-xs">
        <span aria-hidden="true">{icon}</span> {transaction.category}
        {transaction.note ? (
          <>
            <span className="mx-1 font-normal text-slate-300">|</span>
            <span className="font-medium text-slate-500">
              {transaction.note}
            </span>
          </>
        ) : null}
      </span>
      <span
        className={`mt-0.5 block truncate text-xs font-bold leading-4 tabular-nums lg:text-[13px] ${
          isIncome ? "text-emerald-600" : "text-rose-600"
        }`}
      >
        {displayAmount}
      </span>
    </button>
  );
}

export function DesktopMonthCalendar({
  month,
  transactions,
  daySummaries,
  getCategoryIcon,
  isLoading,
  onMonthChange,
  onEdit,
}: DesktopMonthCalendarProps) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const monthTitle = `${year}年${monthIndex + 1}月`;
  const todayKey = getTodayKey();
  const weeks = useMemo(() => buildMonthWeeks(month), [month]);
  const transactionsByDay = useMemo(() => {
    const groupedTransactions = new Map<string, Transaction[]>();

    for (const transaction of transactions) {
      const dateKey = transaction.date.slice(0, 10);
      const existingTransactions = groupedTransactions.get(dateKey);

      if (existingTransactions) {
        existingTransactions.push(transaction);
      } else {
        groupedTransactions.set(dateKey, [transaction]);
      }
    }

    return groupedTransactions;
  }, [transactions]);

  return (
    <div className="hidden md:block" aria-busy={isLoading}>
      <div className="grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center border-b border-slate-200 bg-white px-4 py-3">
        <button
          type="button"
          onClick={() => onMonthChange(shiftMonth(month, -1))}
          aria-label="上个月"
          title="上个月"
          className="flex h-9 w-9 items-center justify-center rounded-xl text-xl font-semibold leading-none text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
        >
          ‹
        </button>
        <h3 className="truncate text-center text-sm font-bold text-slate-900">
          {monthTitle}
        </h3>
        <button
          type="button"
          onClick={() => onMonthChange(shiftMonth(month, 1))}
          aria-label="下个月"
          title="下个月"
          className="flex h-9 w-9 items-center justify-center justify-self-end rounded-xl text-xl font-semibold leading-none text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
        >
          ›
        </button>
      </div>

      <div className="relative">
        {isLoading ? (
          <div
            role="status"
            className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center"
          >
            <span className="flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-500 shadow-sm backdrop-blur">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600" />
              正在加载{monthTitle}账目…
            </span>
          </div>
        ) : null}

        <div
          role="group"
          aria-label={`${monthTitle}月历`}
          className="grid grid-cols-7 border-l border-t border-slate-200 bg-white"
        >
          {WEEKDAY_LABELS.map((weekday) => (
            <div
              key={weekday}
              className="border-b border-r border-slate-200 bg-slate-50/70 px-1 py-2.5 text-center text-[11px] font-semibold tracking-[0.08em] text-slate-400 lg:text-xs"
            >
              {weekday}
            </div>
          ))}

          {weeks.flatMap((week, weekIndex) =>
            week.map((cell, dayIndex) => {
              if (!cell) {
                return (
                  <div
                    key={`empty-${weekIndex}-${dayIndex}`}
                    aria-hidden="true"
                    className="min-h-[168px] border-b border-r border-slate-200 bg-slate-50/45 lg:min-h-[190px] xl:min-h-[210px]"
                  />
                );
              }

              const dayTransactions =
                transactionsByDay.get(cell.dateKey) ?? [];
              const summary = daySummaries.get(cell.dateKey);
              const hasTransactions = dayTransactions.length > 0;
              const netAmount = summary
                ? Math.round((summary.income - summary.expense) * 100) / 100
                : 0;
              const isToday = cell.dateKey === todayKey;
              const dateLabel =
                cell.day === 1
                  ? `${MONTH_LABELS[monthIndex]} 1`
                  : String(cell.day);
              const netLabel = `${netAmount > 0 ? "+" : netAmount < 0 ? "-" : ""}${formatCompactAmount(netAmount)}`;

              return (
                <div
                  key={cell.dateKey}
                  role="group"
                  aria-label={`${monthIndex + 1}月${cell.day}日，${dayTransactions.length}笔交易`}
                  className="flex min-h-[168px] min-w-0 flex-col border-b border-r border-slate-200 bg-white lg:min-h-[190px] xl:min-h-[210px]"
                >
                  <div className="flex h-8 shrink-0 items-center justify-center px-1">
                    <span
                      className={`inline-flex h-6 items-center justify-center rounded-full px-2 text-xs font-bold leading-none ${
                        isToday
                          ? "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200"
                          : "text-slate-700"
                      }`}
                    >
                      {dateLabel}
                    </span>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 px-1.5 pb-2 lg:px-2">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      {dayTransactions.map((transaction) => (
                        <MonthTransactionCard
                          key={transaction.id}
                          transaction={transaction}
                          getCategoryIcon={getCategoryIcon}
                          onEdit={onEdit}
                        />
                      ))}
                    </div>

                    {hasTransactions ? (
                      <div
                        title={`当日盈亏：${netLabel}`}
                        className="mt-auto flex min-w-0 items-center justify-between gap-1 border-t border-slate-100 pt-1.5 text-[10px] font-semibold leading-none lg:text-[11px]"
                      >
                        <span className="shrink-0 text-slate-400">盈亏</span>
                        <span
                          className={`min-w-0 truncate tabular-nums ${
                            netAmount > 0
                              ? "text-emerald-600"
                              : netAmount < 0
                                ? "text-rose-600"
                                : "text-slate-500"
                          }`}
                        >
                          {netLabel}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            }),
          )}
        </div>
      </div>
    </div>
  );
}
