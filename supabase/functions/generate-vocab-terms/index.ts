// Supabase Edge Function - Generate/Extract Vocabulary Terms
// Deno environment
// For language lessons (learning_mode = 'language')

// @ts-expect-error - Deno supports URL imports, but TypeScript needs type declarations
import OpenAI from 'https://esm.sh/openai@4';

import { ALLOWANCES, usageOf } from '../_shared/aiGate.ts';
import { meter, openGate, type Meter } from '../_shared/aiGateStore.ts';
import { explainIn, learnerLanguage, VOCAB_SYSTEM_PROMPT, vocabUserPrompt } from '../_shared/vocabPrompt.ts';

// CORS 响应头
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// 请求体类型定义
interface GenerateVocabTermsRequest {
  type: 'topic' | 'text';
  /** 'card' when the app is filling in one card from its term (see generate-terms). */
  purpose?: 'card';
  content: string;
  /** The language the phone is set to, as a tag (en-US). What the cards are
   *  explained in when the request does not say (see _shared/vocabPrompt.ts). */
  learner_language?: string;
  /** A language asked for outright, by name: what the chat passes on when the
   *  person said which language they want their cards explained in. */
  explain_in?: string;
}

Deno.serve(async (req) => {
  // 处理 CORS 预检请求
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // What this request has spent, so a failure after the model was paid is still filed.
  let tab: Meter | null = null;
  try {
    // 解析请求体
    const body: GenerateVocabTermsRequest = await req.json();

    // 验证输入
    if (!body.type || !body.content) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: type and content' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    if (body.type !== 'topic' && body.type !== 'text') {
      return new Response(
        JSON.stringify({ error: 'Invalid type. Must be "topic" or "text"' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    if (!body.content.trim()) {
      return new Response(
        JSON.stringify({ error: 'Content cannot be empty' }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    // Who is asking, and whether they have any left — before anything is spent.
    const single = body.purpose === 'card';
    const door = await openGate(req, single ? ALLOWANCES.cardFill : ALLOWANCES.lessonGenerate);
    if (!door.ok) return door.response;
    tab = meter(door.admission.gate);
    // A passage, not a book (see generate-terms).
    const content = body.content.trim().slice(0, 20000);

    // 初始化 OpenAI 客户端
    const openaiApiKey = Deno.env.get('OPENAI_API_KEY');
    if (!openaiApiKey) {
      throw new Error('OPENAI_API_KEY environment variable is not set');
    }

    const openai = new OpenAI({
      apiKey: openaiApiKey,
    });

    // What is asked, and the rule for which language the cards are explained
    // in, are in _shared/vocabPrompt.ts.
    const systemPrompt = VOCAB_SYSTEM_PROMPT;
    const userPrompt = vocabUserPrompt({
      single, type: body.type, content, learner: learnerLanguage(body.learner_language), explain: explainIn(body.explain_in),
    });

    // 调用 OpenAI API
    const openaiModel = Deno.env.get('OPENAI_MODEL') || 'gpt-6-luna';
    const completion = await openai.chat.completions.create({
      model: openaiModel,
      ...(openaiModel === 'gpt-6-luna' ? { reasoning_effort: 'none' as const } : {}),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.3, // Lower temperature for more consistent, factual output
    });

    tab.add(openaiModel, usageOf(completion.usage));

    // 解析 OpenAI 返回的 JSON
    const responseContent = completion.choices[0]?.message?.content;
    if (!responseContent) {
      throw new Error('OpenAI returned empty response');
    }

    let termsData: {
      results: Array<{
        term: string;
        definition: string;
        explanation?: string;
        language_data?: Record<string, unknown>;
      }>;
    };
    try {
      termsData = JSON.parse(responseContent);
    } catch (parseError) {
      console.error('Failed to parse OpenAI response:', responseContent);
      throw new Error('Invalid JSON response from OpenAI');
    }

    if (!termsData.results || !Array.isArray(termsData.results)) {
      throw new Error('Invalid response format: missing results array');
    }

    // 验证结果格式
    const validatedResults = termsData.results
      .filter(
        (item) =>
          item &&
          typeof item.term === 'string' &&
          typeof item.definition === 'string'
      )
      .map((item) => {
        const raw = item.language_data && typeof item.language_data === 'object' ? item.language_data : {};
        const value = (key: string) => typeof raw[key] === 'string' ? (raw[key] as string).trim() : '';
        const list = (key: string) => Array.isArray(raw[key])
          ? (raw[key] as unknown[]).filter((entry): entry is string => typeof entry === 'string').map((entry) => entry.trim()).filter(Boolean)
          : [];
        return {
          term: item.term.trim(),
          definition: item.definition.trim(),
          explanation: typeof item.explanation === 'string' ? item.explanation.trim() : '',
          language_data: {
            ...(['word', 'phrase', 'grammar'].includes(value('kind')) ? { kind: value('kind') } : {}),
            language_code: value('language_code'),
            pronunciation: value('pronunciation'),
            part_of_speech: value('part_of_speech'),
            forms: value('forms'),
            example: value('example'),
            synonyms: list('synonyms'),
            antonyms: list('antonyms'),
            collocations: list('collocations'),
          },
        };
      })
      .filter(
        (item) => item.term.length > 0 && item.definition.length > 0
      );

    // Nothing usable is not a use: the person got nothing for it.
    if (validatedResults.length) tab.done(); else tab.failed();

    // 即使没有提取到 term，也返回 200，只是 results 为空，方便前端做友好提示
    return new Response(
      JSON.stringify({
        success: true,
        results: validatedResults,
        count: validatedResults.length,
        message:
          validatedResults.length === 0
            ? 'No valid vocabulary terms extracted from the input.'
            : undefined,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (error) {
    tab?.failed();
    console.error('Error generating vocabulary terms:', error);
    return new Response(
      JSON.stringify({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : 'Unknown error',
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  }
});
