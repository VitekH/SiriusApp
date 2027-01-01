import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import {
  type Transaction,
  type GrantMeasure,
  permissionLevel,
} from "../config/types";
import {
  fetchTransactions,
  fetchGrantMeasures,
  formatISOToDate,
  formatDateToISO,
  selectContent,
  pennyToCrown,
  crownToPenny,
} from "../config/utils";
import "../css/Grants.css";
import { DatePicker, registerLocale } from "react-datepicker";
import { cs } from "date-fns/locale/cs";
import "react-datepicker/dist/react-datepicker.css";

registerLocale("cs", cs);

type EditableField =
  | "transaction_number"
  | "date"
  | "grant_measure"
  | "description"
  | "grant_description"
  | "amount"
  | "grant_amount";

type InvalidTransactionFields = Record<number, Set<EditableField>>;

export default function Grants() {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [databaseTransactions, setDatabaseTransactions] = useState<
    Transaction[]
  >([]);
  const canEditGrants: boolean =
    (user?.permissions.grants ?? permissionLevel.none) >= permissionLevel.write;
  const canEditFinance: boolean =
    (user?.permissions.finance ?? permissionLevel.none) >=
    permissionLevel.write;
  const canEditTreasury: boolean =
    (user?.permissions.treasury ?? permissionLevel.none) >=
    permissionLevel.write;
  const [loading, setLoading] = useState<boolean>(true);
  const [grantMeasures, setGrantMeasures] = useState<GrantMeasure[]>([]);
  const [synced, setSynced] = useState<boolean>(true);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [invalidFields, setInvalidFields] = useState<InvalidTransactionFields>(
    {},
  );

  useEffect(() => {
    setLoading(true);
    async function loadFromDb() {
      // Fetch the latest 5 transactions
      const data = await fetchTransactions(5, 0, true, false);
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
      // Fetch grant measures
      const measures = await fetchGrantMeasures();
      if (measures) {
        setGrantMeasures(measures);
      }
    }
    loadFromDb();
    setLoading(false);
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
    value: string | number | null,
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
    value: string | number | null,
  ) => {
    let isValid = false;

    switch (field) {
      case "transaction_number":
      case "description":
      case "grant_description":
        isValid = String(value).length > 0;
        break;

      case "amount":
        isValid = /^\d+$/.test(String(value));
        break;
      case "grant_amount":
        isValid =
          /^\d+$/.test(String(value)) &&
          crownToPenny(String(value)) <= transaction.amount;
        break;

      case "grant_measure":
        isValid =
          /^\d+$/.test(String(value)) &&
          grantMeasures.some((measure) => measure.id === Number(value));
        break;
    }

    setInvalidFields((prev) => {
      const updated = { ...prev };
      const fields = new Set(updated[transaction.id] ?? []);

      if (isValid) {
        fields.delete(field);
      } else {
        fields.add(field);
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
      if (canEditGrants) {
        const grantsResponse = await fetch(
          "/api/database/update-grants-transactions",
          {
            method: "PUT",
            credentials: "include",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(changedTransactions),
          },
        );

        if (!grantsResponse.ok) {
          alert("Nepodařilo se uložit změny.");
          throw new Error(`HTTP error: ${grantsResponse.status}`);
        }
      }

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
      <h1>Granty</h1>

      {loading && transactions.length === 0 && <p>Načítání transakcí...</p>}

      {!loading && transactions.length === 0 && (
        <p>Žádné transakce nenalezeny.</p>
      )}

      {transactions.length > 0 && (
        <div className="g-transactions-container">
          {(canEditFinance || canEditGrants || canEditTreasury) && (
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
                  <th>Opatření</th>
                  <th>Popis</th>
                  <th>Výčet položek</th>
                  <th>Částka</th>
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
                      className={
                        invalidFields[transaction.id]?.has("grant_measure")
                          ? "invalid"
                          : ""
                      }
                    >
                      <select
                        disabled={!canEditGrants}
                        onChange={(event) => {
                          const value =
                            event.target.value === ""
                              ? null
                              : Number(event.target.value);
                          updateField(transaction.id, "grant_measure", value);
                          handleCellBlur(
                            transaction,
                            "grant_measure",
                            event.target.value,
                          );
                        }}
                        value={transaction.grant_measure ?? ""}
                      >
                        <option value={""}>Nevybráno</option>
                        {grantMeasures.map((measure) => (
                          <option key={measure.id} value={measure.id}>
                            <abbr title={measure.label}>{measure.name}</abbr>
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
                      contentEditable={canEditGrants}
                      suppressContentEditableWarning
                      spellCheck={false}
                      onBlur={(event) => {
                        const value = event.currentTarget.textContent.trim();
                        handleCellBlur(transaction, "grant_description", value);
                        updateField(
                          transaction.id,
                          "grant_description",
                          value || null,
                        );
                      }}
                      onFocus={(event) => selectContent(event.currentTarget)}
                      className={`${canEditGrants ? "" : "disabled"} ${
                        invalidFields[transaction.id]?.has("grant_description")
                          ? "invalid"
                          : ""
                      }`.trim()}
                    >
                      {transaction.grant_description}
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
                      contentEditable={canEditGrants}
                      suppressContentEditableWarning
                      spellCheck={false}
                      onFocus={(event) => {
                        event.currentTarget.textContent = pennyToCrown(
                          transaction.grant_amount,
                        );
                        selectContent(event.currentTarget);
                      }}
                      onBlur={(event) => {
                        const amountString =
                          event.currentTarget.textContent?.trim() || "0,00";
                        handleCellBlur(
                          transaction,
                          "grant_amount",
                          amountString,
                        );
                        updateField(
                          transaction.id,
                          "grant_amount",
                          crownToPenny(amountString),
                        );
                        event.currentTarget.textContent = `${amountString} Kč`;
                      }}
                      className={`${canEditGrants ? "" : "disabled"} ${
                        invalidFields[transaction.id]?.has("grant_amount")
                          ? "invalid"
                          : ""
                      }`.trim()}
                    >{`${pennyToCrown(transaction.grant_amount)} Kč`}</td>

                    <td></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasMore && (
            <button
              className="g-load-more"
              onClick={() =>
                fetchTransactions(5, transactions.length, true, false)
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
