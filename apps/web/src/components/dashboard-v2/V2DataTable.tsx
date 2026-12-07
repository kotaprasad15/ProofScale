import { useMemo, useState, type ReactNode } from 'react';
import { getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown, SearchX } from 'lucide-react';
import { Table, TableHeader, TableColumn, TableBody, TableRow, TableCell } from './boardui/components/base/table/table';
import { Pagination } from './boardui/components/base/pagination/pagination';

export interface V2Column<T> {
  id: string;
  title: string;
  render: (row: T) => ReactNode;
  sortValue?: (row: T) => string | number | null;
  className?: string;
}

export function V2DataTable<T extends { id: string }>({ rows, columns, label, pageSize = 6, empty }: { rows: T[]; columns: V2Column<T>[]; label: string; pageSize?: number; empty?: ReactNode }) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const definitions = useMemo<ColumnDef<T>[]>(() => columns.map(column => ({ id: column.id, accessorFn: column.sortValue, enableSorting: !!column.sortValue })), [columns]);
  const table = useReactTable({ data: rows, columns: definitions, state: { sorting }, onSortingChange: setSorting, getRowId: row => row.id, getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(), initialState: { pagination: { pageSize } } });
  const page = table.getState().pagination.pageIndex + 1;
  const count = rows.length;
  return <div className="v2-data-table">
    <Table aria-label={label} size="sm" sortDescriptor={sorting[0] ? { column: sorting[0].id, direction: sorting[0].desc ? 'descending' : 'ascending' } : undefined} onSortChange={descriptor => setSorting([{ id: String(descriptor.column), desc: descriptor.direction === 'descending' }])}>
      <TableHeader>{columns.map((column, index) => <TableColumn key={column.id} id={column.id} isRowHeader={index === 0} allowsSorting={!!column.sortValue} className={column.className}><span className="v2-column-label">{column.title}{column.sortValue && (sorting[0]?.id === column.id ? sorting[0].desc ? <ArrowDown size={12}/> : <ArrowUp size={12}/> : <ArrowUpDown size={12}/>)}</span></TableColumn>)}</TableHeader>
      <TableBody items={table.getRowModel().rows} renderEmptyState={() => empty ?? <div className="v2-empty"><SearchX size={24}/><strong>No matches found</strong><p>Try another search or clear your filters.</p></div>}>{row => <TableRow id={row.id}>{columns.map(column => <TableCell key={column.id} className={column.className}>{column.render(row.original)}</TableCell>)}</TableRow>}</TableBody>
    </Table>
    {!!count && <div className="v2-table-footer"><span>Showing <strong>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, count)}</strong> of {count}</span><Pagination aria-label={`${label} pagination`} page={page} totalPages={table.getPageCount()} onChange={next => table.setPageIndex(next - 1)}/></div>}
  </div>;
}
