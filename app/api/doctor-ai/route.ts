import { NextResponse } from "next/server";

const GROQ_MODEL = "llama-3.3-70b-versatile";

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "مفتاح GROQ_API_KEY غير مضبوط في متغيرات البيئة على Vercel." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const {
      action,
      studentName,
      dateStr,
      subjects,
      availableHours,
      backlogs,
      scheduleNotes,
      tasksSummary,
      totalMinutesToday,
    } = body || {};

    const normalizedAction =
      action === "weekly_schedule" ? "weekly_schedule" : "daily_report";
    const sName = studentName || "طالب";
    const dStr = dateStr || new Date().toISOString().slice(0, 10);
    const subj = subjects || tasksSummary || "مهام اليوم الدراسية";
    const hrs =
      availableHours || `${Number(totalMinutesToday) || 0} دقيقة مسجلة`;
    const bkl = backlogs || "لا يوجد";
    const notes = scheduleNotes || tasksSummary || "لا يوجد";
    const minsToday = Number(totalMinutesToday) || 0;

    const baseRules = `
قواعد صارمة جداً:
1. استخدم الخطاب المذكر بشكل كامل ومتسق في كل العناوين والفقرات والكلمة الختامية (خاطب الطالب بصفته مذكراً: ابدأ، ركّز، ذاكر، حلّ، راجع، لا تؤجّل).
2. أخرج محتوى شاملاً، منظماً، واضحاً، واقعياً، ومشجعاً دون إطالة مملة أو حشو.
3. لا تستخدم رموز النجوم ** كحروف ظاهرة في النص النهائي، ولا تعتمد على أي قوالب جاهزة مكررة.
`;

    const promptText =
      normalizedAction === "weekly_schedule"
        ? `
${baseRules}
المطلوب: إعداد جدول أسبوعي دراسي شامل ومنظم للطالب "${sName}" بناءً على:
- المواد المطلوبة: ${subj}
- الوقت المتاح: ${hrs}
- المتراكمات: ${bkl}
- ملاحظات ومواعيد الدروس/المحاضرات: ${notes}

قسّم الأسبوع من السبت إلى الجمعة بوضوح، ووازن بين المواد والمتراكمات والمراجعة والراحة، واذكر أولوية كل يوم بشكل عملي وواضح.
`
        : `
${baseRules}
المطلوب: صياغة تقرير يومي شامل للطالب "${sName}" بتاريخ (${dStr}) بهذا الهيكل:

📋 تقرير الطالب ${sName} | 📅 ${dStr}

👨🏻‍💻 المهام المطلوبة:
(اذكر المهام بوضوح)

ثم قسّم كل مهمة/مادة في فقرة مستقلة تشرح كيف يذاكرها بعمق وفهم وتطبيق عملي، ثم:
⏰ ترتيب اليوم وإدارة الوقت
📵 عادات مهمة طول اليوم
🎯 نقطة تركيز لليوم التالي
🌷 كلمة له:

البيانات:
- المواد / المهام: ${subj}
- الوقت المتاح / المسجل اليوم: ${hrs} (${minsToday} دقيقة مسجلة)
- المتراكمات: ${bkl}
- ملاحظات إضافية: ${notes}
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
              {
                role: "system",
                content:
                  "أنت مساعد أكاديمي وتحليلي ذكي ومباشر لمنصة متابعة دكتور عمر جمال، متخصص في إعداد جداول المذاكرة وتقارير المتابعة الدقيقة والعملية باللغة العربية.",
              },
              {
                role: "user",
                content: promptText,
              },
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
      const cleanText = rawText.replace(/\*\*/g, "");

      if (!cleanText) {
        return NextResponse.json(
          { error: "لم يرجع نموذج Groq أي محتوى نصي." },
          { status: 502 }
        );
      }

      return NextResponse.json({
        text: cleanText,
        reply: cleanText,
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
