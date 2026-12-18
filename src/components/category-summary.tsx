"use client";

import type {
  CategorySummary,
  CategorySummaryMode,
} from "@/lib/ledger-types";

type CategorySummaryProps = {
  mode: CategorySummaryMode;
  month: Date | null;
  summaries: CategorySummary[];
  isLoading: boolean;
  error: string;
  getCategoryIcon: (category: string) => string;
  onModeChange: (mode: CategorySummaryMode) => void;
  onMonthChange: (month: Date) => void;
  onRetry: () => void;
};

const summaryAmountFormatter = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function shiftMonth(month: Date, offset: number) {
  return new Date(month.getFullYear(), month.getMonth() + offset, 1);
}

function formatSummaryAmount(
  amount: number,
  type: "expense" | "income",
) {
  if (amount <= 0) {
    return summaryAmountFormatter.format(0);
  }

  return `${type === "income" ? "+" : "-"}${summaryAmountFormatter.format(amount)}`;
}

export function CategorySummarySection({
  mode,
  month,
  summaries,
  isLoading,
  error,
  getCategoryIcon,
  onModeChange,
  onMonthChange,
  onRetry,
}: CategorySummaryProps) {
  const monthLabel = month
    ? `${month.getFullYear()}年${month.getMonth() + 1}月`
    : "本月";
  const rangeLabel = mode === "cumulative" ? "全部历史" : monthLabel;

  return (
    <section className="mt-8" aria-labelledby="category-summary-title">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2
            id="category-summary-title"
            className="text-lg font-semibold text-slate-950"
          >
            按分类汇总
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            按分类查看每一类花了多少、挣了多少。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="统计时间维度"
            className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          >
            <button
              type="button"
              aria-pressed={mode === "cumulative"}
              onClick={() => onModeChange("cumulative")}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                mode === "cumulative"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              累计
            </button>
            <button
              type="button"
              aria-pressed={mode === "monthly"}
              onClick={() => onModeChange("monthly")}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                mode === "monthly"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              每月
            </button>
          </div>

          {mode === "monthly" ? (
            <div
              role="group"
              aria-label="统计月份切换"
              className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
            >
              <button
                type="button"
                onClick={() => {
                  if (month) {
                    onMonthChange(shiftMonth(month, -1));
                  }
                }}
                disabled={!month}
                aria-label="上个月"
                title="上个月"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-semibold leading-none text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ‹
              </button>
              <span
                aria-live="polite"
                className="min-w-24 px-2 text-center text-xs font-semibold tabular-nums text-slate-700"
              >
                {monthLabel}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (month) {
                    onMonthChange(shiftMonth(month, 1));
                  }
                }}
                disabled={!month}
                aria-label="下个月"
                title="下个月"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-lg font-semibold leading-none text-slate-500 transition hover:bg-slate-100 hover:text-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                ›
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <div
        aria-busy={isLoading}
        className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_20px_60px_-40px_rgba(15,23,42,0.28)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3 text-xs sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-700">{rangeLabel}</span>
            {!isLoading && !error ? (
              <>
                <span className="text-slate-300">·</span>
                <span className="text-slate-400">
                  {summaries.length} 个分类
                </span>
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-3 text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-rose-500"
              />
              支出
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-emerald-500"
              />
              收入
            </span>
          </div>
        </div>

        {error ? (
          <div role="alert" className="px-6 py-12 text-center">
            <p className="text-sm text-rose-600">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-4 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
            >
              重新加载
            </button>
          </div>
        ) : isLoading ? (
          <div role="status" className="p-4 sm:p-6">
            <span className="sr-only">正在加载分类汇总…</span>
            <div className="space-y-4">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  aria-hidden="true"
                  className="flex animate-pulse items-center gap-4"
                >
                  <div className="h-11 w-11 rounded-2xl bg-slate-100" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-24 rounded bg-slate-100" />
                    <div className="h-3 w-16 rounded bg-slate-100" />
                  </div>
                  <div className="h-4 w-20 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          </div>
        ) : summaries.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
              📊
            </div>
            <p className="mt-4 font-medium text-slate-800">
              {mode === "monthly"
                ? `${monthLabel}还没有账目`
                : "还没有可汇总的账目"}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {mode === "monthly"
                ? "可以切换月份，或记一笔后再回来查看。"
                : "记下第一笔后，这里会自动生成分类汇总。"}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,1fr)_9rem_9rem] gap-4 border-b border-slate-100 bg-white px-6 py-3 text-xs font-semibold text-slate-400 md:grid">
              <span>分类</span>
              <span className="text-right">支出</span>
              <span className="text-right">收入</span>
            </div>
            <ul className="divide-y divide-slate-100" aria-label="分类收支汇总">
              {summaries.map((summary) => (
                <li
                  key={summary.category}
                  className="bg-white p-4 sm:p-5 md:grid md:grid-cols-[minmax(0,1fr)_9rem_9rem] md:items-center md:gap-4 md:px-6 md:py-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-50 text-xl ring-1 ring-inset ring-slate-200/80"
                    >
                      {getCategoryIcon(summary.category)}
                    </span>
                    <div className="min-w-0">
                      <p
                        title={summary.category}
                        className="truncate text-sm font-semibold text-slate-900"
                      >
                        {summary.category}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3 md:contents">
                    <div className="rounded-xl border border-slate-200/70 bg-transparent px-3 py-2.5 md:rounded-none md:border-0 md:px-0 md:py-0 md:text-right">
                      <span className="block text-[11px] font-medium text-slate-400 md:hidden">
                        支出
                      </span>
                      <strong className="mt-0.5 block text-sm font-bold tabular-nums text-slate-700 md:mt-0">
                        {formatSummaryAmount(summary.expense, "expense")}
                      </strong>
                    </div>

                    <div className="rounded-xl border border-slate-200/70 bg-transparent px-3 py-2.5 md:rounded-none md:border-0 md:px-0 md:py-0 md:text-right">
                      <span className="block text-[11px] font-medium text-slate-400 md:hidden">
                        收入
                      </span>
                      <strong className="mt-0.5 block text-sm font-bold tabular-nums text-slate-700 md:mt-0">
                        {formatSummaryAmount(summary.income, "income")}
                      </strong>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
