import { NextResponse } from "next/server";

const FALLBACK_MODELS = [
  "llama-3.3-70b-versatile",
  "llama-3.1-8b-instant",
  "gemma2-9b-it",
];

async function getAvailableGroqModels(apiKey: string): Promise<string[]> {
  const candidates: string[] = [];

  if (process.env.GROQ_MODEL && process.env.GROQ_MODEL.trim()) {
    candidates.push(process.env.GROQ_MODEL.trim());
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch("https://api.groq.com/openai/v1/models", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
    });

    if (res.ok) {
      const json = await res.json();
      const list = Array.isArray(json?.data) ? json.data : [];
      for (const item of list) {
        const id = typeof item?.id === "string" ? item.id.trim() : "";
        if (!id) continue;
        // استبعاد الموديلات الصوتية أو غير النصية إن وُجدت
        if (/whisper|tts|audio|guard|safety|embedding|vision/i.test(id)) continue;
        if (!candidates.includes(id)) {
          candidates.push(id);
        }
      }
    }
  } catch (_err) {
    // في حال تعذر جلب القائمة، نكمل بالبدائل الافتراضية
  } finally {
    clearTimeout(timer);
  }

  for (const fb of FALLBACK_MODELS) {
    if (!candidates.includes(fb)) {
      candidates.push(fb);
    }
  }

  return candidates;
}

async function callGroqModel(
  model: string,
  apiKey: string,
  systemInstruction: string,
  userMessage: string
): Promise<{ text?: string; error?: string; modelNotFound?: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.45,
          max_tokens: 1800,
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: userMessage },
          ],
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      const errMsg =
        data?.error?.message ||
        `تعذر الاتصال بـ Groq API (رمز الحالة: ${response.status})`;
      const isMissingModel =
        response.status === 404 ||
        response.status === 400 ||
        /does not exist|do not have access|model_not_found|decommissioned|no longer supported/i.test(
          errMsg
        );
      return { error: errMsg, modelNotFound: isMissingModel };
    }

    const rawText = data?.choices?.[0]?.message?.content?.trim() || "";
    const cleanText = rawText.replace(/\*\*/g, "");
    if (!cleanText) {
      return { error: "لم يرجع نموذج Groq أي محتوى نصي." };
    }
    return { text: cleanText };
  } catch (err: any) {
    return {
      error:
        err?.name === "AbortError"
          ? "انتهت مهلة الاتصال بـ Groq API، حاول مرة أخرى."
          : err?.message || "حدث خطأ غير متوقع في الخادم.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  try {
    const { prompt, mode, studentName } = await req.json();

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return NextResponse.json(
        { error: "من فضلك اكتب رسالتك كاملة أولاً." },
        { status: 400 }
      );
    }

    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "مفتاح GROQ_API_KEY غير مضبوط في متغيرات البيئة على Vercel." },
        { status: 500 }
      );
    }

    const activeMode = mode === "organize" ? "organize" : "explain";
    const name = studentName || "طالب";

    const systemInstruction = `
أنت مساعد مذاكرة وتوجيه أكاديمي ذكي وسريع لطلاب الثانوية العامة (شعبة علمي علوم/رياضة والأزهر) في "منصة متابعة دكتور عمر جمال".
قواعد صارمة جداً:
1. خاطب الطالب دائماً بصيغة المذكر بوضوح واحترام وتشجيع (يا بطل، ركّز، ابدأ، افهم، راجع، خطط).
2. تعامل مع رسالة الطالب كاملة دفعة واحدة بإجابة واضحة وشاملة ومباشرة دون مقدمات مطولة أو حشو.
3. إذا كان الطلب تنظيم يوم أو مهام أو تراكمات: قسّم الوقت لفترات تركيز وراحة وحدد الأولويات، وفي النهاية أضف قسماً بعنوان "مهام مقترحة:" وكل مهمة في سطر يبدأ بـ "- " (المادة: العنوان).
4. إذا كان الطلب شرحاً أو إجابة سؤال: اشرح خطوة بخطوة، اربط القوانين أو المفاهيم، نبه على الأخطاء الشائعة، واختم بسؤال قصير يختبر استيعابه.
5. لا تستخدم رموز النجوم ** كحروف ظاهرة في النص النهائي، ولا تستخدم أي قوالب ثابتة مكررة.
`;

    const userMessage = `
الاسم: ${name}
الوضع: ${activeMode === "organize" ? "تنظيم يوم ومهام وتراكمات" : "شرح وفهم وإجابة أسئلة"}
الرسالة الكاملة:
${prompt}
`;

    const modelsToTry = await getAvailableGroqModels(apiKey);
    let lastError = "تعذر الحصول على رد من نماذج Groq.";

    for (const model of modelsToTry) {
      const result = await callGroqModel(
        model,
        apiKey,
        systemInstruction,
        userMessage
      );
      if (result.text) {
        const suggestedTasks: { subject: string; title: string }[] = [];
        if (activeMode === "organize") {
          for (const line of result.text.split("\n")) {
            const trimmed = line.trim();
            if (trimmed.startsWith("- ")) {
              const clean = trimmed.slice(2).trim();
              const colonIdx = clean.indexOf(":");
              if (colonIdx > 0 && colonIdx < 25) {
                suggestedTasks.push({
                  subject: clean.slice(0, colonIdx).trim(),
                  title: clean.slice(colonIdx + 1).trim(),
                });
              } else if (clean.length > 2 && clean.length < 100) {
                suggestedTasks.push({ subject: "عام", title: clean });
              }
            }
          }
        }

        return NextResponse.json({
          reply: result.text,
          text: result.text,
          suggestedTasks,
          modelUsed: model,
        });
      }
      if (result.error) {
        lastError = result.error;
      }
      if (!result.modelNotFound) {
        break;
      }
    }

    return NextResponse.json({ error: lastError }, { status: 500 });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "حدث خطأ غير متوقع في الخادم." },
      { status: 500 }
    );
  }
}
