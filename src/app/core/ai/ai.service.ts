import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AiResult<T> {
  data: T;
  model: string;
  processingTimeMs: number;
}

/**
 * Calls the NVIDIA chat API (OpenAI-compatible) through the dev proxy.
 * Shared by every AI feature: pass a system prompt that asks for JSON, get the parsed object back.
 * The returned data comes from a model: validate it before using it.
 */
@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly http = inject(HttpClient);

  async json<T>(system: string, user: string): Promise<AiResult<T>> {
    const started = performance.now();
    const res = await firstValueFrom(
      this.http.post<{ choices: { message: { content: string | null } }[] }>(
        `${environment.ai.url}/chat/completions`,
        {
          model: environment.ai.model,
          temperature: 0.2,
          max_tokens: 1500,
          response_format: { type: 'json_object' },
          chat_template_kwargs: { enable_thinking: false }, // answer directly, much faster
          messages: [
            { role: 'system', content: `${system}\nReply with one JSON object only.` },
            { role: 'user', content: user },
          ],
        },
      ),
    );
    const content = res.choices[0]?.message.content ?? '';
    let data: T;
    try {
      data = JSON.parse(content) as T;
    } catch {
      throw new Error('The AI returned an answer that is not valid JSON.');
    }
    return {
      data,
      model: environment.ai.model,
      processingTimeMs: Math.round(performance.now() - started),
    };
  }
}
