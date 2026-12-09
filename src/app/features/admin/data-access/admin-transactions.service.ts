import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, timeout } from 'rxjs';
import { environment } from '../../../../environments/environment';

export type TransactionKind = 'order' | 'rental';
export interface MonitorTransaction {
  id: string;
  kind: TransactionKind;
  number: string;
  status: string;
  paymentStatus: string;
  createdAt: string;
  record: Record<string, unknown>;
}
export interface TransactionSource { data: MonitorTransaction[]; failed: boolean; }
export interface TransactionData { orders: TransactionSource; rentals: TransactionSource; }

function normalize(value: unknown, kind: TransactionKind): MonitorTransaction {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid transaction');
  const record = value as Record<string, unknown>;
  if (!['string', 'number'].includes(typeof record['id']) || !String(record['id']).trim()) throw new Error('Invalid transaction ID');
  const payment = record['payment'];
  return {
    id: String(record['id']), kind,
    number: String(record[kind === 'order' ? 'orderNumber' : 'rentalNumber'] ?? record['id']),
    status: String(record[kind === 'order' ? 'orderStatus' : 'rentalStatus'] ?? 'unknown'),
    paymentStatus: payment && typeof payment === 'object' ? String((payment as Record<string, unknown>)['status'] ?? 'unknown') : 'unknown',
    createdAt: typeof record['createdAt'] === 'string' ? record['createdAt'] : '', record,
  };
}

/** Monitoring only: this service intentionally exposes GET operations exclusively. */
@Injectable({ providedIn: 'root' })
export class AdminTransactionsService {
  private readonly http = inject(HttpClient);
  private url(kind: TransactionKind): string {
    return kind === 'order' ? `${environment.api.checkout}/orders` : `${environment.api.rentals}/rentals`;
  }
  private source(kind: TransactionKind): Observable<TransactionSource> {
    return this.http.get<unknown>(this.url(kind)).pipe(timeout(20000), map((records) => {
      if (!Array.isArray(records)) throw new Error('Invalid transaction list');
      return { data: records.map((record) => normalize(record, kind)), failed: false };
    }), catchError(() => of({ data: [], failed: true })));
  }
  load(): Observable<TransactionData> { return forkJoin({ orders: this.source('order'), rentals: this.source('rental') }); }
  get(kind: TransactionKind, id: string): Observable<MonitorTransaction> {
    return this.http.get<unknown>(`${this.url(kind)}/${encodeURIComponent(id)}`).pipe(timeout(20000), map((record) => {
      const transaction = normalize(record, kind);
      if (transaction.id !== id) throw new Error('Unexpected transaction');
      return transaction;
    }));
  }
}
