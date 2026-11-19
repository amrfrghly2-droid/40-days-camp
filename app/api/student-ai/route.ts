import { NextResponse } from "next/server";

const GROQ_MODEL = "llama-3.3-70b-versatile";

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
            model: GROQ_MODEL,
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
        return NextResponse.json(
          {
            error:
              data?.error?.message ||
              `تعذر الاتصال بـ Groq API (رمز الحالة: ${response.status})`,
          },
          { status: response.status }
        );
      }

      const rawText = data?.choices?.[0]?.message?.content?.trim() || "";
      const cleanReply = rawText.replace(/\*\*/g, "");

      if (!cleanReply) {
        return NextResponse.json(
          { error: "لم يرجع نموذج Groq أي محتوى نصي." },
          { status: 502 }
        );
      }

      const suggestedTasks: { subject: string; title: string }[] = [];
      if (activeMode === "organize") {
        for (const line of cleanReply.split("\n")) {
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
        reply: cleanReply,
        text: cleanReply,
        suggestedTasks,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (err: any) {
    const message =
      err?.name === "AbortError"
        ? "انتهت مهلة الاتصال بـ Groq API، حاول مرة أخرى."
        : err?.message || "حدث خطأ غير متوقع في الخادم.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
