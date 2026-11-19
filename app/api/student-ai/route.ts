import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { prompt, mode, studentName } = await req.json();

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return NextResponse.json({ error: "من فضلك اكتب رسالتك كاملة أولاً." }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "مفتاح GEMINI_API_KEY غير مضبوط في إعدادات البيئة على الخادم." },
        { status: 500 }
      );
    }

    const systemInstruction = `
أنت مساعد مذاكرة وتوجيه أكاديمي ذكي لطلاب الثانوية العامة (شعبة علمي علوم/رياضة والأزهر) في "منصة متابعة دكتور عمر جمال".
قواعد صارمة جداً:
1. خاطب الطالب دائماً بصيغة المذكر بوضوح واحترام وتشجيع (مثلاً: يا بطل، ركّز، ابدأ، افهم، راجع، خطط).
2. الطالب قد يرسل رسالته كاملة دفعة واحدة بكل تفاصيلها (سؤال معقد، نقطة واقفة في مادة علمية أو شرعية أو لغة، أو مهام وتراكمات ووقت متاح لتنظيمها). تعامل مع كل ما ذكره بدقة دون اختصار مخل.
3. إذا كان الطلب شرحاً أو إجابة سؤال: اشرح الفكرة خطوة بخطوة بوضوح، اربط القوانين أو المفاهيم أو الأدلة، نبه على الأخطاء الشائعة، واختم بسؤال قصير يختبر استيعابه.
4. إذا كان الطلب تنظيم يوم أو مهام أو تراكمات: قسّم الوقت لفترات تركيز واضحة وفترات راحة، حدد الأولويات، وفي نهاية ردك أضف قسماً بعنوان "مهام مقترحة:" وضع كل مهمة في سطر يبدأ بـ "- " (المادة: العنوان) ليسهل إضافتها لجدول مهامه.
`;

    const userMessage = `
الاسم: ${studentName || "طالب"}
الوضع المطلوب: ${mode === "organize" ? "تنظيم مهام / يوم / تراكمات" : "شرح وفهم وإجابة أسئلة"}
رسالة الطالب الكاملة:
${prompt}
`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: "user", parts: [{ text: userMessage }] }],
          generationConfig: { temperature: 0.5 }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: data?.error?.message || "تعذر الحصول على رد من خدمة الذكاء الاصطناعي." },
        { status: response.status }
      );
    }

    const replyText =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("")
        .trim() || "لم يتم استلام نص من النموذج.";

    const suggestedTasks: { subject: string; title: string }[] = [];
    const lines = replyText.split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith("- ")) {
        const clean = trimmed.slice(2).trim();
        const colonIdx = clean.indexOf(":");
        if (colonIdx > 0 && colonIdx < 25) {
          suggestedTasks.push({
            subject: clean.slice(0, colonIdx).trim(),
            title: clean.slice(colonIdx + 1).trim()
          });
        } else if (clean.length > 2 && clean.length < 100) {
          suggestedTasks.push({
            subject: "عام",
            title: clean
          });
        }
      }
    }

    return NextResponse.json({ reply: replyText, suggestedTasks });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "حدث خطأ غير متوقع في الخادم." },
      { status: 500 }
    );
  }
}
