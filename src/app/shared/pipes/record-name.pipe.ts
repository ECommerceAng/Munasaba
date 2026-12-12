import { Pipe, PipeTransform } from '@angular/core';
import { recordName } from '@core/models/display-name';

@Pipe({ name: 'recordName', standalone: false })
export class RecordNamePipe implements PipeTransform {
  transform(record: unknown, fallback = 'Details unavailable'): string {
    return recordName(record, fallback);
  }
}
