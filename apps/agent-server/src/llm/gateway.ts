import { createDeepSeek } from '@ai-sdk/deepseek';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModelV1 } from 'ai';

export type ModelSlot = 'planner' | 'patcher';

export interface ResolvedModel {
  provider: 'deepseek' | 'openai-compatible';
  modelId: string;
  model: LanguageModelV1;
}

export function getGatewayStatus() {
  const hasDeepSeek = Boolean(process.env.DEEPSEEK_API_KEY?.trim());
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim());
  const defaultModel = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat';

  return {
    configured: hasDeepSeek || hasOpenAi,
    activeProvider: hasDeepSeek ? 'deepseek' : hasOpenAi ? 'openai-compatible' : 'mock',
    defaultModel: hasDeepSeek ? defaultModel : process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
    providers: {
      deepseek: {
        configured: hasDeepSeek,
        models: ['deepseek-chat'],
      },
      'openai-compatible': {
        configured: hasOpenAi,
        models: [process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini'],
      },
    },
  };
}

export function resolveModel(
  _slot: ModelSlot,
  override?: { provider?: 'deepseek' | 'openai-compatible'; model?: string },
): ResolvedModel | null {
  const deepseekKey = process.env.DEEPSEEK_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();

  const preferredProvider =
    override?.provider ?? (deepseekKey ? 'deepseek' : openaiKey ? 'openai-compatible' : undefined);

  if (preferredProvider === 'deepseek' && deepseekKey) {
    const deepseek = createDeepSeek({
      apiKey: deepseekKey,
      baseURL: process.env.DEEPSEEK_BASE_URL?.trim() || 'https://api.deepseek.com/v1',
    });
    const modelId = override?.model?.trim() || process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat';
    return {
      provider: 'deepseek',
      modelId,
      model: deepseek(modelId),
    };
  }

  if (openaiKey) {
    const openai = createOpenAI({
      apiKey: openaiKey,
      baseURL: process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1',
    });
    const modelId = override?.model?.trim() || process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
    return {
      provider: 'openai-compatible',
      modelId,
      model: openai(modelId),
    };
  }

  return null;
}
