import { createDeepSeek } from '@ai-sdk/deepseek';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModelV1 } from 'ai';

export type ModelSlot = 'planner' | 'patcher';

export interface ResolvedModel {
  provider: 'deepseek' | 'openai-compatible';
  modelId: string;
  model: LanguageModelV1;
}

function pickSlotModel(provider: 'deepseek' | 'openai-compatible', slot: ModelSlot): string {
  const genericSlot =
    slot === 'planner'
      ? process.env.BRICK_PLANNER_MODEL?.trim()
      : process.env.BRICK_PATCHER_MODEL?.trim();

  if (provider === 'deepseek') {
    const providerSlot =
      slot === 'planner'
        ? process.env.DEEPSEEK_PLANNER_MODEL?.trim()
        : process.env.DEEPSEEK_PATCHER_MODEL?.trim();
    return providerSlot || genericSlot || process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-chat';
  }

  const providerSlot =
    slot === 'planner'
      ? process.env.OPENAI_PLANNER_MODEL?.trim()
      : process.env.OPENAI_PATCHER_MODEL?.trim();
  return providerSlot || genericSlot || process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
}

export function getGatewayStatus() {
  const hasDeepSeek = Boolean(process.env.DEEPSEEK_API_KEY?.trim());
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim());

  const dsPlanner = pickSlotModel('deepseek', 'planner');
  const dsPatcher = pickSlotModel('deepseek', 'patcher');
  const oaiPlanner = pickSlotModel('openai-compatible', 'planner');
  const oaiPatcher = pickSlotModel('openai-compatible', 'patcher');

  const activeProvider = hasDeepSeek ? 'deepseek' : hasOpenAi ? 'openai-compatible' : 'mock';
  const plannerModel = hasDeepSeek ? dsPlanner : oaiPlanner;
  const patcherModel = hasDeepSeek ? dsPatcher : oaiPatcher;

  return {
    configured: hasDeepSeek || hasOpenAi,
    activeProvider,
    defaultModel: patcherModel,
    plannerModel,
    patcherModel,
    providers: {
      deepseek: {
        configured: hasDeepSeek,
        models: Array.from(new Set([dsPlanner, dsPatcher])),
      },
      'openai-compatible': {
        configured: hasOpenAi,
        models: Array.from(new Set([oaiPlanner, oaiPatcher])),
      },
    },
  };
}

export function resolveModel(
  slot: ModelSlot,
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
    const modelId = override?.model?.trim() || pickSlotModel('deepseek', slot);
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
    const modelId = override?.model?.trim() || pickSlotModel('openai-compatible', slot);
    return {
      provider: 'openai-compatible',
      modelId,
      model: openai(modelId),
    };
  }

  return null;
}
