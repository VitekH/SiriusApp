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
  fetchBankAccounts,
  fetchDocumentTypes,
  fetchTransactions,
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

type InvalidTransactionFields = Record<number, Set<EditableField>>;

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
  const [invalidFields, setInvalidFields] = useState<InvalidTransactionFields>(
    {},
  );

  useEffect(() => {
    async function loadFromDb() {
      // Fetch the latest 5 transactions
      const data = await fetchTransactions(5, 0, null, false);
      if (data) {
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
      }
      // Fetch bank accounts
      const accounts = await fetchBankAccounts();
      if (accounts) {
        setBankAccounts(accounts);
      }
      // Fetch document types
      const types = await fetchDocumentTypes();
      if (types) {
        setDocumentTypes(types);
      }
      setLoading(false);
    }
    loadFromDb();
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
    transaction: Transaction,
    field: EditableField,
    value: string | number | boolean,
  ): boolean => {
    let isValid = false;
    let paidByIsValid: boolean | null = null;

    switch (field) {
      case "transaction_number":
      case "description":
        isValid = String(value).trim().length > 0;
        break;

      case "amount":
        isValid = /^\d+$/.test(String(value));
        break;

      case "account_id":
        isValid =
          /^\d+$/.test(String(value)) &&
          bankAccounts.some((account) => account.id === Number(value));

        if (isValid) {
          paidByIsValid =
            Number(value) !== 4 ||
            String(transaction.paid_by ?? "").trim().length > 0;
        }
        break;

      case "type_id":
        isValid =
          /^\d+$/.test(String(value)) &&
          documentTypes.some((type) => type.id === Number(value));
        break;

      case "paid_by":
        isValid =
          transaction.account_id !== 4 || String(value).trim().length > 0;
        break;
    }

    setInvalidFields((prev) => {
      const updated = { ...prev };
      const fields = new Set(updated[transaction.id] ?? []);

      const updateFieldValidity = (
        fieldName: EditableField,
        valid: boolean,
      ) => {
        if (valid) {
          fields.delete(fieldName);
        } else {
          fields.add(fieldName);
        }
      };

      updateFieldValidity(field, isValid);

      if (paidByIsValid !== null) {
        updateFieldValidity("paid_by", paidByIsValid);
      }

      if (fields.size === 0) {
        delete updated[transaction.id];
      } else {
        updated[transaction.id] = fields;
      }

      return updated;
    });

    return isValid;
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
      if (canEditFinance) {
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
          alert("Nepodařilo se uložit změny.");
          throw new Error(`HTTP error: ${financeResponse.status}`);
        }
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
          alert("Nepodařilo se uložit změny.");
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
              <button
                onClick={saveChanges}
                disabled={synced || Object.keys(invalidFields).length > 0}
              >
                Uložit změny
              </button>
              {!synced && (
                <span className="unsaved-label">Neuložené změny</span>
              )}
            </div>
          )}
          <div className="table-container">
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
                  <th>Z grantů</th>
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
                        const value = event.currentTarget.textContent.trim();
                        handleCellBlur(
                          transaction,
                          "transaction_number",
                          value,
                        );
                        updateField(
                          transaction.id,
                          "transaction_number",
                          value || null,
                        );
                      }}
                      onFocus={(event) => selectContent(event.currentTarget)}
                      className={`${canEditTreasury ? "" : "disabled"} ${
                        invalidFields[transaction.id]?.has("transaction_number")
                          ? "invalid"
                          : ""
                      }`.trim()}
                    >
                      {transaction.transaction_number}
                    </td>
                    <td>
                      <DatePicker
                        name="date"
                        className="datepicker"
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
                        const value = event.currentTarget.textContent.trim();
                        handleCellBlur(transaction, "description", value);
                        updateField(
                          transaction.id,
                          "description",
                          value || null,
                        );
                      }}
                      onFocus={(event) => selectContent(event.currentTarget)}
                      className={`${canEditFinance ? "" : "disabled"} ${
                        invalidFields[transaction.id]?.has("description")
                          ? "invalid"
                          : ""
                      }`.trim()}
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
                        handleCellBlur(
                          transaction,
                          "amount",
                          crownToPenny(amountString),
                        );
                        updateField(
                          transaction.id,
                          "amount",
                          crownToPenny(amountString),
                        );
                        event.currentTarget.textContent = `${pennyToCrown(crownToPenny(amountString))} Kč`;
                      }}
                      className={`${canEditFinance ? "" : "disabled"} ${
                        invalidFields[transaction.id]?.has("amount")
                          ? "invalid"
                          : ""
                      }`.trim()}
                    >{`${pennyToCrown(transaction.amount)} Kč`}</td>

                    <td
                      className={
                        invalidFields[transaction.id]?.has("account_id")
                          ? "invalid"
                          : ""
                      }
                    >
                      <select
                        disabled={!canEditFinance}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          handleCellBlur(transaction, "account_id", value);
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

                    <td
                      className={
                        invalidFields[transaction.id]?.has("type_id")
                          ? "invalid"
                          : ""
                      }
                    >
                      <select
                        disabled={!canEditFinance}
                        onChange={(event) => {
                          const value = Number(event.target.value);
                          handleCellBlur(transaction, "type_id", value);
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
                        const value = event.currentTarget.textContent.trim();
                        handleCellBlur(transaction, "paid_by", value);
                        updateField(transaction.id, "paid_by", value || null);
                      }}
                      onFocus={(event) => selectContent(event.currentTarget)}
                      className={`${canEditFinance ? "" : "disabled"} ${
                        invalidFields[transaction.id]?.has("paid_by")
                          ? "invalid"
                          : ""
                      }`.trim()}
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
          </div>
          {hasMore && (
            <button
              className="f-load-more"
              onClick={() =>
                fetchTransactions(5, transactions.length, null, false)
              }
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
