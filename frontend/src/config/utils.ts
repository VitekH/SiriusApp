import type {
  BankAccount,
  Transaction,
  DocumentType,
  GrantMeasure,
} from "./types";

export function formatDateToISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatISOToDate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatISOToCzech(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day}.${month}.${year}`;
}

export function selectContent(element: HTMLElement) {
  const selection = window.getSelection();
  const range = document.createRange();

  range.selectNodeContents(element);
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function pennyToCrown(amount: number): string {
  const value = String(amount);
  if (!/^-?\d+$/.test(value)) return "0,00";

  const negative = amount < 0 ? "-" : "";
  const absolute = Math.abs(amount);
  return `${negative}${Math.floor(absolute / 100)},${String(absolute % 100).padStart(2, "0")}`;
}

export function crownToPenny(amount: string): number {
  if (!/^-?\d+([,.]\d{1,2})?$/.test(amount)) return 0;

  return Math.round(Number(amount.replace(",", ".")) * 100);
}

export async function fetchTransactions(
  limit: number = 5,
  offset: number = 0,
  grant_funded: boolean | null,
  only_treasury: boolean | null,
) {
  try {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (grant_funded !== null) {
      params.set("grant_funded", String(grant_funded));
    }
    if (only_treasury !== null) {
      params.set("only_treasury", String(only_treasury));
    }
    const response = await fetch(`/api/database/get-transactions?${params}`, {
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const data: { transactions: Transaction[]; hasMore: boolean } =
      await response.json();

    return data;
  } catch (error) {
    console.error("Failed to fetch transactions:", error);
  }
}

export async function fetchBankAccounts() {
  try {
    const response = await fetch("/api/database/get-bank-accounts", {
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const data: BankAccount[] = await response.json();
    return data;
  } catch (error) {
    console.error("Failed to fetch bank accounts:", error);
  }
}

export async function fetchDocumentTypes() {
  try {
    const response = await fetch("/api/database/get-document-types", {
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const data: DocumentType[] = await response.json();
    return data;
  } catch (error) {
    console.error("Failed to fetch document types:", error);
  }
}

export async function fetchGrantMeasures() {
  try {
    const response = await fetch("/api/database/get-grant-measures", {
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const data: GrantMeasure[] = await response.json();
    return data;
  } catch (error) {
    console.error("Failed to fetch grant measures:", error);
  }
}
