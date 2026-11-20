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
  systemContent: string,
  userContent: string
): Promise<{ text?: string; error?: string; modelNotFound?: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);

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
          max_tokens: 3600,
          messages: [
            { role: "system", content: systemContent },
            { role: "user", content: userContent },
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
    const cleanText = rawText
      .replace(/\*\*/g, "")
      .replace(/^#+\s*/gm, "")
      .trim();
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
2. اكتب محتوى غنياً، تفصيلياً، ووافياً بكلمات واضحة ومرتبة دون اختصار مخل أو كلام عام مختصر، مع الالتزام بكل البيانات المرسلة وعدم اختراع مواد أو مواعيد غير موجودة في البيانات إلا كإرشاد عملي واضح.
3. ممنوع استخدام رموز النجوم ** أو علامات الشباك # أو جداول Markdown ذات الرموز | و ---. نظّم الأيام والفقرات بأسطر وعناوين عربية واضحة وسهلة القراءة.
`;

    const promptText =
      normalizedAction === "weekly_schedule"
        ? `
${baseRules}
المطلوب: إعداد جدول أسبوعي دراسي مفصل وشامل للطالب "${sName}" بناءً على البيانات التالية:
- المواد المطلوبة: ${subj}
- الوقت المتاح: ${hrs}
- المتراكمات: ${bkl}
- ملاحظات ومواعيد الدروس/المحاضرات: ${notes}

اكتب خطة أسبوعية متكاملة من السبت إلى الجمعة تشمل:
- توزيع واضح ومفصل لكل يوم من السبت إلى الجمعة حسب المواد والمتراكمات والوقت المتاح.
- طريقة عملية للتعامل مع المتراكمات والمراجعة والحل والتثبيت دون إرهاق.
- فترات راحة وتوازن أسبوعي وتنبيهات مهمة للطالب.
`
        : `
${baseRules}
المطلوب: صياغة تقرير يومي تفصيلي ووافٍ للطالب "${sName}" بتاريخ (${dStr}) بهذا الهيكل الكامل:

📋 تقرير الطالب ${sName} | 📅 ${dStr}

👨🏻‍💻 المهام المطلوبة:
(اذكر المهام بوضوح وتفصيل)

ثم قسّم كل مهمة أو مادة في فقرة مستقلة تشرح بعمق كيف يذاكرها ويربط أفكارها ويحل عليها، ثم أضف الأقسام التالية بتفصيل واضح:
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

    const systemContent =
      "أنت مساعد أكاديمي وتحليلي ذكي لمنصة متابعة دكتور عمر جمال، متخصص في إعداد جداول المذاكرة التفصيلية وتقارير المتابعة الشاملة والعملية باللغة العربية.";

    const modelsToTry = await getAvailableGroqModels(apiKey);
    let lastError = "تعذر الحصول على رد من نماذج Groq.";

    for (const model of modelsToTry) {
      const result = await callGroqModel(
        model,
        apiKey,
        systemContent,
        promptText
      );
      if (result.text) {
        return NextResponse.json({
          text: result.text,
          reply: result.text,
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
