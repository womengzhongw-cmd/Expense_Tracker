export type TransactionType = "income" | "expense";

export type CategoryIcons = Record<string, string>;

export type DaySummary = {
  income: number;
  expense: number;
};

export type Transaction = {
  id: string;
  user_id: string;
  amount: number | string;
  type: TransactionType;
  category: string;
  payment_method: string;
  note: string | null;
  date: string;
  created_at: string;
};
