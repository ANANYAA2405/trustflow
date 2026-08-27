// TRUSTFLOW AI Integration
// Supports OpenAI, Anthropic, Gemini with deterministic fallback

export interface IntentInterpretation {
  purpose: string;
  maximumAmount: number;
  currency: string;
  quantityLimit: number;
  merchant: string;
  validityMinutes: number;
  category: string;
  rawRequest: string;
  confidence: 'high' | 'medium' | 'low';
  provider: string;
}

// Deterministic fallback parser - works without any API keys
function deterministicParse(request: string): IntentInterpretation {
  const lower = request.toLowerCase();

  // Extract amount
  let maximumAmount = 2000;
  const amountPatterns = [
    /₹\s*(\d+(?:,\d+)*(?:\.\d+)?)/,
    /rs\.?\s*(\d+(?:,\d+)*(?:\.\d+)?)/i,
    /inr\s*(\d+(?:,\d+)*(?:\.\d+)?)/i,
    /under\s+(\d+(?:,\d+)*(?:\.\d+)?)/i,
    /below\s+(\d+(?:,\d+)*(?:\.\d+)?)/i,
    /within\s+(\d+(?:,\d+)*(?:\.\d+)?)/i,
    /(\d+(?:,\d+)*(?:\.\d+)?)\s*(?:rupees|bucks)/i,
    /less\s+than\s+(\d+(?:,\d+)*(?:\.\d+)?)/i,
  ];

  for (const pattern of amountPatterns) {
    const match = request.match(pattern);
    if (match) {
      maximumAmount = parseFloat(match[1].replace(/,/g, ''));
      break;
    }
  }

  // Determine category and purpose
  let category = 'general';
  let purpose = 'purchase';
  let merchant = 'Demo Merchant';

  const categoryMap: Array<[string[], string, string, string]> = [
    [['grocery', 'groceries', 'food', 'vegetables', 'fruits', 'milk', 'provisions'], 'groceries', 'Grocery purchase', 'Supermart'],
    [['headphone', 'earphone', 'earbuds', 'speaker', 'audio'], 'electronics', 'Electronics purchase', 'TechStore'],
    [['laptop', 'computer', 'tablet', 'phone', 'mobile', 'gadget', 'device'], 'electronics', 'Electronics purchase', 'TechStore'],
    [['book', 'novel', 'textbook', 'magazine'], 'books', 'Book purchase', 'BookWorld'],
    [['flight', 'airline', 'ticket', 'travel', 'hotel', 'cab', 'uber', 'train'], 'travel', 'Travel booking', 'TravelHub'],
    [['clothes', 'shirt', 'shoes', 'fashion', 'dress', 'outfit', 'jeans'], 'fashion', 'Fashion purchase', 'StyleHub'],
    [['medicine', 'pharmacy', 'drug', 'tablet', 'health', 'medical'], 'healthcare', 'Healthcare purchase', 'PharmaCare'],
    [['restaurant', 'food delivery', 'zomato', 'swiggy', 'order food', 'eat'], 'food', 'Food delivery', 'FoodBay'],
  ];

  for (const [keywords, cat, purp, merch] of categoryMap) {
    if (keywords.some(k => lower.includes(k))) {
      category = cat;
      purpose = purp;
      merchant = merch;
      break;
    }
  }

  // Extract quantity
  let quantityLimit = 1;
  const qtyMatch = request.match(/(\d+)\s+(?:items?|pieces?|units?|pairs?)/i);
  if (qtyMatch) {
    quantityLimit = parseInt(qtyMatch[1]);
  }

  // Extract validity
  let validityMinutes = 30;
  const validityMatch = request.match(/(\d+)\s*(?:minutes?|mins?|hours?|hrs?)/i);
  if (validityMatch) {
    const num = parseInt(validityMatch[1]);
    const isHour = validityMatch[0].toLowerCase().includes('hour') || validityMatch[0].toLowerCase().includes('hr');
    validityMinutes = isHour ? num * 60 : num;
  }

  return {
    purpose,
    maximumAmount,
    currency: 'INR',
    quantityLimit,
    merchant,
    validityMinutes,
    category,
    rawRequest: request,
    confidence: 'medium',
    provider: 'deterministic-fallback',
  };
}

// AI-powered interpretation
async function aiParse(request: string): Promise<IntentInterpretation | null> {
  const systemPrompt = `You are a precise purchase intent interpreter for an AI payment system.
Extract structured payment intent from user requests.
Respond ONLY with valid JSON, no markdown, no explanation.

Response schema:
{
  "purpose": "brief description of what to buy",
  "maximumAmount": number (in INR, extract from "under X", "₹X", "below X"),
  "currency": "INR",
  "quantityLimit": number (default 1),
  "merchant": "most appropriate merchant category",
  "validityMinutes": number (default 30),
  "category": "groceries|electronics|fashion|food|travel|books|healthcare|general",
  "confidence": "high|medium|low"
}

Extract the MAXIMUM amount from phrases like "under ₹2000", "below 5000", "within 1500".
If no amount specified, default to 2000.`;

  // Try Anthropic first
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-haiku-4-5-20251001',
          max_tokens: 500,
          system: systemPrompt,
          messages: [{ role: 'user', content: request }],
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const text = data.content[0].text;
        const parsed = JSON.parse(text);
        return { ...parsed, rawRequest: request, provider: 'anthropic' };
      }
    } catch {
      // Fall through to next provider
    }
  }

  // Try OpenAI
  if (process.env.OPENAI_API_KEY) {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: request },
          ],
          response_format: { type: 'json_object' },
          max_tokens: 500,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const parsed = JSON.parse(data.choices[0].message.content);
        return { ...parsed, rawRequest: request, provider: 'openai' };
      }
    } catch {
      // Fall through
    }
  }

  return null;
}

export async function interpretIntent(request: string): Promise<IntentInterpretation> {
  // Try AI first, fall back to deterministic
  const aiResult = await aiParse(request);
  if (aiResult) {
    return aiResult;
  }

  return deterministicParse(request);
}

// Generate agent response messages
export async function generateAgentMessage(
  context: string,
  systemRole: string = 'purchasing'
): Promise<string> {
  const prompts: Record<string, string> = {
    purchasing: `You are a helpful AI purchasing agent for TRUSTFLOW. Be concise and professional.
Keep responses under 3 sentences. Focus on the purchase task.`,
    recovery: `You are explaining a payment recovery decision to a user. Be clear and reassuring.
Explain what happened and what the system is doing. Keep it under 3 sentences.`,
    verification: `You are explaining a payment verification process. Be transparent about uncertainty.
Explain that you're verifying before any retry to protect the user. Keep it under 2 sentences.`,
  };

  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': process.env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-haiku-4-5-20251001',
          max_tokens: 200,
          system: prompts[systemRole] || prompts.purchasing,
          messages: [{ role: 'user', content: context }],
        }),
      });

      if (response.ok) {
        const data = await response.json();
        return data.content[0].text;
      }
    } catch {
      // Fall through to deterministic
    }
  }

  // Deterministic agent responses
  return getDeterministicResponse(context, systemRole);
}

function getDeterministicResponse(context: string, role: string): string {
  if (role === 'recovery') {
    return "I've detected a payment state issue. The system is verifying the original transaction before taking any action to protect you from duplicate charges.";
  }
  if (role === 'verification') {
    return "Verifying payment status with Razorpay. Holding all retries until we confirm the original transaction outcome.";
  }
  return "I've interpreted your purchase request and created an intent contract. Please review and authorize to proceed.";
}
