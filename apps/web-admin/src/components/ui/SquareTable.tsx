import React from 'react';

export interface Column<T> {
  header: string;
  accessorKey?: keyof T;
  cell?: (row: T) => React.ReactNode;
  className?: string;
}

export interface SquareTableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyExtractor: (item: T) => string;
  emptyMessage?: string;
  isLoading?: boolean;
}

export function SquareTable<T>({
  columns,
  data,
  keyExtractor,
  emptyMessage = 'No records found.',
  isLoading = false,
}: SquareTableProps<T>) {
  return (
    <div className="w-full overflow-x-auto border border-slate-700 rounded-none bg-slate-950">
      <table className="w-full text-left border-collapse text-xs">
        <thead className="bg-slate-900 border-b border-slate-700">
          <tr>
            {columns.map((col, idx) => (
              <th
                key={idx}
                className={`py-2 px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-300 border-r border-slate-800 last:border-r-0 ${
                  col.className || ''
                }`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800 font-mono">
          {isLoading ? (
            <tr>
              <td colSpan={columns.length} className="py-8 text-center text-slate-500 font-mono">
                [ LOADING DATA FROM SERVER... ]
              </td>
            </tr>
          ) : data.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-6 text-center text-slate-500 font-mono">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            data.map((row, rowIndex) => (
              <tr
                key={keyExtractor(row)}
                className={`transition-colors hover:bg-slate-900/80 ${
                  rowIndex % 2 === 0 ? 'bg-slate-950' : 'bg-slate-900/30'
                }`}
              >
                {columns.map((col, colIndex) => (
                  <td
                    key={colIndex}
                    className={`py-2 px-3 text-slate-200 border-r border-slate-800/80 last:border-r-0 ${
                      col.className || ''
                    }`}
                  >
                    {col.cell
                      ? col.cell(row)
                      : col.accessorKey
                      ? String(row[col.accessorKey] ?? '')
                      : null}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
