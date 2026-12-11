import { memo, type ReactNode } from "react";
import { Empty } from "./Empty";

export type Column<T> = {
  key: string;
  header: string;
  align?: "right";
  render: (row: T) => ReactNode;
};

function DataTableInner<T extends { id: string }>({ columns, rows, empty }: { columns: Column<T>[]; rows: T[]; empty: string }) {
  if (rows.length === 0) return <Empty>{empty}</Empty>;
  return (
    <div className="table-card panel">
      <table className="ledger">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={column.align === "right" ? "amount" : undefined}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((column) => (
                <td key={column.key} data-label={column.header} className={column.align === "right" ? "amount" : column.key === "actions" ? "actions" : undefined}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const DataTable = memo(DataTableInner) as typeof DataTableInner;
