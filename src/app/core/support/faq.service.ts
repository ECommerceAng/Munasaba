import { Injectable } from '@angular/core';
import { FAQ, FaqItem } from './faq.data';

/** Very small "assistant": scores each FAQ by how many words of the question match. */
@Injectable({ providedIn: 'root' })
export class FaqService {
  readonly all = FAQ;

  search(query: string, limit = 3): FaqItem[] {
    const words = query
      .toLowerCase()
      .split(/[\s,.?!؟،]+/)
      .filter((w) => w.length > 1);
    if (!words.length) return [];

    return FAQ.map((item) => {
      const text = [item.q.en, item.q.ar, item.a.en, item.a.ar, ...item.keywords].join(' ').toLowerCase();
      const score = words.reduce((sum, w) => sum + (text.includes(w) ? 1 : 0), 0);
      return { item, score };
    })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((r) => r.item);
  }
}
