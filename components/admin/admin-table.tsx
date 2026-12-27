import type { ReactNode } from "react"

export interface Column<T> {
  title: string
  cell: (row: T) => ReactNode
}

/** A real table on a wide screen. On a phone each row is a short list with its own labels, so nothing scrolls sideways. */
export function AdminTable<T>({ caption, columns, rows, rowKey }: { caption: string; columns: readonly Column<T>[]; rows: readonly T[]; rowKey: (row: T) => string }) {
  return (
    <table role="table" className="w-full border-y text-start max-md:block">
      <caption className="sr-only">{caption}</caption>
      <thead role="rowgroup" className="max-md:sr-only">
        <tr role="row">
          {columns.map((column) => (
            <th key={column.title} role="columnheader" scope="col" className="py-2 pe-4 text-start text-sm font-normal text-muted-foreground">
              {column.title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="max-md:block">
        {rows.map((row) => (
          <tr key={rowKey(row)} role="row" className="border-t align-top max-md:block max-md:py-3">
            {columns.map((column) => (
              <td key={column.title} role="cell" className="py-3 pe-4 max-md:grid max-md:grid-cols-[7rem_minmax(0,1fr)] max-md:gap-3 max-md:py-1 max-md:pe-0">
                <span aria-hidden className="text-sm text-muted-foreground md:hidden">
                  {column.title}
                </span>
                <span className="min-w-0">{column.cell(row)}</span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
