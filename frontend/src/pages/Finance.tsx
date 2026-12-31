import { useEffect, useState } from "react";
import {
  permissionLevel,
  type Transaction,
  type BankAccount,
  type DocumentType,
} from "../config/types";
import { useAuth } from "../auth/AuthContext";
import {
  crownToPenny,
  formatDateToISO,
  formatISOToDate,
  pennyToCrown,
  selectContent,
} from "../config/utils";
import { DatePicker, registerLocale } from "react-datepicker";
import "../css/Finance.css";
import { cs } from "date-fns/locale/cs";
import "react-datepicker/dist/react-datepicker.css";

registerLocale("cs", cs);

type EditableField =
  | "transaction_number"
  | "date"
  | "description"
  | "amount"
  | "account_id"
  | "type_id"
  | "paid_by"
  | "grant_funded";

export default function Finance() {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [databaseTransactions, setDatabaseTransactions] = useState<
    Transaction[]
  >([]);
  const [loading, setLoading] = useState<boolean>(true);
  const canEditFinance: boolean =
    (user?.permissions.finance ?? permissionLevel.none) >=
    permissionLevel.write;
  const canEditTreasury: boolean =
    (user?.permissions.treasury ?? permissionLevel.none) >=
    permissionLevel.write;
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [documentTypes, setDocumentTypes] = useState<DocumentType[]>([]);
  const [synced, setSynced] = useState<boolean>(true);
  const [hasMore, setHasMore] = useState<boolean>(false);

  useEffect(() => {
    const fetchBankAccounts = async () => {
      setLoading(true);
      try {
        const response = await fetch("/api/database/get-bank-accounts", {
          credentials: "include",
        });

        if (!response.ok) {
          throw new Error(`HTTP error: ${response.status}`);
        }

        const data: BankAccount[] = await response.json();
        setBankAccounts(data);
      } catch (error) {
        console.error("Failed to fetch bank accounts:", error);
      } finally {
        setLoading(false);
      }
    };
    const fetchDocumentTypes = async () => {
      setLoading(true);
      try {
        const response = await fetch("/api/database/get-document-types", {
          credentials: "include",
        });

        if (!response.ok) {
          throw new Error(`HTTP error: ${response.status}`);
        }

        const data: DocumentType[] = await response.json();
        setDocumentTypes(data);
      } catch (error) {
        console.error("Failed to fetch document types:", error);
      } finally {
        setLoading(false);
      }
    };

    // Fetch the latest 5 transactions
    fetchTransactions();
    fetchBankAccounts();
    fetchDocumentTypes();
  }, []);

  // Compares transactions in db and current changes made, sets synced state
  useEffect(() => {
    const sortById = (transactions: Transaction[]) =>
      [...transactions].sort((a, b) => a.id - b.id);

    setSynced(
      JSON.stringify(sortById(transactions)) ===
        JSON.stringify(sortById(databaseTransactions)),
    );
  }, [transactions, databaseTransactions]);

  const fetchTransactions = async (limit: number = 5, offset: number = 0) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      });
      const response = await fetch(`/api/database/get-transactions?${params}`, {
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error(`HTTP error: ${response.status}`);
      }

      const data: { transactions: Transaction[]; hasMore: boolean } =
        await response.json();

      setHasMore(data.hasMore);
      setTransactions((prev) => [
        ...prev,
        ...data.transactions.filter(
          (transaction) => !prev.some((item) => item.id === transaction.id),
        ),
      ]);
      setDatabaseTransactions((prev) => [
        ...prev,
        ...data.transactions.filter(
          (transaction) => !prev.some((item) => item.id === transaction.id),
        ),
      ]);
    } catch (error) {
      console.error("Failed to fetch transactions:", error);
    } finally {
      setLoading(false);
    }
  };

  const updateField = (
    transactionId: number,
    field: EditableField,
    value: string | number | boolean | null,
  ) => {
    setTransactions((prev) =>
      prev.map((transaction) =>
        transaction.id === transactionId
          ? { ...transaction, [field]: value }
          : transaction,
      ),
    );
  };

  const handleCellBlur = (
    event:
      | React.FocusEvent<HTMLTableCellElement>
      | React.ChangeEvent<HTMLSelectElement>,
    field: EditableField,
    value: string | number | boolean | null,
  ) => {
    if (value === null) {
      event.currentTarget.classList.add("invalid");
      return;
    }
    let isValid = true;

    switch (field) {
      case "transaction_number":
      case "description":
        isValid = String(value).length > 0;
        break;

      case "amount":
        isValid = /^(\d+)(\,|\.)?(\d{0,2})$/.test(String(value));
        break;

      case "account_id":
        isValid =
          /^\d+$/.test(String(value)) &&
          bankAccounts.some((account) => account.id === Number(value));
        break;

      case "type_id":
        isValid =
          /^\d+$/.test(String(value)) &&
          documentTypes.some((type) => type.id === Number(value));
        break;
    }
    event.currentTarget.classList.toggle("invalid", !isValid);
  };

  const saveChanges = async () => {
    if (!databaseTransactions || synced) return;
    const dbTransactions = new Map(
      databaseTransactions.map((transaction) => [transaction.id, transaction]),
    );

    const changedTransactions = transactions.filter((transaction) => {
      const dbTransaction = dbTransactions.get(transaction.id);

      return (
        !dbTransaction ||
        JSON.stringify(transaction) !== JSON.stringify(dbTransaction)
      );
    });
    if (changedTransactions.length === 0) return;

    try {
      const financeResponse = await fetch(
        "/api/database/update-finance-transactions",
        {
          method: "PUT",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(changedTransactions),
        },
      );

      if (!financeResponse.ok) {
        throw new Error(`HTTP error: ${financeResponse.status}`);
      }

      if (canEditTreasury) {
        const treasuryResponse = await fetch(
          "/api/database/update-treasury-transactions",
          {
            method: "PUT",
            credentials: "include",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(changedTransactions),
          },
        );

        if (!treasuryResponse.ok) {
          throw new Error(`HTTP error: ${treasuryResponse.status}`);
        }
      }

      alert("Změny uloženy");
      setDatabaseTransactions([...transactions]);
    } catch (error) {
      console.error("Failed to update transactions:", error);
    }
  };

  return (
    <>
      <h1>Finance</h1>

      {loading && transactions.length === 0 && <p>Načítání transakcí...</p>}

      {!loading && transactions.length === 0 && (
        <p>Žádné transakce nenalezeny.</p>
      )}

      {transactions.length > 0 && (
        <div className="f-transactions-container">
          {canEditFinance && (
            <div>
              <button onClick={saveChanges} disabled={synced}>
                Uložit změny
              </button>
              {!synced && (
                <span className="f-unsaved-label">Neuložené změny</span>
              )}
            </div>
          )}
          <table>
            <thead>
              <tr>
                <th>Číslo dokladu</th>
                <th>Datum</th>
                <th>Popis</th>
                <th>Částka</th>
                <th>Účet</th>
                <th>Typ dokladu</th>
                <th>Platil</th>
                <th>Hrazeno z grantů</th>
                <th>Soubory</th>
              </tr>
            </thead>

            <tbody>
              {transactions.map((transaction) => (
                <tr key={transaction.id}>
                  <td
                    contentEditable={canEditTreasury}
                    suppressContentEditableWarning
                    spellCheck={false}
                    onBlur={(event) => {
                      const value =
                        event.currentTarget.textContent.trim() || null;
                      handleCellBlur(event, "transaction_number", value);
                      updateField(transaction.id, "transaction_number", value);
                    }}
                    onFocus={(event) => selectContent(event.currentTarget)}
                    className={canEditTreasury ? "" : "f-td-disabled"}
                  >
                    {transaction.transaction_number}
                  </td>
                  <td>
                    <DatePicker
                      name="date"
                      className="f-datepicker"
                      selected={
                        transaction.date
                          ? formatISOToDate(transaction.date)
                          : null
                      }
                      onChange={(date: Date | null) => {
                        if (!date) return;

                        updateField(
                          transaction.id,
                          "date",
                          formatDateToISO(date),
                        );
                      }}
                      openToDate={new Date()}
                      dateFormat="dd.MM.yyyy"
                      placeholderText="dd.mm.yyyy"
                      locale={"cs"}
                      required={true}
                      disabled={!canEditFinance}
                    />
                  </td>

                  <td
                    contentEditable={canEditFinance}
                    suppressContentEditableWarning
                    spellCheck={false}
                    onBlur={(event) => {
                      const value =
                        event.currentTarget.textContent.trim() || null;
                      handleCellBlur(event, "description", value);
                      updateField(transaction.id, "description", value);
                    }}
                    onFocus={(event) => selectContent(event.currentTarget)}
                  >
                    {transaction.description}
                  </td>

                  <td
                    contentEditable={canEditFinance}
                    suppressContentEditableWarning
                    spellCheck={false}
                    onFocus={(event) => {
                      event.currentTarget.textContent = pennyToCrown(
                        transaction.amount,
                      );
                      selectContent(event.currentTarget);
                    }}
                    onBlur={(event) => {
                      const amountString =
                        event.currentTarget.textContent?.trim() || "0,00";
                      handleCellBlur(event, "amount", amountString);
                      updateField(
                        transaction.id,
                        "amount",
                        crownToPenny(amountString),
                      );
                      event.currentTarget.textContent = `${amountString} Kč`;
                    }}
                  >{`${pennyToCrown(transaction.amount)} Kč`}</td>

                  <td>
                    <select
                      disabled={!canEditFinance}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        handleCellBlur(event, "account_id", value);
                        updateField(transaction.id, "account_id", value);
                      }}
                      value={transaction.account_id}
                    >
                      {bankAccounts
                        .filter((account) => account.name !== "grants")
                        .map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.label}
                          </option>
                        ))}
                    </select>
                  </td>

                  <td>
                    <select
                      disabled={!canEditFinance}
                      onChange={(event) => {
                        const value = Number(event.target.value);
                        handleCellBlur(event, "type_id", value);
                        updateField(transaction.id, "type_id", value);
                      }}
                      value={transaction.type_id}
                    >
                      {documentTypes.map((document) => (
                        <option key={document.id} value={document.id}>
                          {document.label}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td
                    contentEditable={canEditFinance}
                    suppressContentEditableWarning
                    spellCheck={false}
                    onBlur={(event) => {
                      const value =
                        event.currentTarget.textContent.trim() || null;
                      handleCellBlur(event, "paid_by", value);
                      updateField(transaction.id, "paid_by", value);
                    }}
                    onFocus={(event) => selectContent(event.currentTarget)}
                  >
                    {transaction.paid_by}
                  </td>

                  <td>
                    <input
                      type="checkbox"
                      disabled={!canEditFinance}
                      checked={transaction.grant_funded}
                      onChange={(event) =>
                        updateField(
                          transaction.id,
                          "grant_funded",
                          event.currentTarget.checked,
                        )
                      }
                    />
                  </td>
                  <td></td>
                </tr>
              ))}
            </tbody>
          </table>
          {hasMore && (
            <button
              className="f-load-more"
              onClick={() => fetchTransactions(5, transactions.length)}
              disabled={loading}
            >
              {loading ? "Načítání" : "Načíst další"}
            </button>
          )}
        </div>
      )}
    </>
  );
}
