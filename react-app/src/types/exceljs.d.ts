// Минимальные декларации ExcelJS: библиотека грузится с CDN по требованию,
// в node_modules её нет, поэтому типы держим локально.
declare namespace ExcelJS {
  type Buffer = ArrayBuffer | Uint8Array;

  interface Cell {
    value: unknown;
    font: unknown;
    fill: unknown;
    alignment: unknown;
    numFmt: string;
    getCell(col: number): Cell;
    eachCell(options: { includeEmpty?: boolean }, callback: (cell: Cell, col: number) => void): void;
  }

  interface Row {
    font: unknown;
    height: number;
    getCell(col: number): Cell;
    eachCell(callback: (cell: Cell, col: number) => void): void;
    eachCell(
      options: { includeEmpty?: boolean },
      callback: (cell: Cell, col: number) => void,
    ): void;
  }

  interface Column {
    width: number;
    numFmt: string;
  }

  interface Worksheet {
    addRow(values: unknown[]): Row;
    getRow(row: number): Row;
    getCell(row: number, col: number): Cell;
    getColumn(col: number): Column;
    eachRow(callback: (row: Row, rowNumber: number) => void): void;
    columns: { width: number }[];
    views: unknown;
    autoFilter: unknown;
    columnCount: number;
  }

  interface Workbook {
    addWorksheet(name: string): Worksheet;
    getWorksheet(name: string): Worksheet | undefined;
    worksheets: Worksheet[];
    xlsx: {
      load(buffer: unknown): Promise<void>;
      writeBuffer(): Promise<Buffer>;
    };
  }
}

declare const ExcelJS: {
  Workbook: new () => ExcelJS.Workbook;
};
