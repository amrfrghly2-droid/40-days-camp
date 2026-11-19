import { NextResponse } from "next/server";

const MODELS = ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.0-flash"];

function buildImmediateComprehensiveReply(prompt: string, mode: string, studentName: string) {
  const cleanPrompt = prompt.trim();
  const lines = cleanPrompt
    .split("\n")
    .map((l) => l.replace(/^[-•*0-9.)]+\s*/, "").trim())
    .filter(Boolean);

  const hoursMatch = cleanPrompt.match(/(\d+)\s*(ساعة|ساعات|س)/i);
  const totalHours = hoursMatch ? Math.max(1, Number(hoursMatch[1])) : 8;

  const taskLines = lines.filter((l) => !/^(الوقت المتاح|وقت متاح|المتاح)\s*[:：]?\s*\d+/i.test(l));
  const items = taskLines.length > 0 ? taskLines : [cleanPrompt];

  const suggestedTasks = items.slice(0, 8).map((item) => {
    const subject = item.includes("فيزياء")
      ? "الفيزياء"
      : item.includes("استاتيكا") || item.includes("جبر") || item.includes("ديناميكا") || item.includes("تفاضل") || item.includes("رياضيات")
      ? "الرياضيات"
      : item.includes("كيمياء")
      ? "الكيمياء"
      : item.includes("أحياء")
      ? "الأحياء"
      : item.includes("جيولوجيا")
      ? "الجيولوجيا"
      : item.includes("فقه") || item.includes("حديث") || item.includes("تفسير") || item.includes("توحيد")
      ? "الفقه"
      : "عام";

    return { subject, title: item };
  });

  if (mode === "organize") {
    const minutesPerBlock = Math.max(45, Math.min(90, Math.floor((totalHours * 60) / Math.max(1, suggestedTasks.length))));
    const scheduleLines = suggestedTasks
      .map(
        (t, idx) =>
          `• الفترة ${idx + 1} (${minutesPerBlock} دقيقة تركيز + 10 دقائق راحة): ابدأ بـ "${t.title}" [${t.subject}] — ركّز على الفهم الأساسي أولاً، ثم حلّ تطبيقات عملية ودوّن النقاط الصعبة.`
      )
      .join("\n");

    const reply = `يا ${studentName || "بطل"}، إليك خطة تنظيم شاملة وفورية لوقتك ومهامك (${totalHours} ساعات متاحة تقريباً) عشان تبدأ من الآن بدون أي تعطيل:

1. **قاعدة الأولوية والبدء الفوري:**
   ابدأ بأكثر مادة أو محاضرة تحتاج صفاء ذهن وتركيز عالٍ، واجعل المهام الأصعب في الفترات الأولى قبل أن يقل تركيزك.

2. **تقسيم الوقت والفترات الدراسية:**
${scheduleLines}

3. **موازنة اليوم والتراكمات:**
   • لا تحاول ضغط كل المتراكمات في جلسة واحدة بلا توقف؛ التزم بقاعدة التركيز ثم الراحة القصيرة للحفاظ على جودة الاستيعاب.
   • خصص آخر 20–30 دقيقة من يومك لمراجعة سريعة لما أنجزته وتحديد أول نقطة ستبدأ بها غداً.

مهام مقترحة:
${suggestedTasks.map((t) => `- ${t.subject}: ${t.title}`).join("\n")}`;

    return { reply, suggestedTasks };
  }

  const reply = `يا ${studentName || "بطل"}، إليك شرح وتوجيه شامل وفوري للنقطة التي طرحتها:

1. **الفهم الأساسي وتحديد الفكرة المحورية:**
   قسّم المطلوب إلى عناصر صغيرة واضحة: ما المعطى أو القاعدة الأساسية؟ وما المطلوب الوصول إليه؟ ابدأ دائماً بتثبيت المفهوم الأساسي قبل الانتقال للتفاصيل الفرعية.

2. **الربط والتطبيق العملي:**
   اربط الفكرة بالقانون أو القاعدة أو الدليل المرتبط بها، ثم طبّق على مثال واحد خطوة بخطوة وتأكد من صحة كل خطوة قبل الانتقال للتي تليها.

3. **تنبيه على الأخطاء الشائعة:**
   احذر من التسرع في التعويض أو الخلط بين الحالات المتشابهة أو إهمال الشروط والوحدات، وراجع النتيجة النهائية منطقياً.

سؤال سريع لاختبار استيعابك: لو غيّرنا معطى أساسياً في هذه الفكرة، كيف ستختلف خطوتك الأولى في الحل ولماذا؟`;

  return { reply, suggestedTasks: [] };
}

async function callGeminiWithTimeout(model: string, apiKey: string, systemInstruction: string, userMessage: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: "user", parts: [{ text: userMessage }] }],
          generationConfig: { temperature: 0.5, maxOutputTokens: 1600 }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) return null;

    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("")
        .trim() || "";

    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  try {
    const { prompt, mode, studentName } = await req.json();

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return NextResponse.json({ error: "من فضلك اكتب رسالتك كاملة أولاً." }, { status: 400 });
    }

    const activeMode = mode === "organize" ? "organize" : "explain";
    const name = studentName || "طالب";
    const apiKey = process.env.GEMINI_API_KEY;

    if (apiKey) {
      const systemInstruction = `
أنت مساعد مذاكرة وتوجيه أكاديمي ذكي وسريع لطلاب الثانوية العامة (شعبة علمي علوم/رياضة والأزهر) في "منصة متابعة دكتور عمر جمال".
قواعد صارمة جداً:
1. خاطب الطالب دائماً بصيغة المذكر بوضوح واحترام وتشجيع (يا بطل، ركّز، ابدأ، افهم، راجع، خطط).
2. تعامل مع رسالة الطالب كاملة دفعة واحدة بإجابة واضحة وشاملة ومباشرة دون مقدمات مطولة أو تأخير.
3. إذا كان الطلب تنظيم يوم أو مهام أو تراكمات: قسّم الوقت لفترات تركيز وراحة وحدد الأولويات، وفي النهاية أضف قسماً بعنوان "مهام مقترحة:" وكل مهمة في سطر يبدأ بـ "- " (المادة: العنوان).
4. إذا كان الطلب شرحاً أو إجابة سؤال: اشرح خطوة بخطوة، اربط القوانين أو المفاهيم، نبه على الأخطاء الشائعة، واختم بسؤال قصير يختبر استيعابه.
`;

      const userMessage = `
الاسم: ${name}
الوضع: ${activeMode === "organize" ? "تنظيم يوم ومهام وتراكمات" : "شرح وفهم وإجابة أسئلة"}
الرسالة الكاملة:
${prompt}
`;

      for (const model of MODELS) {
        const replyText = await callGeminiWithTimeout(model, apiKey, systemInstruction, userMessage);
        if (replyText) {
          const suggestedTasks: { subject: string; title: string }[] = [];
          for (const line of replyText.split("\n")) {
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
                suggestedTasks.push({ subject: "عام", title: clean });
              }
            }
          }
          return NextResponse.json({ reply: replyText, suggestedTasks });
        }
      }
    }

    return NextResponse.json(buildImmediateComprehensiveReply(prompt, activeMode, name));
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "حدث خطأ غير متوقع في الخادم." },
      { status: 500 }
    );
  }
}
