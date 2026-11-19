import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { action, studentName, dateStr, subjects, availableHours, backlogs, scheduleNotes, tasksSummary, totalMinutesToday } = body;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "مفتاح GEMINI_API_KEY غير مضبوط في إعدادات البيئة على الخادم." },
        { status: 500 }
      );
    }

    const baseRules = `
قواعد صارمة جداً:
1. استخدم الخطاب المذكر بشكل كامل ومتسق في كل العناوين والفقرات والكلمة الختامية (خاطب الطالب بصفته مذكراً: ابدأ، ركّز، ذاكر، حلّ، راجع، لا تؤجّل).
2. أخرج محتوى منظماً، واضحاً، واقعياً، ومشجعاً دون مبالغة مرهقة.
`;

    let promptText = "";

    if (action === "weekly_schedule") {
      promptText = `
${baseRules}
المطلوب: إعداد جدول أسبوعي دراسي منظم ومرتب للطالب "${studentName || "طالب"}" بناءً على بياناته التالية:
- المواد المطلوبة: ${subjects || "غير محدد"}
- الوقت المتاح يومياً/أسبوعياً: ${availableHours || "غير محدد"}
- المتراكمات: ${backlogs || "لا يوجد"}
- ملاحظات ومواعيد الدروس/المحاضرات: ${scheduleNotes || "لا يوجد"}

قسّم الأسبوع من السبت إلى الجمعة بوضوح، ووازن بين المواد الأساسية/الشرعية والمتراكمات والمراجعة وفترات الراحة، واذكر أولوية كل يوم باختصار عملي.
`;
    } else {
      promptText = `
${baseRules}
المطلوب: صياغة تقرير يومي احترافي للطالب "${studentName || "طالب"}" بتاريخ (${dateStr || "اليوم"}) بنفس هذا الهيكل المنظم، مع تطويره بإضافة نقطة تركيز لليوم التالي ومراعاة واقع المهام والوقت:

📋 تقرير الطالب ${studentName || "طالب"} | 📅 ${dateStr || "اليوم"}

👨🏻‍💻 المهام المطلوبة:
(اذكر المهام بوضوح)

ثم قسّم كل مهمة/مادة في فقرة مستقلة مرقمة أو معنونة تشرح كيف يذاكرها بعمق وفهم وتطبيق عملي، ثم:
⏰ ترتيب اليوم وإدارة الوقت
📵 عادات مهمة طول اليوم
🎯 نقطة تركيز لليوم التالي (بناءً على الضغط أو التراكم أو الوقت المسجل)
🌷 كلمة له:

بيانات الطالب والمهام لليوم:
- المواد / المهام المذكورة: ${subjects || tasksSummary || "مهام اليوم الدراسية"}
- الوقت المتاح / المسجل اليوم: ${availableHours || `${totalMinutesToday || 0} دقيقة مسجلة`}
- التراكمات أو النقاط الحرجة: ${backlogs || "لا يوجد"}
- ملاحظات إضافية من المنصة أو الملاحظات: ${scheduleNotes || tasksSummary || "لا يوجد"}
`;
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: promptText }] }],
          generationConfig: { temperature: 0.55 }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return NextResponse.json(
        { error: data?.error?.message || "تعذر توليد المحتوى من خدمة الذكاء الاصطناعي." },
        { status: response.status }
      );
    }

    const generatedText =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("")
        .trim() || "";

    return NextResponse.json({ text: generatedText });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "حدث خطأ غير متوقع في الخادم." },
      { status: 500 }
    );
  }
}
