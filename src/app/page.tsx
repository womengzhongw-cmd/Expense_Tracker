"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import {
  createClient,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import Calendar from "react-calendar";
import "react-calendar/dist/Calendar.css";
import { CategorySummarySection } from "@/components/category-summary";
import { DesktopMonthCalendar } from "@/components/desktop-month-calendar";
import type {
  CategoryIcons,
  CategorySummary,
  CategorySummaryMode,
  DaySummary,
  Transaction,
  TransactionType,
} from "@/lib/ledger-types";

type LedgerView = "list" | "calendar";
type AuthMode = "login" | "signup";

type QuickButton = {
  id: string;
  user_id: string;
  label: string;
  title: string | null;
  category: string;
  type: TransactionType;
  payment_method: string;
  created_at: string;
};

type UserSettings = {
  user_id: string;
  categories: string[];
  category_icons: Record<string, unknown> | null;
  payment_methods: string[];
  created_at?: string;
  updated_at?: string;
};

// 这里也把查询字段改成了 date
const TRANSACTION_COLUMNS =
  "id,user_id,title,amount,type,category,payment_method,note,date,created_at";

const CATEGORY_SUMMARY_COLUMNS = "category,amount,type";
const CATEGORY_SUMMARY_PAGE_SIZE = 1000;

const QUICK_BUTTON_COLUMNS =
  "id,user_id,label,title,category,type,payment_method,created_at";

const USER_SETTINGS_COLUMNS =
  "user_id,categories,category_icons,payment_methods,created_at,updated_at";

const DEFAULT_CATEGORIES = ["餐饮", "交通", "购物", "工资"] as const;
const DEFAULT_PAYMENT_METHODS = ["微信", "支付宝", "银行卡"] as const;

const DEFAULT_CATEGORY_ICON = "🏷️";
const MAX_CATEGORY_ICON_LENGTH = 12;
const CATEGORY_ICON_LIST_ID = "category-icon-options";

const DEFAULT_CATEGORY_ICONS: CategoryIcons = {
  餐饮: "🍜",
  交通: "🚕",
  购物: "🛍️",
  工资: "💼",
};

const CATEGORY_ICON_PRESETS = [
  { icon: "🍜", label: "餐饮" },
  { icon: "🍔", label: "快餐" },
  { icon: "☕", label: "咖啡" },
  { icon: "🚕", label: "交通" },
  { icon: "🚌", label: "公交" },
  { icon: "🛍️", label: "购物" },
  { icon: "🏠", label: "居住" },
  { icon: "💊", label: "医疗" },
  { icon: "🎮", label: "娱乐" },
  { icon: "📚", label: "学习" },
  { icon: "💼", label: "工作" },
  { icon: "💰", label: "收入" },
  { icon: "🎁", label: "礼物" },
  { icon: "🐾", label: "宠物" },
  { icon: DEFAULT_CATEGORY_ICON, label: "默认" },
] as const;

const moneyFormatter = new Intl.NumberFormat("zh-CN", {
  style: "currency",
  currency: "CNY",
  minimumFractionDigits: 2,
});

const inputClass =
  "mt-2 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";

let supabaseClient: SupabaseClient | null = null;

function normalizeSupabaseProjectUrl(value: string) {
  const trimmedValue = value.trim().replace(/^["']|["']$/g, "");
  const valueWithProtocol = /^https?:\/\//i.test(trimmedValue)
    ? trimmedValue
    : `https://${trimmedValue}`;

  try {
    const url = new URL(valueWithProtocol);

    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("Unsupported protocol");
    }

    // Supabase expects the project origin only. Dashboard REST URLs such as
    // /rest/v1/ would otherwise become /rest/v1/auth/v1/recover.
    return url.origin;
  } catch {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL 格式不正确，请填写 Supabase 项目根地址，例如 https://xxxx.supabase.co。",
    );
  }
}

function getSupabaseClient() {
  if (supabaseClient) {
    return supabaseClient;
  }

  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!rawUrl || !rawKey) {
    throw new Error(
      "缺少 NEXT_PUBLIC_SUPABASE_URL 或 NEXT_PUBLIC_SUPABASE_ANON_KEY 环境变量。",
    );
  }

  const url = normalizeSupabaseProjectUrl(rawUrl);
  const key = rawKey.trim().replace(/^["']|["']$/g, "");

  supabaseClient = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return supabaseClient;
}

async function getCurrentUserId() {
  const client = getSupabaseClient();
  const {
    data: { user },
    error,
  } = await client.auth.getUser();

  if (error) {
    throw error;
  }

  if (!user) {
    throw new Error("登录状态已失效，请重新登录。");
  }

  return user.id;
}

function getTodayString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatDateKey(year: number, monthIndex: number, day: number) {
  return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(
    day,
  ).padStart(2, "0")}`;
}

function toDateKey(date: Date) {
  return formatDateKey(date.getFullYear(), date.getMonth(), date.getDate());
}

function normalizeTransactionDate(value: string) {
  return value.slice(0, 10);
}

function getMonthRange(date: Date) {
  const year = date.getFullYear();
  const monthIndex = date.getMonth();
  const nextMonth = new Date(year, monthIndex + 1, 1);

  return {
    start: formatDateKey(year, monthIndex, 1),
    end: formatDateKey(
      nextMonth.getFullYear(),
      nextMonth.getMonth(),
      1,
    ),
  };
}

function getCurrentMonthStart() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

function parseAmount(value: number | string) {
  const normalizedValue =
    typeof value === "string" ? value.trim().replace(/,/g, ".") : value;
  const numericValue = Number(normalizedValue);

  return Number.isFinite(numericValue) ? numericValue : null;
}

function getSafeAbsoluteAmount(value: number | string) {
  return Math.abs(parseAmount(value) ?? 0);
}

function formatCompactAmount(amount: number | string) {
  return moneyFormatter.format(getSafeAbsoluteAmount(amount));
}

type CategorySummaryTransaction = Pick<
  Transaction,
  "category" | "amount" | "type"
>;

function aggregateCategorySummaries(
  transactions: readonly CategorySummaryTransaction[],
): CategorySummary[] {
  const groupedAmounts = new Map<
    string,
    { incomeCents: number; expenseCents: number }
  >();

  for (const transaction of transactions) {
    if (
      transaction.type !== "income" &&
      transaction.type !== "expense"
    ) {
      continue;
    }

    const numericAmount = parseAmount(transaction.amount);

    if (numericAmount === null) {
      continue;
    }

    const category =
      (typeof transaction.category === "string"
        ? transaction.category.trim()
        : "") || "未分类";
    const amountCents = Math.round(Math.abs(numericAmount) * 100);
    const current = groupedAmounts.get(category) ?? {
      incomeCents: 0,
      expenseCents: 0,
    };

    if (transaction.type === "income") {
      current.incomeCents += amountCents;
    } else {
      current.expenseCents += amountCents;
    }

    groupedAmounts.set(category, current);
  }

  return Array.from(groupedAmounts.entries())
    .sort(([leftCategory, left], [rightCategory, right]) => {
      const activityDifference =
        right.incomeCents +
        right.expenseCents -
        left.incomeCents -
        left.expenseCents;

      if (activityDifference !== 0) {
        return activityDifference;
      }

      return leftCategory.localeCompare(rightCategory, "zh-CN");
    })
    .map(([category, totals]) => ({
      category,
      income: totals.incomeCents / 100,
      expense: totals.expenseCents / 100,
    }));
}

function formatDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);

  if (!match) {
    return value;
  }

  return `${match[1]}年${Number(match[2])}月${Number(match[3])}日`;
}

function getErrorMessage(error: unknown) {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return "操作失败，请稍后重试。";
}

function getAuthErrorMessage(error: unknown, mode: AuthMode) {
  const message = getErrorMessage(error);
  const normalizedMessage = message.toLowerCase();

  if (normalizedMessage.includes("invalid login credentials")) {
    return "邮箱或密码不正确，请重新输入。";
  }

  if (normalizedMessage.includes("email not confirmed")) {
    return "邮箱还没有验证，请先打开验证邮件完成确认。";
  }

  if (
    normalizedMessage.includes("user already registered") ||
    normalizedMessage.includes("already been registered")
  ) {
    return "这个邮箱已经注册过，请直接登录。";
  }

  if (normalizedMessage.includes("password should be at least")) {
    return "密码长度不符合要求，请使用至少 6 位密码。";
  }

  if (
    normalizedMessage.includes("rate limit") ||
    normalizedMessage.includes("too many requests")
  ) {
    return "操作太频繁，请稍后再试。";
  }

  if (normalizedMessage.includes("signup is disabled")) {
    return "当前项目暂未开放邮箱注册，请在 Supabase 中启用 Email Provider。";
  }

  if (
    normalizedMessage.includes("failed to fetch") ||
    normalizedMessage.includes("network")
  ) {
    return "无法连接服务器，请检查网络后重试。";
  }

  return mode === "signup"
    ? `注册失败：${message}`
    : `登录失败：${message}`;
}

function getPasswordEmailErrorMessage(error: unknown) {
  const message = getErrorMessage(error);
  const normalizedMessage = message.toLowerCase();

  if (
    normalizedMessage.includes("rate limit") ||
    normalizedMessage.includes("too many requests")
  ) {
    return "发送太频繁，请等待几分钟后再试。";
  }

  if (normalizedMessage.includes("invalid email")) {
    return "邮箱格式不正确，请重新输入。";
  }

  if (
    normalizedMessage.includes("failed to fetch") ||
    normalizedMessage.includes("network")
  ) {
    return "无法连接服务器，请检查网络后重试。";
  }

  return `发送重置邮件失败：${message}`;
}

function getPasswordUpdateErrorMessage(error: unknown) {
  const message = getErrorMessage(error);
  const normalizedMessage = message.toLowerCase();

  if (normalizedMessage.includes("password should be at least")) {
    return "密码长度不符合要求，请使用至少 6 位密码。";
  }

  if (
    normalizedMessage.includes("auth session missing") ||
    normalizedMessage.includes("session missing")
  ) {
    return "重置链接已失效，请取消后重新发送重置邮件。";
  }

  if (
    normalizedMessage.includes("failed to fetch") ||
    normalizedMessage.includes("network")
  ) {
    return "无法连接服务器，请检查网络后重试。";
  }

  return `密码更新失败：${message}`;
}

function getAuthCallbackErrorMessage() {
  if (typeof window === "undefined") {
    return "";
  }

  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  const searchParams = new URLSearchParams(window.location.search);
  const errorCode =
    hashParams.get("error_code") ||
    searchParams.get("error_code") ||
    hashParams.get("error") ||
    searchParams.get("error");

  if (!errorCode) {
    return "";
  }

  const normalizedCode = errorCode.toLowerCase();

  if (
    normalizedCode.includes("otp_expired") ||
    normalizedCode.includes("expired")
  ) {
    return "密码重置链接已过期，请重新发送重置邮件。";
  }

  if (normalizedCode.includes("access_denied")) {
    return "这个密码重置链接无法使用，请重新发送重置邮件。";
  }

  return "登录链接无效，请返回邮箱重新打开，或重新发送密码重置邮件。";
}

function normalizeOptions(
  value: unknown,
  fallback: readonly string[],
): string[] {
  if (!Array.isArray(value)) {
    return [...fallback];
  }

  const uniqueOptions = new Set<string>();

  for (const item of value) {
    if (typeof item !== "string") {
      continue;
    }

    const normalizedItem = item.trim();

    if (normalizedItem) {
      uniqueOptions.add(normalizedItem);
    }
  }

  return uniqueOptions.size > 0 ? [...uniqueOptions] : [...fallback];
}

function normalizeCategoryIcon(value: unknown) {
  if (typeof value !== "string") {
    return "";
  }

  return value.trim().slice(0, MAX_CATEGORY_ICON_LENGTH);
}

function normalizeCategoryIcons(value: unknown): CategoryIcons {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {};
  }

  const icons: CategoryIcons = {};

  for (const [category, iconValue] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const normalizedCategory = category.trim();
    const normalizedIcon = normalizeCategoryIcon(iconValue);

    if (normalizedCategory && normalizedIcon) {
      icons[normalizedCategory] = normalizedIcon;
    }
  }

  return icons;
}

function getCategoryIcon(category: string, icons: CategoryIcons) {
  return icons[category] || DEFAULT_CATEGORY_ICON;
}

function formatCategoryLabel(category: string, icons: CategoryIcons) {
  return `${getCategoryIcon(category, icons)} ${category}`;
}

type TransactionFormFields = {
  title: string;
  amount: string;
  type: TransactionType;
  category: string;
  paymentMethod: string;
  note: string;
  date: string;
};

type TransactionFormValidation =
  | { ok: true; amount: number }
  | { ok: false; error: string };

function validateTransactionForm({
  amount,
  date,
}: Pick<TransactionFormFields, "amount" | "date">): TransactionFormValidation {
  const normalizedAmount = amount.trim().replace(/,/g, ".");
  const numericAmount = Number(normalizedAmount);

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return { ok: false, error: "请输入大于 0 的金额。" };
  }

  if (!date) {
    return { ok: false, error: "请选择记账日期。" };
  }

  return { ok: true, amount: numericAmount };
}

type TransactionFormProps = TransactionFormFields & {
  idPrefix?: string;
  categories: readonly string[];
  categoryIcons: CategoryIcons;
  paymentMethods: readonly string[];
  isSubmitting: boolean;
  error: string;
  notice?: string;
  submitLabel: string;
  submittingLabel: string;
  formClassName?: string;
  amountInputRef?: RefObject<HTMLInputElement | null>;
  onTitleChange: (value: string) => void;
  onAmountChange: (value: string) => void;
  onTypeChange: (value: TransactionType) => void;
  onCategoryChange: (value: string) => void;
  onPaymentMethodChange: (value: string) => void;
  onNoteChange: (value: string) => void;
  onDateChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel?: () => void;
};

function TransactionForm({
  idPrefix,
  title,
  amount,
  type,
  category,
  paymentMethod,
  note,
  date,
  categories,
  categoryIcons,
  paymentMethods,
  isSubmitting,
  error,
  notice,
  submitLabel,
  submittingLabel,
  formClassName = "space-y-5",
  amountInputRef,
  onTitleChange,
  onAmountChange,
  onTypeChange,
  onCategoryChange,
  onPaymentMethodChange,
  onNoteChange,
  onDateChange,
  onSubmit,
  onCancel,
}: TransactionFormProps) {
  const getFieldId = (field: string) =>
    idPrefix ? `${idPrefix}-${field}` : field;

  return (
    <form onSubmit={onSubmit} className={formClassName}>
      <div>
        <div className="flex items-center justify-between">
          <label
            htmlFor={getFieldId("title")}
            className="text-sm font-medium text-slate-700"
          >
            标题
          </label>
          <span className="text-xs text-slate-400">选填</span>
        </div>
        <input
          id={getFieldId("title")}
          name="title"
          type="text"
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder="例如：周末聚餐"
          className={inputClass}
        />
      </div>

      <div>
        <label
          htmlFor={getFieldId("amount")}
          className="text-sm font-medium text-slate-700"
        >
          金额
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute bottom-0 left-3.5 top-2 flex items-center text-lg font-semibold text-slate-400">
            ¥
          </span>
          <input
            ref={amountInputRef}
            id={getFieldId("amount")}
            name="amount"
            type="text"
            inputMode="decimal"
            required
            value={amount}
            onChange={(event) => onAmountChange(event.target.value)}
            placeholder="0.00"
            className={`${inputClass} pl-9 text-lg font-semibold`}
          />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label
            htmlFor={getFieldId("type")}
            className="text-sm font-medium text-slate-700"
          >
            收支类型
          </label>
          <select
            id={getFieldId("type")}
            name="type"
            value={type}
            onChange={(event) =>
              onTypeChange(event.target.value as TransactionType)
            }
            className={inputClass}
          >
            <option value="expense">支出</option>
            <option value="income">收入</option>
          </select>
        </div>

        <div>
          <label
            htmlFor={getFieldId("category")}
            className="text-sm font-medium text-slate-700"
          >
            分类
          </label>
          <select
            id={getFieldId("category")}
            name="category"
            value={category}
            onChange={(event) => onCategoryChange(event.target.value)}
            className={inputClass}
          >
            {categories.map((item) => (
              <option key={item} value={item}>
                {formatCategoryLabel(item, categoryIcons)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={getFieldId("payment-method")}
            className="text-sm font-medium text-slate-700"
          >
            支付方式
          </label>
          <select
            id={getFieldId("payment-method")}
            name="payment_method"
            value={paymentMethod}
            onChange={(event) => onPaymentMethodChange(event.target.value)}
            className={inputClass}
          >
            {paymentMethods.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={getFieldId("date")}
            className="text-sm font-medium text-slate-700"
          >
            日期
          </label>
          <input
            id={getFieldId("date")}
            name="date"
            type="date"
            required
            value={date}
            onChange={(event) => onDateChange(event.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between">
          <label
            htmlFor={getFieldId("note")}
            className="text-sm font-medium text-slate-700"
          >
            备注
          </label>
          <span className="text-xs text-slate-400">选填</span>
        </div>
        <input
          id={getFieldId("note")}
          name="note"
          type="text"
          maxLength={200}
          value={note}
          onChange={(event) => onNoteChange(event.target.value)}
          placeholder="例如：和朋友吃午饭"
          className={inputClass}
        />
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700"
        >
          {error}
        </p>
      ) : null}

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
        >
          {notice}
        </p>
      ) : null}

      <div
        className={
          onCancel
            ? "flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end"
            : undefined
        }
      >
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="h-11 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-500/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            取消
          </button>
        ) : null}
        <button
          type="submit"
          disabled={isSubmitting}
          className={
            onCancel
              ? "flex h-11 min-w-32 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60 sm:min-w-36"
              : "flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          }
        >
          {isSubmitting ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              {submittingLabel}
            </>
          ) : (
            submitLabel
          )}
        </button>
      </div>
    </form>
  );
}

type CategoryEditorProps = {
  id: string;
  values: string[];
  icons: CategoryIcons;
  inputValue: string;
  inputIconValue: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onInputChange: (value: string) => void;
  onInputIconChange: (value: string) => void;
  onIconChange: (category: string, value: string) => void;
  onAdd: () => void;
  onRemove: (value: string) => void;
};

function CategoryEditor({
  id,
  values,
  icons,
  inputValue,
  inputIconValue,
  inputRef,
  onInputChange,
  onInputIconChange,
  onIconChange,
  onAdd,
  onRemove,
}: CategoryEditorProps) {
  function handleAddOnEnter(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      onAdd();
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
      <datalist id={CATEGORY_ICON_LIST_ID}>
        {CATEGORY_ICON_PRESETS.map((preset) => (
          <option
            key={`${preset.label}-${preset.icon}`}
            value={preset.icon}
            label={preset.label}
          />
        ))}
      </datalist>

      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">分类</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            分类会显示为“图标 + 名称”，可以直接输入任意 Emoji。
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
          {values.length} 项
        </span>
      </div>

      <div className="mt-4 max-h-60 space-y-2 overflow-y-auto pr-1">
        {values.map((value, index) => {
          const inputId = `${id}-icon-${index}`;

          return (
            <div
              key={value}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm"
            >
              <label htmlFor={inputId} className="sr-only">
                {value}的分类图标
              </label>
              <input
                id={inputId}
                type="text"
                list={CATEGORY_ICON_LIST_ID}
                maxLength={MAX_CATEGORY_ICON_LENGTH}
                value={icons[value] ?? ""}
                onChange={(event) => onIconChange(value, event.target.value)}
                placeholder={DEFAULT_CATEGORY_ICON}
                title={`修改${value}的图标；可输入或从常用图标中选择`}
                aria-label={`${value}的分类图标`}
                className="h-9 w-12 shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-1 text-center text-lg outline-none transition placeholder:text-sm placeholder:text-slate-300 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
              />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700">
                {value}
              </span>
              <button
                type="button"
                onClick={() => onRemove(value)}
                disabled={values.length <= 1}
                aria-label={`删除分类：${value}`}
                title={values.length <= 1 ? "至少保留一个分类" : `删除${value}`}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-base leading-none text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 bg-white p-3">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-slate-400">
          添加分类
        </p>

        <div className="mt-2 grid grid-cols-[72px_minmax(0,1fr)] gap-2">
          <div>
            <label
              htmlFor={`${id}-new-icon`}
              className="text-xs font-medium text-slate-500"
            >
              图标
            </label>
            <input
              id={`${id}-new-icon`}
              type="text"
              list={CATEGORY_ICON_LIST_ID}
              maxLength={MAX_CATEGORY_ICON_LENGTH}
              value={inputIconValue}
              onChange={(event) => onInputIconChange(event.target.value)}
              onKeyDown={handleAddOnEnter}
              placeholder={DEFAULT_CATEGORY_ICON}
              aria-label="新分类的图标"
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-1 text-center text-lg outline-none transition placeholder:text-sm placeholder:text-slate-300 focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-500/10"
            />
          </div>

          <div>
            <label
              htmlFor={id}
              className="text-xs font-medium text-slate-500"
            >
              分类名称
            </label>
            <input
              ref={inputRef}
              id={id}
              type="text"
              maxLength={20}
              value={inputValue}
              onChange={(event) => onInputChange(event.target.value)}
              onKeyDown={handleAddOnEnter}
              placeholder="例如：房租"
              className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10"
            />
          </div>
        </div>

        <div className="mt-3">
          <p className="text-[11px] font-medium text-slate-400">常用图标</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {CATEGORY_ICON_PRESETS.map((preset) => (
              <button
                key={`preset-${preset.label}`}
                type="button"
                onClick={() => onInputIconChange(preset.icon)}
                aria-label={`使用${preset.label}图标`}
                aria-pressed={inputIconValue === preset.icon}
                title={preset.label}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border text-lg transition ${
                  inputIconValue === preset.icon
                    ? "border-emerald-300 bg-emerald-50 ring-2 ring-emerald-500/10"
                    : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50"
                }`}
              >
                {preset.icon}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={onAdd}
          disabled={values.length >= 50}
          className="mt-3 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          添加分类
        </button>
      </div>
    </section>
  );
}

type OptionsEditorProps = {
  id: string;
  title: string;
  description: string;
  placeholder: string;
  values: string[];
  inputValue: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  onInputChange: (value: string) => void;
  onAdd: () => void;
  onRemove: (value: string) => void;
};

function OptionsEditor({
  id,
  title,
  description,
  placeholder,
  values,
  inputValue,
  inputRef,
  onInputChange,
  onAdd,
  onRemove,
}: OptionsEditorProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">{description}</p>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
          {values.length} 项
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {values.map((value) => (
          <span
            key={value}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white py-1.5 pl-3 pr-1.5 text-sm font-medium text-slate-700 shadow-sm"
          >
            {value}
            <button
              type="button"
              onClick={() => onRemove(value)}
              disabled={values.length <= 1}
              aria-label={`删除${title}：${value}`}
              title={values.length <= 1 ? "至少保留一项" : `删除${value}`}
              className="flex h-6 w-6 items-center justify-center rounded-lg text-base leading-none text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30"
            >
              ×
            </button>
          </span>
        ))}
      </div>

      <div className="mt-4 flex gap-2">
        <label htmlFor={id} className="sr-only">
          添加{title}
        </label>
        <input
          ref={inputRef}
          id={id}
          type="text"
          maxLength={20}
          value={inputValue}
          onChange={(event) => onInputChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              onAdd();
            }
          }}
          placeholder={placeholder}
          className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10"
        />
        <button
          type="button"
          onClick={onAdd}
          disabled={values.length >= 50}
          className="h-10 shrink-0 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          添加
        </button>
      </div>
    </section>
  );
}

function TransactionRow({
  transaction,
  categoryIcons,
  onEdit,
}: {
  transaction: Transaction;
  categoryIcons: CategoryIcons;
  onEdit: (transaction: Transaction) => void;
}) {
  const isIncome = transaction.type === "income";
  const safeAmount = getSafeAbsoluteAmount(transaction.amount);
  const displayTitle = transaction.title?.trim() || transaction.category;

  return (
    <li className="flex items-center gap-3 px-5 py-4 transition hover:bg-slate-50/70 sm:gap-4 sm:px-6">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-xl">
        {getCategoryIcon(transaction.category, categoryIcons)}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-semibold text-slate-900">
            {displayTitle}
          </p>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
            {transaction.payment_method}
          </span>
        </div>
        <p className="mt-1 truncate text-xs text-slate-500">
          {formatDate(transaction.date)}
          {transaction.note ? ` · ${transaction.note}` : ""}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <p
          className={`text-sm font-bold tabular-nums ${
            isIncome ? "text-emerald-600" : "text-rose-600"
          }`}
        >
          {isIncome ? "+" : "-"}
          {moneyFormatter.format(safeAmount)}
        </p>
        <button
          type="button"
          onClick={() => onEdit(transaction)}
          aria-label={`编辑${displayTitle}记录`}
          title="编辑这笔交易"
          className="flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-3.5 w-3.5"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M4 20h4l10.5-10.5a2.121 2.121 0 0 0-3-3L5 17v3Z"
            />
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="m13.5 6.5 4 4"
            />
          </svg>
          <span className="hidden sm:inline">编辑</span>
        </button>
      </div>
    </li>
  );
}

type AuthScreenProps = {
  mode: AuthMode;
  email: string;
  password: string;
  error: string;
  notice: string;
  isSubmitting: boolean;
  onModeChange: (mode: AuthMode) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onForgotPassword: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

type PasswordResetRequestDialogProps = {
  email: string;
  error: string;
  notice: string;
  isSubmitting: boolean;
  onEmailChange: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

type PasswordRecoveryDialogProps = {
  email: string;
  password: string;
  confirmPassword: string;
  error: string;
  isSubmitting: boolean;
  isCancelling: boolean;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

function PasswordResetRequestDialog({
  email,
  error,
  notice,
  isSubmitting,
  onEmailChange,
  onClose,
  onSubmit,
}: PasswordResetRequestDialogProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-reset-request-title"
        className="w-full max-w-md rounded-3xl border border-white/60 bg-white shadow-[0_30px_100px_-30px_rgba(15,23,42,0.55)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-5 sm:px-6">
          <div>
            <h2
              id="password-reset-request-title"
              className="text-lg font-semibold text-slate-950"
            >
              找回密码
            </h2>
            <p className="mt-1 text-sm leading-6 text-slate-500">
              输入注册邮箱，我们会发送一封密码重置邮件。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="关闭找回密码弹窗"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl leading-none text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 focus:outline-none focus:ring-4 focus:ring-slate-500/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            ×
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6">
          <div>
            <label
              htmlFor="password-reset-email"
              className="text-sm font-medium text-slate-700"
            >
              注册邮箱
            </label>
            <input
              id="password-reset-email"
              name="email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              autoFocus
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              placeholder="name@example.com"
              className={inputClass}
            />
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm leading-5 text-rose-700"
            >
              {error}
            </p>
          ) : null}

          {notice ? (
            <p
              role="status"
              className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm leading-5 text-emerald-800"
            >
              {notice}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                正在发送…
              </>
            ) : notice ? (
              "重新发送重置邮件"
            ) : (
              "发送重置邮件"
            )}
          </button>
        </form>
      </div>
    </div>
  );
}

function PasswordRecoveryDialog({
  email,
  password,
  confirmPassword,
  error,
  isSubmitting,
  isCancelling,
  onPasswordChange,
  onConfirmPasswordChange,
  onCancel,
  onSubmit,
}: PasswordRecoveryDialogProps) {
  const isBusy = isSubmitting || isCancelling;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-recovery-title"
        className="w-full max-w-md rounded-3xl border border-white/60 bg-white shadow-[0_30px_100px_-30px_rgba(15,23,42,0.55)]"
      >
        <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-5 w-5"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M7 10V8a5 5 0 0 1 10 0v2m-9 0h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z"
              />
            </svg>
          </div>
          <h2
            id="password-recovery-title"
            className="text-xl font-semibold text-slate-950"
          >
            设置新密码
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">
            正在为 {email || "你的账号"} 更新密码。设置完成后即可继续使用账本。
          </p>
        </div>

        <form onSubmit={onSubmit} className="space-y-4 p-5 sm:p-6">
          <div>
            <label
              htmlFor="recovery-password"
              className="text-sm font-medium text-slate-700"
            >
              新密码
            </label>
            <input
              id="recovery-password"
              name="password"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
              autoFocus
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              placeholder="至少 6 位"
              className={inputClass}
            />
          </div>

          <div>
            <label
              htmlFor="recovery-password-confirm"
              className="text-sm font-medium text-slate-700"
            >
              再次输入新密码
            </label>
            <input
              id="recovery-password-confirm"
              name="confirm-password"
              type="password"
              autoComplete="new-password"
              minLength={6}
              required
              value={confirmPassword}
              onChange={(event) =>
                onConfirmPasswordChange(event.target.value)
              }
              placeholder="再次输入密码"
              className={inputClass}
            />
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm leading-5 text-rose-700"
            >
              {error}
            </p>
          ) : null}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onCancel}
              disabled={isBusy}
              className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 focus:outline-none focus:ring-4 focus:ring-slate-500/10 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isCancelling ? "正在退出…" : "取消并退出"}
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="flex h-11 min-w-36 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  正在更新…
                </>
              ) : (
                "更新密码"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AuthScreen({
  mode,
  email,
  password,
  error,
  notice,
  isSubmitting,
  onModeChange,
  onEmailChange,
  onPasswordChange,
  onForgotPassword,
  onSubmit,
}: AuthScreenProps) {
  const isSignup = mode === "signup";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-50 px-4 py-10 text-slate-900">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-28 h-80 w-80 rounded-full bg-emerald-200/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-sky-200/30 blur-3xl"
      />

      <div className="relative w-full max-w-md">
        <div className="mb-7 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600 text-lg font-bold text-white shadow-lg shadow-emerald-600/20">
            账
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700">
              Personal Ledger
            </p>
            <p className="mt-1 text-sm text-slate-500">你的私人记账空间</p>
          </div>
        </div>

        <section className="rounded-[2rem] border border-white/80 bg-white/95 p-6 shadow-[0_30px_90px_-35px_rgba(15,23,42,0.38)] backdrop-blur sm:p-8">
          <div
            role="tablist"
            aria-label="登录或注册"
            className="grid grid-cols-2 rounded-xl bg-slate-100 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => onModeChange("login")}
              className={`h-10 rounded-lg text-sm font-semibold transition ${
                mode === "login"
                  ? "bg-white text-slate-950 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              登录
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "signup"}
              onClick={() => onModeChange("signup")}
              className={`h-10 rounded-lg text-sm font-semibold transition ${
                mode === "signup"
                  ? "bg-white text-slate-950 shadow-sm"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              注册
            </button>
          </div>

          <div className="mt-7">
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">
              {isSignup ? "创建你的账本" : "欢迎回来"}
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              {isSignup
                ? "使用邮箱注册，手机和电脑都能同步同一份账目。"
                : "登录后继续查看和记录你的每一笔收支。"}
            </p>
          </div>

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="text-sm font-medium text-slate-700"
              >
                邮箱
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={(event) => onEmailChange(event.target.value)}
                placeholder="name@example.com"
                className={inputClass}
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="auth-password"
                  className="text-sm font-medium text-slate-700"
                >
                  密码
                </label>
                {isSignup ? (
                  <span className="text-xs text-slate-400">至少 6 位</span>
                ) : (
                  <button
                    type="button"
                    onClick={onForgotPassword}
                    className="text-xs font-medium text-emerald-700 transition hover:text-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  >
                    忘记密码？
                  </button>
                )}
              </div>
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={isSignup ? "new-password" : "current-password"}
                minLength={6}
                required
                value={password}
                onChange={(event) => onPasswordChange(event.target.value)}
                placeholder="请输入密码"
                className={inputClass}
              />
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm leading-5 text-rose-700"
              >
                {error}
              </p>
            ) : null}

            {notice ? (
              <p
                role="status"
                className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm leading-5 text-emerald-800"
              >
                {notice}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  {isSignup ? "正在注册…" : "正在登录…"}
                </>
              ) : isSignup ? (
                "创建账号"
              ) : (
                "登录"
              )}
            </button>
          </form>

          <button
            type="button"
            onClick={() => onModeChange(isSignup ? "login" : "signup")}
            className="mt-5 w-full text-center text-sm font-medium text-slate-500 transition hover:text-emerald-700"
          >
            {isSignup ? "已经有账号？去登录" : "还没有账号？创建一个"}
          </button>
        </section>

        <p className="mt-5 flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-3.5 w-3.5"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M7 10V8a5 5 0 0 1 10 0v2m-9 0h8a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Z"
            />
          </svg>
          每个账号的账目相互隔离
        </p>
      </div>
    </main>
  );
}

export default function HomePage() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authNotice, setAuthNotice] = useState("");
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [isPasswordResetRequestOpen, setIsPasswordResetRequestOpen] =
    useState(false);
  const [passwordResetEmail, setPasswordResetEmail] = useState("");
  const [passwordResetError, setPasswordResetError] = useState("");
  const [passwordResetNotice, setPasswordResetNotice] = useState("");
  const [isSendingPasswordReset, setIsSendingPasswordReset] = useState(false);
  const [isPasswordRecoveryOpen, setIsPasswordRecoveryOpen] = useState(false);
  const [passwordRecoveryEmail, setPasswordRecoveryEmail] = useState("");
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryPasswordConfirm, setRecoveryPasswordConfirm] = useState("");
  const [passwordUpdateError, setPasswordUpdateError] = useState("");
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [isCancellingPasswordRecovery, setIsCancellingPasswordRecovery] =
    useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [accountError, setAccountError] = useState("");

  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<TransactionType>("expense");
  const [categories, setCategories] = useState<string[]>([
    ...DEFAULT_CATEGORIES,
  ]);
  const [categoryIcons, setCategoryIcons] = useState<CategoryIcons>({
    ...DEFAULT_CATEGORY_ICONS,
  });
  const [paymentMethods, setPaymentMethods] = useState<string[]>([
    ...DEFAULT_PAYMENT_METHODS,
  ]);
  const [category, setCategory] = useState<string>(DEFAULT_CATEGORIES[0]);
  const [paymentMethod, setPaymentMethod] = useState<string>(
    DEFAULT_PAYMENT_METHODS[0],
  );
  const [note, setNote] = useState("");
  const [date, setDate] = useState(""); // 这里改成了 date
  const [editingTransaction, setEditingTransaction] =
    useState<Transaction | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editType, setEditType] = useState<TransactionType>("expense");
  const [editCategory, setEditCategory] = useState<string>(
    DEFAULT_CATEGORIES[0],
  );
  const [editPaymentMethod, setEditPaymentMethod] = useState<string>(
    DEFAULT_PAYMENT_METHODS[0],
  );
  const [editNote, setEditNote] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editError, setEditError] = useState("");
  const [isUpdatingTransaction, setIsUpdatingTransaction] = useState(false);

  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsError, setSettingsError] = useState("");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsDraftCategories, setSettingsDraftCategories] = useState<
    string[]
  >([...DEFAULT_CATEGORIES]);
  const [settingsDraftCategoryIcons, setSettingsDraftCategoryIcons] =
    useState<CategoryIcons>({ ...DEFAULT_CATEGORY_ICONS });
  const [settingsDraftPaymentMethods, setSettingsDraftPaymentMethods] =
    useState<string[]>([...DEFAULT_PAYMENT_METHODS]);
  const [newCategory, setNewCategory] = useState("");
  const [newCategoryIcon, setNewCategoryIcon] = useState("");
  const [newPaymentMethod, setNewPaymentMethod] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsFormError, setSettingsFormError] = useState("");

  const [quickButtons, setQuickButtons] = useState<QuickButton[]>([]);
  const [quickButtonsLoading, setQuickButtonsLoading] = useState(true);
  const [quickButtonsError, setQuickButtonsError] = useState("");
  const [isQuickSettingsOpen, setIsQuickSettingsOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickType, setQuickType] = useState<TransactionType>("expense");
  const [quickCategory, setQuickCategory] = useState<string>(
    DEFAULT_CATEGORIES[0],
  );
  const [quickPaymentMethod, setQuickPaymentMethod] = useState<string>(
    DEFAULT_PAYMENT_METHODS[0],
  );
  const [editingQuickButtonId, setEditingQuickButtonId] = useState<
    string | null
  >(null);
  const [isSavingQuickButton, setIsSavingQuickButton] = useState(false);
  const [deletingQuickButtonId, setDeletingQuickButtonId] = useState<
    string | null
  >(null);
  const [renamingQuickButtonId, setRenamingQuickButtonId] = useState<
    string | null
  >(null);
  const [quickButtonLabelDraft, setQuickButtonLabelDraft] = useState("");
  const [isRenamingQuickButton, setIsRenamingQuickButton] = useState(false);
  const [quickRenameError, setQuickRenameError] = useState("");
  const [quickFormError, setQuickFormError] = useState("");

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [viewMode, setViewMode] = useState<LedgerView>("list");
  const [calendarMonth, setCalendarMonth] = useState<Date | null>(null);
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<
    string | null
  >(null);
  const [calendarTransactions, setCalendarTransactions] = useState<
    Transaction[]
  >([]);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarLoadError, setCalendarLoadError] = useState("");
  const [summaryMode, setSummaryMode] =
    useState<CategorySummaryMode>("cumulative");
  const [summaryMonth, setSummaryMonth] = useState<Date | null>(null);
  const [categorySummaries, setCategorySummaries] = useState<
    CategorySummary[]
  >([]);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState("");
  const [summaryRefreshKey, setSummaryRefreshKey] = useState(0);

  const editCategoryOptions = useMemo(
    () =>
      editCategory && !categories.includes(editCategory)
        ? [editCategory, ...categories]
        : categories,
    [categories, editCategory],
  );
  const editPaymentMethodOptions = useMemo(
    () =>
      editPaymentMethod && !paymentMethods.includes(editPaymentMethod)
        ? [editPaymentMethod, ...paymentMethods]
        : paymentMethods,
    [editPaymentMethod, paymentMethods],
  );
  const quickCategoryOptions = useMemo(
    () =>
      editingQuickButtonId &&
      quickCategory &&
      !categories.includes(quickCategory)
        ? [quickCategory, ...categories]
        : categories,
    [categories, editingQuickButtonId, quickCategory],
  );
  const quickPaymentMethodOptions = useMemo(
    () =>
      editingQuickButtonId &&
      quickPaymentMethod &&
      !paymentMethods.includes(quickPaymentMethod)
        ? [quickPaymentMethod, ...paymentMethods]
        : paymentMethods,
    [editingQuickButtonId, paymentMethods, quickPaymentMethod],
  );

  const amountInputRef = useRef<HTMLInputElement>(null);
  const editAmountInputRef = useRef<HTMLInputElement>(null);
  const quickTitleInputRef = useRef<HTMLInputElement>(null);
  const quickFormRef = useRef<HTMLFormElement>(null);
  const newCategoryInputRef = useRef<HTMLInputElement>(null);
  const calendarRequestIdRef = useRef(0);
  const summaryRequestIdRef = useRef(0);
  const currentUserIdRef = useRef<string | null>(null);

  const resetLedgerState = useCallback(() => {
    summaryRequestIdRef.current += 1;
    setTitle("");
    setAmount("");
    setType("expense");
    setCategories([...DEFAULT_CATEGORIES]);
    setCategoryIcons({ ...DEFAULT_CATEGORY_ICONS });
    setPaymentMethods([...DEFAULT_PAYMENT_METHODS]);
    setCategory(DEFAULT_CATEGORIES[0]);
    setPaymentMethod(DEFAULT_PAYMENT_METHODS[0]);
    setNote("");
    setDate("");
    setEditingTransaction(null);
    setEditTitle("");
    setEditAmount("");
    setEditType("expense");
    setEditCategory(DEFAULT_CATEGORIES[0]);
    setEditPaymentMethod(DEFAULT_PAYMENT_METHODS[0]);
    setEditNote("");
    setEditDate("");
    setEditError("");
    setIsUpdatingTransaction(false);
    setSettingsLoading(true);
    setSettingsError("");
    setIsSettingsOpen(false);
    setSettingsDraftCategories([...DEFAULT_CATEGORIES]);
    setSettingsDraftCategoryIcons({ ...DEFAULT_CATEGORY_ICONS });
    setSettingsDraftPaymentMethods([...DEFAULT_PAYMENT_METHODS]);
    setNewCategory("");
    setNewCategoryIcon("");
    setNewPaymentMethod("");
    setIsSavingSettings(false);
    setSettingsFormError("");
    setQuickButtons([]);
    setQuickButtonsLoading(true);
    setQuickButtonsError("");
    setIsQuickSettingsOpen(false);
    setQuickTitle("");
    setQuickType("expense");
    setQuickCategory(DEFAULT_CATEGORIES[0]);
    setQuickPaymentMethod(DEFAULT_PAYMENT_METHODS[0]);
    setEditingQuickButtonId(null);
    setIsSavingQuickButton(false);
    setDeletingQuickButtonId(null);
    setRenamingQuickButtonId(null);
    setQuickButtonLabelDraft("");
    setIsRenamingQuickButton(false);
    setQuickRenameError("");
    setQuickFormError("");
    setTransactions([]);
    setIsLoading(true);
    setIsSaving(false);
    setLoadError("");
    setFormError("");
    setNotice("");
    setViewMode("list");
    setCalendarMonth(null);
    setSelectedCalendarDate(null);
    setCalendarTransactions([]);
    setCalendarLoading(false);
    setCalendarLoadError("");
    setSummaryMode("cumulative");
    setSummaryMonth(null);
    setCategorySummaries([]);
    setSummaryLoading(true);
    setSummaryError("");
    setSummaryRefreshKey(0);
  }, []);

  useEffect(() => {
    let isActive = true;
    let client: SupabaseClient;
    const callbackError = getAuthCallbackErrorMessage();

    if (callbackError) {
      void Promise.resolve().then(() => {
        if (isActive) {
          setAuthError(callbackError);
        }
      });
    }

    try {
      client = getSupabaseClient();
    } catch (error) {
      const message = getAuthErrorMessage(error, "login");

      void Promise.resolve().then(() => {
        if (isActive) {
          setAuthError(message);
          setAuthLoading(false);
        }
      });

      return () => {
        isActive = false;
      };
    }

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (!isActive) {
        return;
      }

      if (event === "PASSWORD_RECOVERY") {
        setPasswordRecoveryEmail(session?.user.email ?? "");
        setRecoveryPassword("");
        setRecoveryPasswordConfirm("");
        setPasswordUpdateError("");
        setIsPasswordRecoveryOpen(true);
        setIsPasswordResetRequestOpen(false);
        setPasswordResetError("");
        setPasswordResetNotice("");
        setAuthError("");
        setAuthNotice("");
      }

      if (event === "SIGNED_OUT") {
        setIsPasswordRecoveryOpen(false);
        setIsPasswordResetRequestOpen(false);
        setRecoveryPassword("");
        setRecoveryPasswordConfirm("");
        setPasswordUpdateError("");
      }

      const nextUserId = session?.user.id ?? null;

      if (currentUserIdRef.current !== nextUserId) {
        currentUserIdRef.current = nextUserId;
        resetLedgerState();
      }

      setAuthUser(session?.user ?? null);
      setAuthLoading(false);
    });

    void client.auth
      .getUser()
      .then(({ data, error }) => {
        if (!isActive) {
          return;
        }

        if (error && error.name !== "AuthSessionMissingError") {
          setAuthError(getAuthErrorMessage(error, "login"));
        }

        const nextUserId = data.user?.id ?? null;

        if (currentUserIdRef.current !== nextUserId) {
          currentUserIdRef.current = nextUserId;
          resetLedgerState();
        }

        setAuthUser(data.user ?? null);
      })
      .catch((error: unknown) => {
        if (isActive) {
          setAuthError(getAuthErrorMessage(error, "login"));
        }
      })
      .finally(() => {
        if (isActive) {
          setAuthLoading(false);
        }
      });

    return () => {
      isActive = false;
      subscription.unsubscribe();
    };
  }, [resetLedgerState]);

  const loadTransactions = useCallback(async () => {
    let userId: string | null = null;
    setIsLoading(true);
    setLoadError("");

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();

      const { data, error } = await client
        .from("transactions")
        .select(TRANSACTION_COLUMNS)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(10);

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      setTransactions((data ?? []) as Transaction[]);
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setLoadError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setIsLoading(false);
      }
    }
  }, []);

  const loadCalendarTransactions = useCallback(async (month: Date) => {
    let userId: string | null = null;
    const requestId = calendarRequestIdRef.current + 1;
    calendarRequestIdRef.current = requestId;
    const { start, end } = getMonthRange(month);

    setCalendarLoading(true);
    setCalendarLoadError("");
    setCalendarTransactions([]);
    setSelectedCalendarDate(null);

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();
      const { data, error } = await client
        .from("transactions")
        .select(TRANSACTION_COLUMNS)
        .eq("user_id", userId)
        .gte("date", start)
        .lt("date", end)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false });

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      if (calendarRequestIdRef.current === requestId) {
        setCalendarTransactions((data ?? []) as Transaction[]);
      }
    } catch (error) {
      if (
        (userId === null || currentUserIdRef.current === userId) &&
        calendarRequestIdRef.current === requestId
      ) {
        setCalendarLoadError(getErrorMessage(error));
      }
    } finally {
      if (
        (userId === null || currentUserIdRef.current === userId) &&
        calendarRequestIdRef.current === requestId
      ) {
        setCalendarLoading(false);
      }
    }
  }, []);

  const loadCategorySummary = useCallback(
    async (mode: CategorySummaryMode, month: Date) => {
      let userId: string | null = null;
      const requestId = summaryRequestIdRef.current + 1;
      summaryRequestIdRef.current = requestId;

      setSummaryLoading(true);
      setSummaryError("");
      setCategorySummaries([]);

      try {
        const client = getSupabaseClient();
        userId = await getCurrentUserId();
        const monthRange = mode === "monthly" ? getMonthRange(month) : null;
        const loadedTransactions: CategorySummaryTransaction[] = [];
        let offset = 0;
        let totalCount: number | null = null;

        while (true) {
          let query = client
            .from("transactions")
            .select(
              CATEGORY_SUMMARY_COLUMNS,
              offset === 0 ? { count: "exact" } : undefined,
            )
            .eq("user_id", userId);

          if (monthRange) {
            query = query
              .gte("date", monthRange.start)
              .lt("date", monthRange.end);
          }

          const { data, error, count } = await query
            .order("id", { ascending: true })
            .range(offset, offset + CATEGORY_SUMMARY_PAGE_SIZE - 1);

          if (
            currentUserIdRef.current !== userId ||
            summaryRequestIdRef.current !== requestId
          ) {
            return;
          }

          if (error) {
            throw error;
          }

          const pageTransactions = (data ?? []) as CategorySummaryTransaction[];
          loadedTransactions.push(...pageTransactions);

          if (offset === 0 && typeof count === "number") {
            totalCount = count;
          }

          if (pageTransactions.length === 0) {
            break;
          }

          offset += pageTransactions.length;

          if (
            totalCount !== null
              ? offset >= totalCount
              : pageTransactions.length < CATEGORY_SUMMARY_PAGE_SIZE
          ) {
            break;
          }
        }

        if (
          currentUserIdRef.current === userId &&
          summaryRequestIdRef.current === requestId
        ) {
          setCategorySummaries(
            aggregateCategorySummaries(loadedTransactions),
          );
        }
      } catch (error) {
        if (
          (userId === null || currentUserIdRef.current === userId) &&
          summaryRequestIdRef.current === requestId
        ) {
          setSummaryError(getErrorMessage(error));
        }
      } finally {
        if (
          (userId === null || currentUserIdRef.current === userId) &&
          summaryRequestIdRef.current === requestId
        ) {
          setSummaryLoading(false);
        }
      }
    },
    [],
  );

  const loadQuickButtons = useCallback(async () => {
    let userId: string | null = null;
    setQuickButtonsLoading(true);
    setQuickButtonsError("");

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();

      const { data, error } = await client
        .from("quick_buttons")
        .select(QUICK_BUTTON_COLUMNS)
        .eq("user_id", userId)
        .order("created_at", { ascending: true });

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      setQuickButtons((data ?? []) as QuickButton[]);
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setQuickButtonsError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setQuickButtonsLoading(false);
      }
    }
  }, []);

  const loadUserSettings = useCallback(async () => {
    let userId: string | null = null;
    setSettingsLoading(true);
    setSettingsError("");

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();

      const { data, error } = await client
        .from("user_settings")
        .select(USER_SETTINGS_COLUMNS)
        .eq("user_id", userId)
        .maybeSingle();

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      let userSettings = data as UserSettings | null;

      if (!userSettings) {
        const { data: createdSettings, error: createError } = await client
          .from("user_settings")
          .insert({ user_id: userId })
          .select(USER_SETTINGS_COLUMNS)
          .single();

        if (createError) {
          throw createError;
        }

        userSettings = createdSettings as UserSettings;
      }

      if (currentUserIdRef.current !== userId) {
        return;
      }

      const nextCategories = normalizeOptions(
        userSettings.categories,
        DEFAULT_CATEGORIES,
      );
      const nextPaymentMethods = normalizeOptions(
        userSettings.payment_methods,
        DEFAULT_PAYMENT_METHODS,
      );
      const nextCategoryIcons = normalizeCategoryIcons(
        userSettings.category_icons,
      );

      setCategories(nextCategories);
      setCategoryIcons(nextCategoryIcons);
      setSettingsDraftCategoryIcons(nextCategoryIcons);
      setPaymentMethods(nextPaymentMethods);
      setCategory((current) =>
        nextCategories.includes(current) ? current : nextCategories[0],
      );
      setPaymentMethod((current) =>
        nextPaymentMethods.includes(current)
          ? current
          : nextPaymentMethods[0],
      );
      setQuickCategory((current) =>
        nextCategories.includes(current) ? current : nextCategories[0],
      );
      setQuickPaymentMethod((current) =>
        nextPaymentMethods.includes(current)
          ? current
          : nextPaymentMethods[0],
      );
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setSettingsError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setSettingsLoading(false);
      }
    }
  }, []);

  const calendarDaySummaries = useMemo(() => {
    const summaries = new Map<string, DaySummary>();

    for (const transaction of calendarTransactions) {
      const numericAmount = parseAmount(transaction.amount);

      if (numericAmount === null) {
        continue;
      }

      const amount = Math.abs(numericAmount);
      const dateKey = normalizeTransactionDate(transaction.date);
      const current = summaries.get(dateKey) ?? { income: 0, expense: 0 };

      if (transaction.type === "income") {
        current.income += amount;
      } else {
        current.expense += amount;
      }

      summaries.set(dateKey, current);
    }

    return summaries;
  }, [calendarTransactions]);

  const calendarTotals = useMemo(
    () =>
      calendarTransactions.reduce(
        (totals, transaction) => {
          const numericAmount = parseAmount(transaction.amount);

          if (numericAmount !== null) {
            const amount = Math.abs(numericAmount);
            totals[transaction.type] += amount;
          }

          return totals;
        },
        { income: 0, expense: 0 },
      ),
    [calendarTransactions],
  );

  const selectedDayTransactions = useMemo(
    () =>
      selectedCalendarDate
        ? calendarTransactions.filter(
            (transaction) =>
              normalizeTransactionDate(transaction.date) ===
              selectedCalendarDate,
          )
        : [],
    [calendarTransactions, selectedCalendarDate],
  );

  const calendarMonthLabel = calendarMonth
    ? `${calendarMonth.getFullYear()}年${calendarMonth.getMonth() + 1}月`
    : "本月";
  const selectedDateLabel = selectedCalendarDate
    ? formatDate(selectedCalendarDate)
    : "";

  useEffect(() => {
    if (!authUser) {
      return;
    }

    const initialFrame = window.requestAnimationFrame(() => {
      setDate((current) => current || getTodayString());
      setCalendarMonth((current) => current ?? getCurrentMonthStart());
      setSummaryMonth((current) => current ?? getCurrentMonthStart());
      void loadUserSettings();
      void loadTransactions();
      void loadQuickButtons();
    });

    return () => {
      window.cancelAnimationFrame(initialFrame);
    };
  }, [
    authUser,
    loadQuickButtons,
    loadTransactions,
    loadUserSettings,
  ]);

  useEffect(() => {
    if (!authUser || !summaryMonth) {
      return;
    }

    const summaryFrame = window.requestAnimationFrame(() => {
      void loadCategorySummary(summaryMode, summaryMonth);
    });

    return () => {
      window.cancelAnimationFrame(summaryFrame);
      summaryRequestIdRef.current += 1;
    };
  }, [
    authUser,
    loadCategorySummary,
    summaryMode,
    summaryMonth,
    summaryRefreshKey,
  ]);

  useEffect(() => {
    if (!isQuickSettingsOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      quickTitleInputRef.current?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsQuickSettingsOpen(false);
        setQuickFormError("");
        setRenamingQuickButtonId(null);
        setQuickButtonLabelDraft("");
        setQuickRenameError("");
        if (editingQuickButtonId !== null) {
          setEditingQuickButtonId(null);
          setQuickTitle("");
          setQuickType("expense");
          setQuickCategory(categories[0] ?? DEFAULT_CATEGORIES[0]);
          setQuickPaymentMethod(
            paymentMethods[0] ?? DEFAULT_PAYMENT_METHODS[0],
          );
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [categories, editingQuickButtonId, isQuickSettingsOpen, paymentMethods]);

  useEffect(() => {
    if (!isSettingsOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      newCategoryInputRef.current?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsSettingsOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSettingsOpen]);

  useEffect(() => {
    if (!editingTransaction) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      editAmountInputRef.current?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isUpdatingTransaction) {
        setEditingTransaction(null);
        setEditError("");
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [editingTransaction, isUpdatingTransaction]);

  function openSettings() {
    setSettingsDraftCategories([...categories]);
    setSettingsDraftCategoryIcons({ ...categoryIcons });
    setSettingsDraftPaymentMethods([...paymentMethods]);
    setNewCategory("");
    setNewCategoryIcon("");
    setNewPaymentMethod("");
    setSettingsFormError("");
    closeQuickSettings();
    setIsSettingsOpen(true);
  }

  function handleAddCategory() {
    const value = newCategory.trim();
    const icon = normalizeCategoryIcon(newCategoryIcon);

    if (!value) {
      setSettingsFormError("请输入分类名称。");
      return;
    }

    if (settingsDraftCategories.length >= 50) {
      setSettingsFormError("分类最多可以添加 50 项。");
      return;
    }

    if (
      settingsDraftCategories.some(
        (item) => item.toLocaleLowerCase("zh-CN") === value.toLocaleLowerCase("zh-CN"),
      )
    ) {
      setSettingsFormError("这个分类已经存在。");
      return;
    }

    setSettingsDraftCategories((current) => [...current, value]);
    setSettingsDraftCategoryIcons((current) => {
      const nextIcons = { ...current };

      if (icon) {
        nextIcons[value] = icon;
      } else {
        delete nextIcons[value];
      }

      return nextIcons;
    });
    setNewCategory("");
    setNewCategoryIcon("");
    setSettingsFormError("");
  }

  function handleCategoryIconChange(categoryName: string, value: string) {
    const icon = normalizeCategoryIcon(value);

    setSettingsDraftCategoryIcons((current) => {
      const nextIcons = { ...current };

      if (icon) {
        nextIcons[categoryName] = icon;
      } else {
        delete nextIcons[categoryName];
      }

      return nextIcons;
    });
    setSettingsFormError("");
  }

  function handleRemoveCategory(value: string) {
    setSettingsDraftCategories((current) =>
      current.filter((item) => item !== value),
    );
    setSettingsFormError("");
  }

  function handleAddPaymentMethod() {
    const value = newPaymentMethod.trim();

    if (!value) {
      setSettingsFormError("请输入支付方式名称。");
      return;
    }

    if (settingsDraftPaymentMethods.length >= 50) {
      setSettingsFormError("支付方式最多可以添加 50 项。");
      return;
    }

    if (
      settingsDraftPaymentMethods.some(
        (item) => item.toLocaleLowerCase("zh-CN") === value.toLocaleLowerCase("zh-CN"),
      )
    ) {
      setSettingsFormError("这个支付方式已经存在。");
      return;
    }

    setSettingsDraftPaymentMethods((current) => [...current, value]);
    setNewPaymentMethod("");
    setSettingsFormError("");
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSavingSettings) {
      return;
    }

    const nextCategories = normalizeOptions(
      settingsDraftCategories,
      DEFAULT_CATEGORIES,
    );
    const nextPaymentMethods = normalizeOptions(
      settingsDraftPaymentMethods,
      DEFAULT_PAYMENT_METHODS,
    );
    const nextCategoryIcons = normalizeCategoryIcons(
      settingsDraftCategoryIcons,
    );

    if (nextCategories.length === 0) {
      setSettingsFormError("至少需要保留一个分类。");
      return;
    }

    if (nextPaymentMethods.length === 0) {
      setSettingsFormError("至少需要保留一种支付方式。");
      return;
    }

    setIsSavingSettings(true);
    setSettingsFormError("");
    setSettingsError("");
    let userId: string | null = null;

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();
      const { data, error } = await client
        .from("user_settings")
        .upsert(
          {
            user_id: userId,
            categories: nextCategories,
            category_icons: nextCategoryIcons,
            payment_methods: nextPaymentMethods,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        )
        .select(USER_SETTINGS_COLUMNS)
        .single();

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      if (!data) {
        throw new Error("保存成功，但没有返回设置数据。");
      }

      const savedSettings = data as UserSettings;
      const savedCategories = normalizeOptions(
        savedSettings.categories,
        DEFAULT_CATEGORIES,
      );
      const savedPaymentMethods = normalizeOptions(
        savedSettings.payment_methods,
        DEFAULT_PAYMENT_METHODS,
      );
      const savedCategoryIcons = normalizeCategoryIcons(
        savedSettings.category_icons,
      );

      setCategories(savedCategories);
      setCategoryIcons(savedCategoryIcons);
      setPaymentMethods(savedPaymentMethods);
      setSettingsDraftCategories(savedCategories);
      setSettingsDraftCategoryIcons(savedCategoryIcons);
      setSettingsDraftPaymentMethods(savedPaymentMethods);
      setCategory((current) =>
        savedCategories.includes(current) ? current : savedCategories[0],
      );
      setPaymentMethod((current) =>
        savedPaymentMethods.includes(current)
          ? current
          : savedPaymentMethods[0],
      );
      setQuickCategory((current) =>
        savedCategories.includes(current) ? current : savedCategories[0],
      );
      setQuickPaymentMethod((current) =>
        savedPaymentMethods.includes(current)
          ? current
          : savedPaymentMethods[0],
      );
      setNotice("分类和支付方式已保存。");
      setIsSettingsOpen(false);
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setSettingsFormError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setIsSavingSettings(false);
      }
    }
  }


  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSaving) {
      return;
    }

    setFormError("");
    setNotice("");

    const validation = validateTransactionForm({ amount, date });

    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    setIsSaving(true);
    let userId: string | null = null;

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();

      const { data, error } = await client
        .from("transactions")
        .insert({
          user_id: userId,
          title: title.trim() || null,
          amount: validation.amount,
          type,
          category,
          payment_method: paymentMethod,
          note: note.trim() || null,
          date: date, // 这里改成了 date
        })
        .select(TRANSACTION_COLUMNS)
        .single();

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      if (!data) {
        throw new Error("保存成功，但没有返回新账目数据。");
      }

      setTransactions((current) =>
        [data as Transaction, ...current]
          .filter(
            (item, index, array) =>
              array.findIndex((candidate) => candidate.id === item.id) === index,
          )
          .slice(0, 10),
      );
      retryCategorySummary();

      if (viewMode === "calendar" && calendarMonth) {
        const { start, end } = getMonthRange(calendarMonth);
        const savedDate = normalizeTransactionDate(date);

        if (savedDate >= start && savedDate < end) {
          void loadCalendarTransactions(calendarMonth);
        }
      }

      setAmount("");
      setTitle("");
      setNote("");
      setNotice("这一笔已经记好了。");
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setFormError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setIsSaving(false);
      }
    }
  }

  function openEditTransaction(transaction: Transaction) {
    setEditingTransaction(transaction);
    setEditTitle(transaction.title ?? "");
    setEditAmount(String(getSafeAbsoluteAmount(transaction.amount)));
    setEditType(transaction.type);
    setEditCategory(transaction.category);
    setEditPaymentMethod(transaction.payment_method);
    setEditNote(transaction.note ?? "");
    setEditDate(normalizeTransactionDate(transaction.date));
    setEditError("");
    setIsUpdatingTransaction(false);
  }

  function closeEditTransaction() {
    if (isUpdatingTransaction) {
      return;
    }

    setEditingTransaction(null);
    setEditError("");
  }

  async function handleUpdateTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isUpdatingTransaction || !editingTransaction) {
      return;
    }

    const validation = validateTransactionForm({
      amount: editAmount,
      date: editDate,
    });

    if (!validation.ok) {
      setEditError(validation.error);
      return;
    }

    const transactionId = editingTransaction.id;
    setIsUpdatingTransaction(true);
    setEditError("");
    let userId: string | null = null;

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();

      const { data, error } = await client
        .from("transactions")
        .update({
          title: editTitle.trim() || null,
          amount: validation.amount,
          type: editType,
          category: editCategory,
          payment_method: editPaymentMethod,
          note: editNote.trim() || null,
          date: editDate,
        })
        .eq("id", transactionId)
        .eq("user_id", userId)
        .select(TRANSACTION_COLUMNS)
        .single();

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      if (!data) {
        throw new Error("保存成功，但没有返回更新后的账目数据。");
      }

      const updatedTransaction = data as Transaction;

      setTransactions((current) =>
        current.map((item) =>
          item.id === transactionId ? updatedTransaction : item,
        ),
      );
      retryCategorySummary();
      setCalendarTransactions((current) =>
        current.map((item) =>
          item.id === transactionId ? updatedTransaction : item,
        ),
      );
      setEditingTransaction(null);
      setNotice("这笔账已经更新。");
      void loadTransactions();

      if (viewMode === "calendar" && calendarMonth) {
        void loadCalendarTransactions(calendarMonth);
      }
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setEditError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setIsUpdatingTransaction(false);
      }
    }
  }

  function applyQuickButton(button: QuickButton) {
    if (
      !categories.includes(button.category) ||
      !paymentMethods.includes(button.payment_method)
    ) {
      setNotice("");
      setFormError(
        "这个快捷按钮使用了已删除的分类或支付方式，请在快捷按钮设置中重新添加。",
      );
      return;
    }

    setTitle(button.title ?? "");
    setType(button.type);
    setCategory(button.category);
    setPaymentMethod(button.payment_method);
    setFormError("");
    setNotice("");

    window.requestAnimationFrame(() => {
      amountInputRef.current?.focus();
    });
  }

  function resetQuickFormToAddMode() {
    setEditingQuickButtonId(null);
    setQuickTitle("");
    setQuickType("expense");
    setQuickCategory(categories[0] ?? DEFAULT_CATEGORIES[0]);
    setQuickPaymentMethod(paymentMethods[0] ?? DEFAULT_PAYMENT_METHODS[0]);
    setQuickFormError("");
  }

  function resetQuickRenameState() {
    setRenamingQuickButtonId(null);
    setQuickButtonLabelDraft("");
    setQuickRenameError("");
  }

  function closeQuickSettings() {
    setIsQuickSettingsOpen(false);
    resetQuickRenameState();
    if (editingQuickButtonId !== null) {
      resetQuickFormToAddMode();
    } else {
      setQuickFormError("");
    }
  }

  function openQuickSettings() {
    setQuickFormError("");
    setEditingQuickButtonId(null);
    resetQuickRenameState();
    setIsSettingsOpen(false);
    setIsQuickSettingsOpen(true);
  }

  function startRenamingQuickButton(button: QuickButton) {
    if (
      isSavingQuickButton ||
      isRenamingQuickButton ||
      deletingQuickButtonId !== null
    ) {
      return;
    }

    setRenamingQuickButtonId(button.id);
    setQuickButtonLabelDraft(button.label);
    setQuickRenameError("");
  }

  function handleCancelQuickButtonRename() {
    if (isRenamingQuickButton) {
      return;
    }

    resetQuickRenameState();
  }

  async function handleRenameQuickButton(
    event: FormEvent<HTMLFormElement>,
    buttonId: string,
  ) {
    event.preventDefault();

    if (isRenamingQuickButton) {
      return;
    }

    const label = quickButtonLabelDraft.trim();

    if (!label) {
      setQuickRenameError("请输入快捷按钮名字。");
      return;
    }

    setIsRenamingQuickButton(true);
    setQuickRenameError("");
    let userId: string | null = null;

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();
      const { data, error } = await client
        .from("quick_buttons")
        .update({ label })
        .eq("id", buttonId)
        .eq("user_id", userId)
        .select(QUICK_BUTTON_COLUMNS)
        .single();

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      if (!data) {
        throw new Error("保存成功，但没有返回快捷按钮数据。");
      }

      setQuickButtons((current) =>
        current.map((button) =>
          button.id === buttonId ? (data as QuickButton) : button,
        ),
      );
      setRenamingQuickButtonId(null);
      setQuickButtonLabelDraft("");
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setQuickRenameError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setIsRenamingQuickButton(false);
      }
    }
  }

  function startEditingQuickButton(button: QuickButton) {
    if (
      isSavingQuickButton ||
      isRenamingQuickButton ||
      deletingQuickButtonId !== null
    ) {
      return;
    }

    resetQuickRenameState();
    setEditingQuickButtonId(button.id);
    setQuickTitle(button.title?.trim() || button.label);
    setQuickType(button.type);
    setQuickCategory(button.category);
    setQuickPaymentMethod(button.payment_method);
    setQuickFormError("");

    window.requestAnimationFrame(() => {
      quickFormRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
      quickTitleInputRef.current?.focus({ preventScroll: true });
    });
  }

  function handleCancelQuickButtonEdit() {
    if (isSavingQuickButton) {
      return;
    }

    resetQuickFormToAddMode();
    quickTitleInputRef.current?.focus();
  }

  async function handleSubmitQuickButton(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSavingQuickButton) {
      return;
    }

    const title = quickTitle.trim();

    if (!title) {
      setQuickFormError("请输入标题。");
      return;
    }

    const editingId = editingQuickButtonId;
    const payload = {
      title,
      category: quickCategory,
      type: quickType,
      payment_method: quickPaymentMethod,
    };

    setIsSavingQuickButton(true);
    setQuickFormError("");
    let userId: string | null = null;

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();

      let savedButton: QuickButton | null = null;
      let saveError: unknown = null;

      if (editingId) {
        const { data, error } = await client
          .from("quick_buttons")
          .update(payload)
          .eq("id", editingId)
          .eq("user_id", userId)
          .select(QUICK_BUTTON_COLUMNS)
          .single();

        savedButton = data as QuickButton | null;
        saveError = error;
      } else {
        const { data, error } = await client
          .from("quick_buttons")
          .insert({
            user_id: userId,
            label: title,
            ...payload,
            created_at: new Date().toISOString(),
          })
          .select(QUICK_BUTTON_COLUMNS)
          .single();

        savedButton = data as QuickButton | null;
        saveError = error;
      }

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (saveError) {
        throw saveError;
      }

      if (!savedButton) {
        throw new Error(
          editingId
            ? "保存成功，但没有返回快捷按钮数据。"
            : "添加成功，但没有返回快捷按钮数据。",
        );
      }

      if (editingId) {
        setQuickButtons((current) =>
          current.map((button) =>
            button.id === editingId ? savedButton : button,
          ),
        );
        resetQuickFormToAddMode();
      } else {
        setQuickButtons((current) => [...current, savedButton]);
        setQuickTitle("");
      }
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setQuickFormError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setIsSavingQuickButton(false);
      }
    }
  }

  async function handleDeleteQuickButton(buttonId: string) {
    if (deletingQuickButtonId) {
      return;
    }

    setDeletingQuickButtonId(buttonId);
    setQuickFormError("");
    setQuickRenameError("");
    let userId: string | null = null;

    try {
      const client = getSupabaseClient();
      userId = await getCurrentUserId();
      const { error } = await client
        .from("quick_buttons")
        .delete()
        .eq("id", buttonId)
        .eq("user_id", userId);

      if (currentUserIdRef.current !== userId) {
        return;
      }

      if (error) {
        throw error;
      }

      setQuickButtons((current) =>
        current.filter((button) => button.id !== buttonId),
      );
      if (editingQuickButtonId === buttonId) {
        resetQuickFormToAddMode();
      }
      if (renamingQuickButtonId === buttonId) {
        resetQuickRenameState();
      }
    } catch (error) {
      if (userId === null || currentUserIdRef.current === userId) {
        setQuickFormError(getErrorMessage(error));
      }
    } finally {
      if (userId === null || currentUserIdRef.current === userId) {
        setDeletingQuickButtonId(null);
      }
    }
  }

  function openCalendarView() {
    if (viewMode === "calendar") {
      return;
    }

    const month = calendarMonth ?? getCurrentMonthStart();

    if (!calendarMonth) {
      setCalendarMonth(month);
    }

    setViewMode("calendar");
    void loadCalendarTransactions(month);
  }

  function handleCalendarMonthChange(nextMonth: Date) {
    setCalendarMonth(nextMonth);
    void loadCalendarTransactions(nextMonth);
  }

  function clearCategorySummaryForReload() {
    summaryRequestIdRef.current += 1;
    setCategorySummaries([]);
    setSummaryLoading(true);
    setSummaryError("");
  }

  function handleSummaryModeChange(nextMode: CategorySummaryMode) {
    if (nextMode === summaryMode) {
      return;
    }

    clearCategorySummaryForReload();
    setSummaryMode(nextMode);
  }

  function handleSummaryMonthChange(nextMonth: Date) {
    clearCategorySummaryForReload();
    setSummaryMonth(nextMonth);
  }

  function retryCategorySummary() {
    clearCategorySummaryForReload();
    setSummaryRefreshKey((current) => current + 1);
  }

  function handleAuthModeChange(nextMode: AuthMode) {
    if (nextMode === authMode || isAuthSubmitting) {
      return;
    }

    setAuthMode(nextMode);
    setAuthPassword("");
    setAuthError("");
    setAuthNotice("");
  }

  function openPasswordResetRequest() {
    setPasswordResetEmail(authEmail.trim());
    setPasswordResetError("");
    setPasswordResetNotice("");
    setIsPasswordResetRequestOpen(true);
  }

  function closePasswordResetRequest() {
    if (isSendingPasswordReset) {
      return;
    }

    setIsPasswordResetRequestOpen(false);
    setPasswordResetError("");
    setPasswordResetNotice("");
  }

  async function handlePasswordResetRequest(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (isSendingPasswordReset) {
      return;
    }

    const email = passwordResetEmail.trim().toLowerCase();

    if (!email) {
      setPasswordResetError("请输入注册邮箱。");
      return;
    }

    setIsSendingPasswordReset(true);
    setPasswordResetError("");
    setPasswordResetNotice("");

    try {
      const client = getSupabaseClient();
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/`,
      });

      if (error) {
        throw error;
      }

      setAuthEmail(email);
      setPasswordResetEmail(email);
      setPasswordResetNotice(
        "如果这个邮箱已注册，重置邮件已经发送。请检查收件箱和垃圾邮件，并在当前设备上打开邮件里的链接。",
      );
    } catch (error) {
      setPasswordResetError(getPasswordEmailErrorMessage(error));
    } finally {
      setIsSendingPasswordReset(false);
    }
  }

  async function handlePasswordUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isUpdatingPassword || isCancellingPasswordRecovery) {
      return;
    }

    if (recoveryPassword.length < 6) {
      setPasswordUpdateError("新密码至少需要 6 位。");
      return;
    }

    if (recoveryPassword !== recoveryPasswordConfirm) {
      setPasswordUpdateError("两次输入的密码不一致，请重新确认。");
      return;
    }

    setIsUpdatingPassword(true);
    setPasswordUpdateError("");

    try {
      const client = getSupabaseClient();
      const { error } = await client.auth.updateUser({
        password: recoveryPassword,
      });

      if (error) {
        throw error;
      }

      setRecoveryPassword("");
      setRecoveryPasswordConfirm("");
      setPasswordRecoveryEmail("");
      setIsPasswordRecoveryOpen(false);
      setNotice("密码已更新，你已重新登录。");
    } catch (error) {
      setPasswordUpdateError(getPasswordUpdateErrorMessage(error));
    } finally {
      setIsUpdatingPassword(false);
    }
  }

  async function handleCancelPasswordRecovery() {
    if (isUpdatingPassword || isCancellingPasswordRecovery) {
      return;
    }

    setIsCancellingPasswordRecovery(true);
    setPasswordUpdateError("");

    try {
      const client = getSupabaseClient();
      const { error } = await client.auth.signOut();

      if (error) {
        throw error;
      }

      currentUserIdRef.current = null;
      setAuthUser(null);
      resetLedgerState();
      setAuthPassword("");
      setAuthNotice("已取消密码重置。你可以重新登录，或再次使用找回密码。");
      setIsPasswordRecoveryOpen(false);
    } catch (error) {
      setPasswordUpdateError(
        `退出密码重置失败：${getErrorMessage(error)}`,
      );
    } finally {
      setIsCancellingPasswordRecovery(false);
    }
  }

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isAuthSubmitting) {
      return;
    }

    const email = authEmail.trim().toLowerCase();

    if (!email) {
      setAuthError("请输入邮箱。");
      return;
    }

    if (!authPassword) {
      setAuthError("请输入密码。");
      return;
    }

    if (authMode === "signup" && authPassword.length < 6) {
      setAuthError("密码至少需要 6 位。");
      return;
    }

    setIsAuthSubmitting(true);
    setAuthError("");
    setAuthNotice("");

    try {
      const client = getSupabaseClient();

      if (authMode === "signup") {
        const { data, error } = await client.auth.signUp({
          email,
          password: authPassword,
          options: {
            emailRedirectTo: window.location.origin,
          },
        });

        if (error) {
          throw error;
        }

        if (data.session?.user) {
          currentUserIdRef.current = data.session.user.id;
          resetLedgerState();
          setAuthUser(data.session.user);
          setAuthPassword("");
        } else {
          setAuthMode("login");
          setAuthPassword("");
          setAuthNotice(
            "注册请求已提交。请打开邮箱完成验证，然后回到这里登录。如果没有收到邮件，请检查垃圾邮件，或确认这个邮箱是否已经注册。",
          );
        }
      } else {
        const { data, error } = await client.auth.signInWithPassword({
          email,
          password: authPassword,
        });

        if (error) {
          throw error;
        }

        if (!data.session || !data.user) {
          throw new Error("登录成功，但没有获取到有效会话。");
        }

        currentUserIdRef.current = data.user.id;
        resetLedgerState();
        setAuthUser(data.user);
        setAuthPassword("");
      }
    } catch (error) {
      setAuthError(getAuthErrorMessage(error, authMode));
    } finally {
      setIsAuthSubmitting(false);
    }
  }

  async function handleSignOut() {
    if (isSigningOut) {
      return;
    }

    setIsSigningOut(true);
    setAccountError("");

    try {
      const client = getSupabaseClient();
      const { error } = await client.auth.signOut();

      if (error) {
        throw error;
      }

      currentUserIdRef.current = null;
      setAuthUser(null);
      resetLedgerState();
      setAuthPassword("");
      setAuthNotice("");
    } catch (error) {
      setAccountError(`退出登录失败：${getErrorMessage(error)}`);
    } finally {
      setIsSigningOut(false);
    }
  }

  const passwordResetRequestDialog = isPasswordResetRequestOpen ? (
    <PasswordResetRequestDialog
      email={passwordResetEmail}
      error={passwordResetError}
      notice={passwordResetNotice}
      isSubmitting={isSendingPasswordReset}
      onEmailChange={(value) => {
        setPasswordResetEmail(value);
        setPasswordResetError("");
        setPasswordResetNotice("");
      }}
      onClose={closePasswordResetRequest}
      onSubmit={handlePasswordResetRequest}
    />
  ) : null;

  const passwordRecoveryDialog = isPasswordRecoveryOpen ? (
    <PasswordRecoveryDialog
      email={passwordRecoveryEmail}
      password={recoveryPassword}
      confirmPassword={recoveryPasswordConfirm}
      error={passwordUpdateError}
      isSubmitting={isUpdatingPassword}
      isCancelling={isCancellingPasswordRecovery}
      onPasswordChange={(value) => {
        setRecoveryPassword(value);
        setPasswordUpdateError("");
      }}
      onConfirmPasswordChange={(value) => {
        setRecoveryPasswordConfirm(value);
        setPasswordUpdateError("");
      }}
      onCancel={() => void handleCancelPasswordRecovery()}
      onSubmit={handlePasswordUpdate}
    />
  ) : null;

  if (authLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 text-slate-900">
        <div role="status" className="flex items-center gap-3 text-sm text-slate-500">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600" />
          正在确认登录状态…
        </div>
      </main>
    );
  }

  if (!authUser) {
    return (
      <>
        <AuthScreen
          mode={authMode}
          email={authEmail}
          password={authPassword}
          error={authError}
          notice={authNotice}
          isSubmitting={isAuthSubmitting}
          onModeChange={handleAuthModeChange}
          onEmailChange={setAuthEmail}
          onPasswordChange={setAuthPassword}
          onForgotPassword={openPasswordResetRequest}
          onSubmit={handleAuthSubmit}
        />
        {passwordResetRequestDialog}
        {passwordRecoveryDialog}
      </>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto min-h-screen max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <header className="mb-8 flex items-end justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              <span className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
                Personal Ledger
              </span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
              我的账本
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              记录每一笔收支，让钱花得更清楚。
            </p>
            <p
              className="mt-1 max-w-72 truncate text-xs text-slate-400"
              title={authUser.email ?? "已登录账号"}
            >
              已登录：{authUser.email ?? "邮箱账号"}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div className="hidden rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-500 shadow-sm sm:block">
              {viewMode === "list" ? "最近 10 笔" : "按月查看"}
            </div>
            <button
              type="button"
              onClick={openSettings}
              disabled={settingsLoading}
              aria-label="设置分类和支付方式"
              title="设置分类和支付方式"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/10 disabled:cursor-wait disabled:opacity-60"
            >
              {settingsLoading ? (
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600"
                />
              ) : (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-5 w-5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 7h16M4 17h16M8 4v6M16 14v6"
                  />
                  <circle cx="8" cy="7" r="2" />
                  <circle cx="16" cy="17" r="2" />
                </svg>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={isSigningOut}
              aria-label="退出登录"
              title="退出登录"
              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-500 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus:outline-none focus:ring-4 focus:ring-rose-500/10 disabled:cursor-wait disabled:opacity-60"
            >
              {isSigningOut ? (
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-rose-500"
                />
              ) : (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-5 w-5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15 16.5V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v2.5M10 12h10m0 0-3-3m3 3-3 3"
                  />
                </svg>
              )}
              <span className="hidden sm:inline">
                {isSigningOut ? "退出中" : "退出"}
              </span>
            </button>
          </div>
        </header>

        {accountError ? (
          <div
            role="alert"
            className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            <span>{accountError}</span>
            <button
              type="button"
              onClick={() => setAccountError("")}
              className="shrink-0 font-semibold hover:text-rose-900"
            >
              关闭
            </button>
          </div>
        ) : null}

        <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_20px_60px_-35px_rgba(15,23,42,0.35)]">
          <div className="border-b border-slate-100 px-6 py-5 sm:px-8">
            <h2 className="text-lg font-semibold text-slate-950">记一笔</h2>
            <p className="mt-1 text-sm text-slate-500">
              填写金额和分类，几秒钟即可完成。
            </p>
          </div>

          {settingsError ? (
            <div className="flex items-center justify-between gap-3 border-b border-amber-100 bg-amber-50 px-6 py-3 text-xs text-amber-800 sm:px-8">
              <span>分类设置读取失败，当前暂时使用默认选项：{settingsError}</span>
              <button
                type="button"
                onClick={() => void loadUserSettings()}
                disabled={settingsLoading}
                className="shrink-0 font-semibold hover:text-amber-950 disabled:opacity-50"
              >
                重试
              </button>
            </div>
          ) : null}

          <div className="border-b border-slate-100 px-6 py-4 sm:px-8">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                {quickButtonsLoading ? (
                  <span className="text-xs text-slate-400">
                    加载快捷按钮…
                  </span>
                ) : quickButtons.length > 0 ? (
                  <div className="overflow-x-auto pb-1 [scrollbar-width:none]">
                    <div className="flex w-max gap-2">
                      {quickButtons.map((button) => (
                        <button
                          key={button.id}
                          type="button"
                          onClick={() => applyQuickButton(button)}
                          title={`${button.label} · ${formatCategoryLabel(button.category, categoryIcons)} · ${button.payment_method}`}
                          className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
                        >
                          <span
                            aria-hidden="true"
                            className="text-base leading-none"
                          >
                            {getCategoryIcon(button.category, categoryIcons)}
                          </span>
                          {button.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <button
                type="button"
                onClick={openQuickSettings}
                aria-label="设置快捷按钮"
                title="设置快捷按钮"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/10"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-5 w-5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.164.984c.066.396.363.71.747.837.384.128.803.059 1.111-.183l.78-.615a1.125 1.125 0 0 1 1.483.092l1.834 1.833c.393.393.43 1.019.092 1.484l-.615.78c-.242.308-.31.727-.183 1.111.127.384.441.681.837.747l.984.164c.542.09.94.56.94 1.11v2.593c0 .55-.398 1.02-.94 1.11l-.984.164c-.396.066-.71.363-.837.747-.128.384-.059.803.183 1.111l.615.78c.338.465.301 1.091-.092 1.484l-1.833 1.834a1.125 1.125 0 0 1-1.484.092l-.78-.615c-.308-.242-.727-.31-1.111-.183-.384.127-.681.441-.747.837l-.164.984c-.09.542-.56.94-1.11.94h-2.593c-.55 0-1.02-.398-1.11-.94l-.164-.984c-.066-.396-.363-.71-.747-.837-.384-.128-.803-.059-1.111.183l-.78.615A1.125 1.125 0 0 1 6.008 20.5l-1.834-1.834a1.125 1.125 0 0 1-.092-1.483l.615-.78c.242-.309.31-.728.183-1.112a1.126 1.126 0 0 0-.837-.747l-.984-.164c-.542-.09-.94-.56-.94-1.11v-2.593c0-.55.398-1.02.94-1.11l.984-.164c.396-.066.71-.363.837-.747.128-.384.059-.803-.183-1.111l-.615-.78c-.338-.465-.301-1.091.092-1.484L6.008 3.46a1.125 1.125 0 0 1 1.483-.092l.78.615c.308.242.727.31 1.111.183.384-.127.681-.441.747-.837l.164-.984Z"
                  />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </button>
            </div>

            {quickButtonsError ? (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                <span>{quickButtonsError}</span>
                <button
                  type="button"
                  onClick={() => void loadQuickButtons()}
                  disabled={quickButtonsLoading}
                  className="shrink-0 font-semibold hover:text-rose-900 disabled:opacity-50"
                >
                  重试
                </button>
              </div>
            ) : null}
          </div>

          <TransactionForm
            title={title}
            amount={amount}
            type={type}
            category={category}
            paymentMethod={paymentMethod}
            note={note}
            date={date}
            categories={categories}
            categoryIcons={categoryIcons}
            paymentMethods={paymentMethods}
            isSubmitting={isSaving}
            error={formError}
            notice={notice}
            submitLabel="保存这笔账"
            submittingLabel="正在保存…"
            formClassName="space-y-5 p-6 sm:p-8"
            amountInputRef={amountInputRef}
            onTitleChange={setTitle}
            onAmountChange={setAmount}
            onTypeChange={setType}
            onCategoryChange={setCategory}
            onPaymentMethodChange={setPaymentMethod}
            onNoteChange={setNote}
            onDateChange={setDate}
            onSubmit={handleSubmit}
          />
        </section>

        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">账目视图</h2>
              <p className="mt-1 text-sm text-slate-500">
                {viewMode === "list"
                  ? "按记录时间倒序排列"
                  : "按月查看每天的收入与支出"}
              </p>
            </div>

            {viewMode === "list" ? (
              <button
                type="button"
                onClick={() => void loadTransactions()}
                disabled={isLoading}
                className="rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 shadow-sm transition hover:border-slate-300 hover:text-slate-900 disabled:opacity-50"
              >
                {isLoading ? "刷新中…" : "刷新"}
              </button>
            ) : (
              <span className="shrink-0 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-500 shadow-sm">
                {calendarLoading ? "加载中…" : calendarMonthLabel}
              </span>
            )}
          </div>

          <div
            role="tablist"
            aria-label="账目视图切换"
            className="mb-4 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          >
            <button
              type="button"
              role="tab"
              id="ledger-list-tab"
              aria-selected={viewMode === "list"}
              aria-controls="ledger-list-panel"
              onClick={() => setViewMode("list")}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                viewMode === "list"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              列表视图
            </button>
            <button
              type="button"
              role="tab"
              id="ledger-calendar-tab"
              aria-selected={viewMode === "calendar"}
              aria-controls="ledger-calendar-panel"
              onClick={openCalendarView}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                viewMode === "calendar"
                  ? "bg-slate-900 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              月历视图
            </button>
          </div>

          {viewMode === "list" ? (
            <div
              role="tabpanel"
              id="ledger-list-panel"
              aria-labelledby="ledger-list-tab"
              className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_20px_60px_-40px_rgba(15,23,42,0.28)]"
            >
              {isLoading && transactions.length === 0 ? (
                <div className="space-y-4 p-6">
                  {[0, 1, 2].map((item) => (
                    <div
                      key={item}
                      className="flex animate-pulse items-center gap-4"
                    >
                      <div className="h-11 w-11 rounded-2xl bg-slate-100" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-24 rounded bg-slate-100" />
                        <div className="h-3 w-40 rounded bg-slate-100" />
                      </div>
                      <div className="h-4 w-20 rounded bg-slate-100" />
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="px-6 py-12 text-center">
                  <p className="text-sm text-rose-600">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadTransactions()}
                    className="mt-4 text-sm font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    重新加载
                  </button>
                </div>
              ) : transactions.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl">
                    🧾
                  </div>
                  <p className="mt-4 font-medium text-slate-800">还没有账目</p>
                  <p className="mt-1 text-sm text-slate-500">
                    记下第一笔，开始管理你的收支。
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {transactions.map((transaction) => (
                    <TransactionRow
                      key={transaction.id}
                      transaction={transaction}
                      categoryIcons={categoryIcons}
                      onEdit={openEditTransaction}
                    />
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div
              role="tabpanel"
              id="ledger-calendar-panel"
              aria-labelledby="ledger-calendar-tab"
              className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_20px_60px_-40px_rgba(15,23,42,0.28)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3 text-xs sm:px-6">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span className="text-slate-500">
                    {calendarMonthLabel}支出{" "}
                    <strong className="ml-1 text-rose-600 tabular-nums">
                      -{formatCompactAmount(calendarTotals.expense)}
                    </strong>
                  </span>
                  <span className="text-slate-500">
                    {calendarMonthLabel}收入{" "}
                    <strong className="ml-1 text-emerald-600 tabular-nums">
                      +{formatCompactAmount(calendarTotals.income)}
                    </strong>
                  </span>
                </div>
                <span className="text-slate-400">仅查询当前显示月份</span>
              </div>

              {calendarLoadError ? (
                <div className="flex items-center justify-between gap-3 border-b border-rose-100 bg-rose-50 px-4 py-3 text-xs text-rose-700 sm:px-6">
                  <span>{calendarLoadError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (calendarMonth) {
                        void loadCalendarTransactions(calendarMonth);
                      }
                    }}
                    disabled={calendarLoading}
                    className="shrink-0 font-semibold hover:text-rose-900 disabled:opacity-50"
                  >
                    重试
                  </button>
                </div>
              ) : null}

              <div className="md:hidden">
                <div className="relative p-2 sm:p-4">
                {calendarMonth ? (
                  <Calendar
                    className="ledger-calendar"
                    locale="zh-CN"
                    calendarType="iso8601"
                    minDetail="month"
                    maxDetail="month"
                    activeStartDate={calendarMonth}
                    value={selectedCalendarDate}
                    showNeighboringMonth={false}
                    showFixedNumberOfWeeks
                    nextLabel="›"
                    next2Label={null}
                    prevLabel="‹"
                    prev2Label={null}
                    navigationAriaLabel="月份导航"
                    nextAriaLabel="下个月"
                    prevAriaLabel="上个月"
                    formatDay={(_locale, date) => String(date.getDate())}
                    formatMonthYear={(_locale, date) =>
                      `${date.getFullYear()}年${date.getMonth() + 1}月`
                    }
                    formatShortWeekday={(_locale, date) =>
                      ["日", "一", "二", "三", "四", "五", "六"][
                        date.getDay()
                      ]
                    }
                    onChange={(value) => {
                      if (value instanceof Date) {
                        setSelectedCalendarDate(toDateKey(value));
                      }
                    }}
                    onActiveStartDateChange={({
                      activeStartDate,
                      view,
                    }) => {
                      if (view !== "month" || !activeStartDate) {
                        return;
                      }

                      const nextMonth = new Date(
                        activeStartDate.getFullYear(),
                        activeStartDate.getMonth(),
                        1,
                      );

                      if (
                        calendarMonth.getFullYear() ===
                          nextMonth.getFullYear() &&
                        calendarMonth.getMonth() === nextMonth.getMonth()
                      ) {
                        return;
                      }

                      setCalendarMonth(nextMonth);
                      void loadCalendarTransactions(nextMonth);
                    }}
                    tileContent={({ date, view }) => {
                      if (view !== "month") {
                        return null;
                      }

                      const dateKey = toDateKey(date);
                      const summary = calendarDaySummaries.get(dateKey);
                      const isToday = dateKey === getTodayString();
                      const isSelected = dateKey === selectedCalendarDate;
                      const hasAmounts =
                        (summary?.income ?? 0) > 0 ||
                        (summary?.expense ?? 0) > 0;

                      if (!isToday && !hasAmounts) {
                        return null;
                      }

                      return (
                        <div className="relative mt-1 flex min-h-8 w-full flex-1 flex-col items-center gap-0.5 leading-none">
                          {isToday ? (
                            <span
                              aria-hidden="true"
                              className={`absolute right-1 top-0 h-1.5 w-1.5 rounded-full ring-2 ${
                                isSelected
                                  ? "bg-white ring-emerald-600"
                                  : "bg-emerald-500 ring-emerald-50"
                              }`}
                            />
                          ) : null}
                          {summary && summary.expense > 0 ? (
                            <span
                              className={`text-[10px] font-semibold tabular-nums sm:text-[11px] ${
                                isSelected
                                  ? "text-white"
                                  : "text-rose-500"
                              }`}
                            >
                              -{formatCompactAmount(summary.expense)}
                            </span>
                          ) : null}
                          {summary && summary.income > 0 ? (
                            <span
                              className={`text-[10px] font-semibold tabular-nums sm:text-[11px] ${
                                isSelected
                                  ? "text-white"
                                  : "text-emerald-500"
                              }`}
                            >
                              +{formatCompactAmount(summary.income)}
                            </span>
                          ) : null}
                        </div>
                      );
                    }}
                  />
                ) : (
                  <div className="flex h-80 items-center justify-center text-sm text-slate-400">
                    正在准备月历…
                  </div>
                )}

                {calendarLoading ? (
                  <div
                    role="status"
                    className="pointer-events-none absolute inset-x-2 top-4 flex justify-center sm:inset-x-5"
                  >
                    <span className="flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-500 shadow-sm backdrop-blur">
                      <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600" />
                      正在加载{calendarMonthLabel}账目…
                    </span>
                  </div>
                ) : null}
                </div>

                <div className="border-t border-slate-100 bg-slate-50/60 p-4 sm:p-6">
                {!selectedCalendarDate ? (
                  <div className="py-5 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      点击日期的流水金额查看当天明细
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      每天的收入与支出汇总会显示在日历格内
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {selectedDateLabel}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          当日流水明细
                        </p>
                      </div>
                      <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">
                        {selectedDayTransactions.length} 笔
                      </span>
                    </div>

                    {selectedDayTransactions.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center">
                        <p className="text-sm font-medium text-slate-700">
                          这天没有流水
                        </p>
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                        <ul className="divide-y divide-slate-100">
                          {selectedDayTransactions.map((transaction) => (
                            <TransactionRow
                              key={transaction.id}
                              transaction={transaction}
                              categoryIcons={categoryIcons}
                              onEdit={openEditTransaction}
                            />
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
                </div>
              </div>

              {calendarMonth ? (
                <DesktopMonthCalendar
                  month={calendarMonth}
                  transactions={calendarTransactions}
                  daySummaries={calendarDaySummaries}
                  getCategoryIcon={(category) =>
                    getCategoryIcon(category, categoryIcons)
                  }
                  isLoading={calendarLoading}
                  onMonthChange={handleCalendarMonthChange}
                  onEdit={openEditTransaction}
                />
              ) : (
                <div className="hidden h-80 items-center justify-center text-sm text-slate-400 md:flex">
                  正在准备月历…
                </div>
              )}
            </div>
          )}
        </section>

        <CategorySummarySection
          mode={summaryMode}
          month={summaryMonth}
          summaries={categorySummaries}
          isLoading={summaryLoading}
          error={summaryError}
          getCategoryIcon={(category) =>
            getCategoryIcon(category, categoryIcons)
          }
          onModeChange={handleSummaryModeChange}
          onMonthChange={handleSummaryMonthChange}
          onRetry={retryCategorySummary}
        />
      </div>

      {isSettingsOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSavingSettings) {
              setIsSettingsOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/60 bg-white shadow-[0_30px_100px_-30px_rgba(15,23,42,0.55)]"
          >
            <form onSubmit={handleSaveSettings}>
              <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white/95 px-5 py-5 backdrop-blur sm:px-6">
                <div>
                  <h2
                    id="settings-title"
                    className="text-lg font-semibold text-slate-950"
                  >
                    分类和支付方式
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    自定义记账表单和快捷按钮中可选择的选项。
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(false)}
                  disabled={isSavingSettings}
                  aria-label="关闭设置"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl leading-none text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 focus:outline-none focus:ring-4 focus:ring-slate-500/10 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  ×
                </button>
              </div>

              <div className="space-y-4 p-5 sm:p-6">
                <CategoryEditor
                  id="new-category"
                  values={settingsDraftCategories}
                  icons={settingsDraftCategoryIcons}
                  inputValue={newCategory}
                  inputIconValue={newCategoryIcon}
                  inputRef={newCategoryInputRef}
                  onInputChange={setNewCategory}
                  onInputIconChange={setNewCategoryIcon}
                  onIconChange={handleCategoryIconChange}
                  onAdd={handleAddCategory}
                  onRemove={handleRemoveCategory}
                />

                <OptionsEditor
                  id="new-payment-method"
                  title="支付方式"
                  description="例如信用卡、现金、某张银行卡。"
                  placeholder="输入新支付方式"
                  values={settingsDraftPaymentMethods}
                  inputValue={newPaymentMethod}
                  onInputChange={setNewPaymentMethod}
                  onAdd={handleAddPaymentMethod}
                  onRemove={(value) => {
                    setSettingsDraftPaymentMethods((current) =>
                      current.filter((item) => item !== value),
                    );
                    setSettingsFormError("");
                  }}
                />
              </div>

              <div className="sticky bottom-0 border-t border-slate-100 bg-white/95 px-5 py-4 backdrop-blur sm:px-6">
                {settingsFormError ? (
                  <p
                    role="alert"
                    className="mb-3 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
                  >
                    {settingsFormError}
                  </p>
                ) : null}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(false)}
                    disabled={isSavingSettings}
                    className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingSettings}
                    className="flex h-10 min-w-28 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSavingSettings ? (
                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                        保存中…
                      </>
                    ) : (
                      "保存设置"
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {isQuickSettingsOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeQuickSettings();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="quick-settings-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/60 bg-white shadow-[0_30px_100px_-30px_rgba(15,23,42,0.55)]"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white/95 px-5 py-5 backdrop-blur sm:px-6">
              <div>
                <div className="flex items-center gap-2">
                  <h2
                    id="quick-settings-title"
                    className="text-lg font-semibold text-slate-950"
                  >
                    快捷按钮设置
                  </h2>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">
                    {quickButtons.length} 个
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-500">
                  保存常用的收支组合，记账时一键填充。
                </p>
              </div>

              <button
                type="button"
                onClick={closeQuickSettings}
                aria-label="关闭快捷按钮设置"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl leading-none text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 focus:outline-none focus:ring-4 focus:ring-slate-500/10"
              >
                ×
              </button>
            </div>

            <div className="space-y-6 p-5 sm:p-6">
              <section>
                <h3 className="text-sm font-semibold text-slate-900">
                  现有快捷按钮
                </h3>

                {quickButtonsLoading ? (
                  <div className="mt-3 space-y-2">
                    {[0, 1].map((item) => (
                      <div
                        key={item}
                        className="h-16 animate-pulse rounded-2xl bg-slate-100"
                      />
                    ))}
                  </div>
                ) : quickButtons.length === 0 ? (
                  <div className="mt-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      还没有快捷按钮
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      在下方添加一个常用组合。
                    </p>
                  </div>
                ) : (
                  <>
                    <ul className="mt-3 space-y-2">
                      {quickButtons.map((button) => (
                        <li
                          key={button.id}
                          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-lg">
                            {getCategoryIcon(button.category, categoryIcons)}
                          </div>

                          <div className="min-w-0 flex-1">
                            {renamingQuickButtonId === button.id ? (
                              <form
                                onSubmit={(event) =>
                                  void handleRenameQuickButton(
                                    event,
                                    button.id,
                                  )
                                }
                                className="flex items-center gap-1.5"
                              >
                                <input
                                  autoFocus
                                  type="text"
                                  maxLength={30}
                                  value={quickButtonLabelDraft}
                                  onChange={(event) =>
                                    setQuickButtonLabelDraft(event.target.value)
                                  }
                                  onKeyDown={(event) => {
                                    if (event.key === "Escape") {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      handleCancelQuickButtonRename();
                                    }
                                  }}
                                  aria-label="快捷按钮名字"
                                  aria-invalid={Boolean(quickRenameError)}
                                  className="min-w-0 flex-1 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-sm font-semibold text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                                />
                                <button
                                  type="submit"
                                  disabled={isRenamingQuickButton}
                                  className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  {isRenamingQuickButton
                                    ? "保存中…"
                                    : "保存"}
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCancelQuickButtonRename}
                                  disabled={isRenamingQuickButton}
                                  className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  取消
                                </button>
                              </form>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  startRenamingQuickButton(button)
                                }
                                disabled={
                                  isSavingQuickButton ||
                                  isRenamingQuickButton ||
                                  deletingQuickButtonId !== null
                                }
                                title="点击修改按钮名字"
                                className="block max-w-full truncate text-left text-sm font-semibold text-slate-900 transition hover:text-emerald-700 hover:underline disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {button.label}
                              </button>
                            )}
                            <p className="mt-1 truncate text-xs text-slate-500">
                              {button.type === "income" ? "收入" : "支出"} ·{" "}
                              {formatCategoryLabel(
                                button.category,
                                categoryIcons,
                              )}{" "}
                              · {button.payment_method}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEditingQuickButton(button)}
                              disabled={
                                isSavingQuickButton ||
                                isRenamingQuickButton ||
                                renamingQuickButtonId !== null ||
                                deletingQuickButtonId !== null
                              }
                              aria-label={`编辑快捷按钮：${button.label}`}
                              className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              编辑
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void handleDeleteQuickButton(button.id)
                              }
                              disabled={
                                deletingQuickButtonId !== null ||
                                isRenamingQuickButton
                              }
                              className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {deletingQuickButtonId === button.id
                                ? "删除中…"
                                : "删除"}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    {quickRenameError ? (
                      <p
                        role="alert"
                        className="mt-3 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
                      >
                        {quickRenameError}
                      </p>
                    ) : null}
                  </>
                )}
              </section>

              <form
                ref={quickFormRef}
                onSubmit={handleSubmitQuickButton}
                className="rounded-2xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    {editingQuickButtonId
                      ? "编辑快捷按钮"
                      : "添加快捷按钮"}
                  </h3>
                  <span className="text-xs text-slate-400">
                    {editingQuickButtonId
                      ? "修改后保存即可"
                      : "一次填好常用项"}
                  </span>
                </div>

                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="quick-title"
                      className="text-sm font-medium text-slate-700"
                    >
                      标题
                    </label>
                    <span className="text-xs text-slate-400">
                      {editingQuickButtonId
                        ? "按钮名字可在上方点击修改"
                        : "同时作为按钮名字"}
                    </span>
                  </div>
                  <input
                    ref={quickTitleInputRef}
                    id="quick-title"
                    name="quick_title"
                    type="text"
                    maxLength={30}
                    required
                    value={quickTitle}
                    onChange={(event) => setQuickTitle(event.target.value)}
                    placeholder="例如：周末聚餐"
                    className={inputClass}
                  />
                </div>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="quick-type"
                      className="text-sm font-medium text-slate-700"
                    >
                      收支类型
                    </label>
                    <select
                      id="quick-type"
                      name="quick_type"
                      value={quickType}
                      onChange={(event) =>
                        setQuickType(event.target.value as TransactionType)
                      }
                      className={inputClass}
                    >
                      <option value="expense">支出</option>
                      <option value="income">收入</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="quick-category"
                      className="text-sm font-medium text-slate-700"
                    >
                      分类
                    </label>
                    <select
                      id="quick-category"
                      name="quick_category"
                      value={quickCategory}
                      onChange={(event) => setQuickCategory(event.target.value)}
                      className={inputClass}
                    >
                      {quickCategoryOptions.map((item) => (
                        <option key={item} value={item}>
                          {formatCategoryLabel(item, categoryIcons)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="quick-payment-method"
                      className="text-sm font-medium text-slate-700"
                    >
                      支付方式
                    </label>
                    <select
                      id="quick-payment-method"
                      name="quick_payment_method"
                      value={quickPaymentMethod}
                      onChange={(event) =>
                        setQuickPaymentMethod(event.target.value)
                      }
                      className={inputClass}
                    >
                      {quickPaymentMethodOptions.map((item) => (
                        <option key={item} value={item}>
                          {item}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {quickFormError ? (
                  <p
                    role="alert"
                    className="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2.5 text-xs text-rose-700"
                  >
                    {quickFormError}
                  </p>
                ) : null}

                <div className="mt-4 flex gap-2">
                  {editingQuickButtonId ? (
                    <button
                      type="button"
                      onClick={handleCancelQuickButtonEdit}
                      disabled={isSavingQuickButton}
                      className="h-11 shrink-0 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      取消
                    </button>
                  ) : null}
                  <button
                    type="submit"
                    disabled={isSavingQuickButton}
                    className="flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSavingQuickButton ? (
                      <>
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                        {editingQuickButtonId ? "正在保存…" : "正在添加…"}
                      </>
                    ) : editingQuickButtonId ? (
                      "保存修改"
                    ) : (
                      "添加"
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}

      {editingTransaction ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeEditTransaction();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-transaction-title"
            aria-busy={isUpdatingTransaction}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/60 bg-white shadow-[0_30px_100px_-30px_rgba(15,23,42,0.55)]"
          >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white/95 px-5 py-5 backdrop-blur sm:px-6">
              <div>
                <h2
                  id="edit-transaction-title"
                  className="text-lg font-semibold text-slate-950"
                >
                  编辑交易
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  修改后会更新原记录，不会新增一笔账。
                </p>
              </div>

              <button
                type="button"
                onClick={closeEditTransaction}
                disabled={isUpdatingTransaction}
                aria-label="关闭编辑交易弹窗"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl leading-none text-slate-500 transition hover:bg-slate-200 hover:text-slate-800 focus:outline-none focus:ring-4 focus:ring-slate-500/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                ×
              </button>
            </div>

            <TransactionForm
              idPrefix="edit-transaction"
              title={editTitle}
              amount={editAmount}
              type={editType}
              category={editCategory}
              paymentMethod={editPaymentMethod}
              note={editNote}
              date={editDate}
              categories={editCategoryOptions}
              categoryIcons={categoryIcons}
              paymentMethods={editPaymentMethodOptions}
              isSubmitting={isUpdatingTransaction}
              error={editError}
              submitLabel="保存修改"
              submittingLabel="正在保存…"
              formClassName="space-y-5 p-5 sm:p-6"
              amountInputRef={editAmountInputRef}
              onTitleChange={setEditTitle}
              onAmountChange={setEditAmount}
              onTypeChange={setEditType}
              onCategoryChange={setEditCategory}
              onPaymentMethodChange={setEditPaymentMethod}
              onNoteChange={setEditNote}
              onDateChange={setEditDate}
              onSubmit={handleUpdateTransaction}
              onCancel={closeEditTransaction}
            />
          </div>
        </div>
      ) : null}

      {passwordResetRequestDialog}
      {passwordRecoveryDialog}
    </main>
  );
}
