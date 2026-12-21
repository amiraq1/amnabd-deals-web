# AMNABD — Final Engineering Closure & Trust Assurance Report

- **Date:** 2026-12-21
- **Repository:** `https://github.com/amiraq1/amnabd-deals-web`
- **Production:** `https://amnabd.com/`
- **Baseline `main` commit:** `73f39a5e05ad3c63f2456ec65957058edf6f970f` (merge of PR #130, `2026-12-21T12:38:42Z`)
- **Report PR:** #137 (`agent/final-closure-report`)
- **Revision (2026-12-21, after independent review):** PR #131 and PR #134 were updated to address the two merge-blocking review findings. PR #132's description now records 56 source failures from the latest run and notes that 55 came from the earlier run. This revision adds the latest CI runs and documents the 368-versus-354 offer-count difference.
- **Revision (2026-12-21, final verification):** PR and CI state re-read from GitHub after the review fixes. Branch protection was checked both through public branch metadata and through the authenticated GitHub integration. PR #137 head and CI run updated. Verdict unchanged.
- **Execution mode:** Read-only production/DNS checks, independent branches and PRs, local/CI tests. No production database writes, no SQL/DDL/migrations applied to production, no RLS/schema changes, no DNS/CAA/DS/Cloudflare/registrar changes, no merge or deployment, and `AGENTS.md` was not modified.
- **Secret handling:** Only the public Supabase URL and publishable key already embedded in the production JavaScript bundle were used for read-only REST checks. No service-role key, private key, or secret was printed or committed.
- **Limitation:** This is an engineering and operations closure report, not a legal compliance opinion.

---

## A. Executive Summary

تم تنفيذ أعمال الإغلاق الآمنة على ستة فروع مستقلة، وكل فرع له Pull Request مفتوح للمراجعة. لم يدمج الوكيل أي PR ولم ينشر أي تغيير إلى الإنتاج. الحالة العامة: **العناصر القابلة للتحقق والإصلاح البرمجي أُنجزت واختُبرت، لكن بنوداً جوهرية تبقى معلقة على إجراءات مالك أو صلاحيات خارجية.**

**ما أُغلق أو أُصلح في الفروع (وليس بعد في الإنتاج):**

- **PR-A (#131):** تصحيح ادعاء Anthropic المتعارض مع المصدر الرسمي، وإعداد تحديث SQL للمالك لسجلّين، مع اختبارات ومراجعة ادعاءات موثقة. التحديث يسجل جميع الحقول غير المعلومة في `review.unknown_fields`، ويمثل البلدان كغير معلومة بدلاً من حصر العراق، ويعمل داخل معاملة ترفض إلا إذا حدّث سجلين بالضبط. الإنتاج ما زال يحمل البيانات القديمة حتى يطبّق المالك التحديث ويدمج وينشر.
- **PR-B (#132):** تقوية طابور المراجعة بإضافة `deadline_conflicts` وتشغيل أسبوعي دوري للقراءة فقط، دون أي كتابة أو تغيير تلقائي لحالة العروض.
- **PR-C (#133):** مسار triage محلي للبلاغات من تصدير بصلاحية المالك، لا يطبع الملاحظات ولا يتصل بالشبكة، مع Runbook واضح، وتصحيح رسالة تكرار البلاغ.
- **PR-D (#134):** إشارات حداثة المراجعة مبنية على الأدلة المسجلة فقط، مع منع تحويل التاريخ المفقود أو غير الصالح أو الحالة السلبية إلى شارة تحقق. أُصلح عدم الرجوع إلى `reviewed_on` عندما يكون `verified_on` موجوداً لكنه تالف. الفحص البصري المحلي عند 320px بالعربية RTL والإنجليزية LTR نجح بلا تجاوز أفقي.
- **PR-E (#135):** تشديد CSP بإزالة مصدري صور خارجيين غير مستخدمين، وإضافة إفصاح عن ذاكرة عامل الخدمة، وخريطة تدفق بيانات مع مراجع رسمية.
- **PR-F (#136):** إضافة فحص whitespace إلى CI واختبارات حارسة لشروط النشر والعزل، وتوثيق بوابات الإصدار.
- **PR #137 (هذا التقرير):** تقرير الإغلاق النهائي بالأدلة.

**ما بقي غير مغلق:**

- تصحيح Anthropic لم يُطبَّق على قاعدة الإنتاج، ولا يمكن للوكيل كتابة الإنتاج.
- حالة مخطط وRLS وtrigger جدول `deal_reports` في الإنتاج غير مثبتة بالكامل؛ قراءة anon تعيد `401 / 42501`. لا توجد مدة احتفاظ محددة.
- 298 مراجعة قديمة أو مفقودة، و56 فشل جلب مصدر، و9 ملاحظات نافذة تاريخ، و5 تعارضات `ends_at` تحتاج مراجعة بشرية.
- DNSSEC غير مفعّل: لا DS ولا DNSKEY. CAA موجود. لم تُجرَ أي تغييرات DNS.
- الظهور الفعلي لبيانات Cloudflare Web Analytics في اللوحة يحتاج صلاحية المالك.
- حماية الفرع `main`: بيانات GitHub تعرض `protected: true`، والفحص عبر تكامل GitHub (2026-12-21) أظهر مراجعة واحدة مطلوبة (`required_approving_review_count=1`)، لكن **لا توجد required status checks** (`required_status_checks.checks=[]` و`contexts=[]`)، وforce-push والحذف محظوران، و`enforce_admins=false`، ولا توجد rulesets. المحاولات السابقة لقراءة التفاصيل عبر API العام أعادت `401`، والمحاولات السابقة عبر التكامل أُبلغ عنها بـ`403 Resource not accessible by integration`؛ القراءة الحالية للتكامل نجحت. `protected=true` وحده لا يثبت وجود required checks، والفحص الحالي يثبت غيابها.
- المراجعة القانونية واعتماد مدة الاحتفاظ بالبلاغات من المالك.

**فرق عدد العروض:** سجّل الطابور **368** سجلاً من القراءة العامة، بينما ذكرت مراجعة مستقلة أن نتيجة البحث في الموقع تعرض **354** عرضاً. القراءة العامة الحالية أعادت 368 سجلاً، و`validateDeals` قبلت 368 (0 مرفوض)؛ لذلك لا يفسر رفض التحقق الفرق، ويُوثق كما هو دون افتراض تطابق العددين (القسم F).

**الحكم النهائي في القسم M:** `PARTIALLY CLOSED — VERIFIED ITEMS COMPLETE, BLOCKERS REMAIN`.

---

## B. Closure Matrix

| Finding | Previous state | Current verified state | Evidence | Remaining action |
| --- | --- | --- | --- | --- |
| P0 Anthropic API starter-credit accuracy | ادعاء رصيد مجاني للحسابات الجديدة منشور | **PARTIAL / FIXED IN PR-A، NOT DEPLOYED** — المصدر الرسمي يناقض الادعاء؛ التصحيح جاهز في PR #131 مع `unknown_fields` كاملة، و`eligibility.countries` غير معلومة، وحارس معاملة يرفض إلا تحديث سجلين بالضبط؛ الإنتاج ما زال على البيانات القديمة | `docs/source-reviews/2026-12-21-anthropic-api-offer-accuracy.md` و`supabase/updates/2026-12-21-correct-anthropic-starter-credit.sql` في PR #131؛ run `50820593977` success؛ قراءة REST للإنتاج أظهرت حالة المراجعة القديمة | المالك يراجع SQL المحدث ويطبقه عبر مسار معتمد (سيفشل بأمان إن لم يجد سجلين)، يدمج #131، ينشر، ثم يتحقق من الصفحتين |
| P1 Review queue tooling | أداة قراءة فقط بدون تصنيف تعارضات مواعيد ولا تشغيل دوري | **FIXED IN PR-B** — الأداة تسجل `deadline_conflicts`، والـ workflow أسبوعي/يدوي للقراءة فقط، ولا كتابة إلى Supabase | PR #132؛ تشغيل حي `--as-of 2026-12-21`: 368 عرض، 0 كتابة | دمج #132 وتعيين مسؤول للمراجعة البشرية |
| P1 Review queue backlog | مراجعات قديمة وفشل مصادر | **PARTIAL** — 298 مراجعة stale (137 مفقود/غير صالح + 161 أقدم من 30 يوماً)، 56 فشل جلب، 9 نافذة تاريخ، 5 تعارضات موعد | تشغيل الأداة الحي 2026-12-21 وحفظ الناتج في `/tmp/amnabd-review-queue-final.json` | مراجعة بشرية للعناصر؛ لا تغيير تلقائي |
| Offer count 368 vs 354 | الطابور سجّل 368 بينما عرض الموقع 354 | **DOCUMENTED / DIFFERENCE NOT REPRODUCED** — REST العام يعيد 368 سجلاً و`validateDeals` تقبل 368 (0 مرفوض، 1303 حقول مُطبَّعة)؛ الفرق ليس من رفض التحقق في العميل | قراءة REST عامة 2026-12-21؛ اختبار `validateDeals` محلياً على 368 سجلاً | المالك يحدد حالة البحث/الفلتر إن لزم؛ لا يُفترض تطابق العددين |
| P1 User reports submission | إرسال البلاغات عبر `POST /rest/v1/deal_reports` | **VERIFIED IN CODE + TESTS** — سبب، slug، ملاحظة ≤280، honeypot، cooldown 24 ساعة، مهلة 8 ثوانٍ، فشل HTTP لا يُسجل نجاحاً، مسودة sessionStorage، رسائل ثنائية اللغة | `src/lib/dealReports.ts`، `src/components/ReportDealBox.tsx`، PR #133؛ اختبارات report-a11y/triage | دمج #133؛ التحقق من بلاغ حقيقي عبر مسار آمن دون كتابة اختبارية |
| P1 User reports production schema / RLS / trigger | تقرير سابق بانحراف إنتاجي | **PARTIAL / BLOCKED** — قراءة anon تعيد `401` و`42501 permission denied for table deal_reports`؛ الجدول موجود ككائن يرفض SELECT العام، لكن الأعمدة والقيود والسياسات والـ trigger الفعلية غير متحققة | قراءة REST عامة 2026-12-21؛ `docs/audits/2026-12-supabase-migration-drift-report.md` | المالك ينفذ استعلامات القراءة فقط في Runbook ويرسل النتائج |
| P1 Reports reviewer workflow | لا مسار محلي آمن للـ triage | **PARTIAL / DESIGNED IN PR-C** — أداة محلية للبيانات الوصفية فقط، لا تطبع `note`، لا شبكة، ولا تمنح anon قراءة | PR #133؛ `scripts/reports-triage.mjs`، `docs/reports-operations-runbook.md`، اختبارات 9/9 | دمج #133؛ تعيين مراجع؛ تنفيذ التصدير بصلاحية المالك |
| P1 Reports retention | غير محددة في الكود أو السياسة | **BLOCKED — OWNER DECISION REQUIRED** — لا مدة احتفاظ ولا آلية حذف/أرشفة تلقائية؛ الاقتراح 90 يوماً غير معتمد وغير مطبق | `docs/reports-operations-runbook.md`؛ `PrivacyPolicyPage.tsx` | المالك يعتمد المدة ومسار الحذف/الأرشفة؛ تنفيذ منفصل بموافقة |
| P1 Deal freshness indicators | توجد تواريخ مراجعة وحقول unknown لكن بلا إشارة حالة مرئية | **IMPLEMENTED IN PR-D، NOT MERGED؛ VISUAL CHECK PASSED ON FIXTURE** — حالات: Recently verified / Verification overdue / Information under review / Some conditions unknown؛ `verified_on` التالف لا يسقط إلى `reviewed_on` | PR #134؛ اختبارات 8/8؛ `npm run typecheck` و`lint` ناجحان؛ run `50820766680` success؛ فحص بصري 320px RTL/LTR على بناء fixture بلا تجاوز أفقي | دمج #134؛ معاينة بصرية على الإنتاج بعد النشر |
| P1/P2 Privacy & data flow | CSP يسمح بمصدري صور خارجيين؛ سياسة لا تذكر عامل الخدمة صراحةً | **PARTIAL / FIXED IN PR-E** — CSP أصبح `img-src 'self' data:`؛ أضيف إفصاح عامل الخدمة؛ خريطة تدفق بيانات مع مراجع رسمية | PR #135؛ اختبارات 16/16؛ سياسة الخصوصية AR/EN | دمج #135؛ معالجة الاحتفاظ بالبلاغات؛ مراجعة قانونية |
| P2 DNSSEC & CAA | CAA مضبوط سابقاً، DNSSEC/DS/DNSViz غير مثبتة | **PARTIAL / BLOCKED** — CAA موجود للـ apex وwww؛ DS وDNSKEY فارغان من 1.1.1.1 و8.8.8.8؛ لا AD؛ شهادة TLS صالحة؛ DNSSEC غير مفعّل | `dig` 2026-12-21؛ OpenSSL؛ DNSViz أعاد صفحة بها أخطاء ولم يُعتمد كإثبات نجاح | المالك يفعّل DNSSEC في Cloudflare ويضيف DS لدى المسجل ثم يتحقق |
| P2 Cloudflare Analytics | beacon موجود بعد PR #130 | **PARTIAL / BLOCKED ON DASHBOARD** — beacon واحد في HTML الإنتاج، محمّل، وأرسل `POST /cdn-cgi/rum → 204`، بلا cookies؛ ظهور البيانات في اللوحة غير متحقق | فحص إنتاج + متصفح سابق 2026-12-21؛ HTML الإنتاج الحالي يحتوي beacon واحداً؛ PR #130 مدمج | المالك يتحقق من لوحة Cloudflare؛ لا ادعاء وصول بيانات بدون ذلك |
| P2 CI/CD & release | بوابات موجودة لكن لا فحص whitespace في CI ولا اختبارات حارسة | **PARTIAL / FIXED IN PR-F** — whitespace ضمن `verify`، اختبارات تحرس عزل PR والإنتاج، تشغيلات PR لا تنشر (`deploy skipped`)، تشغيل main ناجح | PR #136؛ run `50811330884` success؛ PR #131–#137 runs success؛ main `50802450704` success | دمج #136؛ إضافة required status checks (انظر صف حماية `main`) |
| P2 Main branch protection | غير متحققة؛ طلبات سابقة أعادت `401`/`403` | **VERIFIED (settings read) — GAP REMAINS** — `protected=true`؛ مراجعة واحدة إلزامية؛ required status checks فارغة؛ force-push والحذف محظوران؛ `enforce_admins=false`؛ لا rulesets | GitHub API عبر التكامل 2026-12-21؛ run/write tests لا تُظهر قواعد required checks | المالك يضيف `verify` و`validate-migrations` و`build` كـ required checks |
| Issue #51 | مفتوحة | **OPEN / NOT CLOSED** — لم يُعلق عليها ولم تُغلق؛ DNSSEC لا يزال غير مفعّل | GitHub API: state=open، comments=1، updated_at=2026-11-16T19:17:47Z | إبقاءها مفتوحة حتى أدلة DNSSEC الكاملة |
| Production Supabase migration drift | تقرير سابق بانحراف | **NOT VERIFIED** — لم تُنفذ استعلامات إنتاجية جديدة غير القراءة العامة المسموحة؛ لا إصلاح | تقرير الانحراف السابق + `401/42501` على `deal_reports` | فحص إنتاجي قراءة فقط ثم هجرة تصحيحية منفصلة بعد staging وموافقة |

---

## C. Security & Privacy

### الحدود المنفذة

- لم تُجرَ أي كتابة إنتاجية، ولا SQL/DDL/migrations، ولا تغيير RLS أو صلاحيات.
- لم تُستخدم مفاتيح Service Role. القراءة العامة استخدمت publishable key الظاهر أصلاً في حزمة الإنتاج.
- لم تُطبع الأسرار أو قيم المفاتيح في السجلات أو التقرير.
- لم تُعدّل إعدادات DNS أو CAA أو DS أو Cloudflare أو المسجل.
- `AGENTS.md` غير معدّل.

### CSP والطلبات الخارجية

- **الإنتاج الحالي (`73f39a5`):** `script-src 'self' https://static.cloudflareinsights.com`، `connect-src 'self' https://*.supabase.co https://cloudflareinsights.com`، `style-src 'self'`، `font-src 'self'`، لكن `img-src` ما زال يذكر `https://cdn.simpleicons.org` و`https://www.google.com/s2/`.
- **PR-E (#135):** يضيق `img-src` إلى `'self' data:` فقط لأن `DealIcon` يعرض حروفاً محلية، مع إضافة اختبار يمنع عودة المضيفين الخارجيين. لا يتغير هذا في الإنتاج قبل الدمج والنشر.
- لا `unsafe-inline` ولا `unsafe-eval` في CSP، والخطوط مستضافة محلياً، ولا تُحمّل صور أيقونات خارجية.
- فحص المتصفح السابق على الإنتاج وجد: beacon واحد، `POST https://cloudflareinsights.com/cdn-cgi/rum` أعاد `204`، لا cookies، والتخزين المحلي يحتوي `amnabd-lang` فقط، ولا صور بعيدة.
- سياسة الخصوصية تذكر: Supabase، البلاغات، الأيقونات المحلية، Cloudflare DNS، GitHub Pages، الخطوط المحلية، التخزين المحلي، Cloudflare Web Analytics بدون cookies، وغياب مدة الاحتفاظ بالبلاغات.
- PR-E يضيف إفصاحاً أن عامل الخدمة يخزّن ملفات ثابتة فقط (سكربتات، خطوط، صفحة offline) ولا يخزّن استجابات Supabase أو محتوى العروض الديناميكي أو الملاحظات.

### خريطة تدفق البيانات (ملخص)

التفاصيل الكاملة في `docs/privacy-data-flow-map.md` ضمن PR #135:

| Data | Destination | Purpose | Retention | Disclosed? |
| --- | --- | --- | --- | --- |
| `amnabd-lang` | `localStorage` على الجهاز | تفضيل اللغة | حتى مسح بيانات الموقع | نعم |
| `amnabd_saved_deals_v1` + `amnabd-favorites` | `localStorage` | قائمة العروض المحفوظة | حتى الحذف/المسح | نعم |
| `amnabd_reported_slugs_v1` + legacy | `localStorage` | مهلة تكرار البلاغ 24 ساعة | تُستبعد الأقدم من 24 ساعة وتُنظف عند الكتابة التالية أو المسح | نعم |
| `amnabd:report-draft:<slug>` | `sessionStorage` | حفظ مسودة البلاغ | تُحذف بعد النجاح أو مسح الحقل أو انتهاء الجلسة | نعم |
| `deal_slug`, `reason`, `note` ≤280 | Supabase `deal_reports` | مراجعة البلاغات | **غير محددة**؛ لا حذف/أرشفة تلقائية | نعم، مع ذكر عدم التحديد |
| بيانات اتصال تقنية (IP/User-Agent/headers) | Supabase، GitHub Pages، Cloudflare | تقديم الطلب/الاستضافة/الأمان | حسب سياسات المزودين | نعم كبيانات اتصال تقنية |
| مقاييس Cloudflare Web Analytics | `cloudflareinsights.com/cdn-cgi/rum` | قياس زيارات وأداء مجمّع | 7 أيام غير معاينة ثم تجميع بحدود 10% للتخزين طويل الأمد حسب FAQ الرسمي | نعم |
| ذاكرة عامل الخدمة الثابتة | Cache Storage في المتصفح | عمل الموقع دون اتصال | تُستبدل مع النشر أو المسح | نعم بعد PR-E |

### القيود

- لا يُثبت هذا التقرير الامتثال القانوني الكامل (GDPR أو غيره)؛ يلزم مراجعة قانونية مختصة.
- مدة الاحتفاظ ببيانات البلاغات غير معتمدة، وممارسة الإنتاج الفعلية غير معلومة.
- صلاحية الإنتاج الكاملة لـ Supabase (schema/RLS/trigger) غير متحققة؛ تم إثبات رفض SELECT العام فقط.
- حماية الفرع `main`: الإعدادات قابلة للقراءة الآن عبر التكامل، لكن required status checks غير مفعّلة؛ فحص التفاصيل عبر API العام غير المصادق أعاد `401`.

---

## D. Content Integrity

### Anthropic — الحالة والمصادر

- الصفحة المستهدفة: `https://amnabd.com/deal/anthropic-api-starter-credit` والسجل المرتبط `claude-api-free-trial-credits-new-users`.
- **المصدر الرسمي:** `https://platform.claude.com/docs/en/about-claude/pricing` (تاريخ الوصول `2026-12-21T13:00Z`) ينص على أن Claude API لا يوفّر طبقة مجانية أو تجربة ذاتية الخدمة، وأن الحسابات الجديدة لا تتضمن أرصدة مجانية، وأن شراء الأرصدة المدفوعة يبدأ من 5 دولارات أمريكية.
- **مناطق الدعم:** `https://platform.claude.com/docs/en/api/supported-regions` يدرج العراق ضمن مناطق API المدعومة؛ هذا يثبت أهلية الوصول إلى API فقط ولا يثبت وجود رصيد مجاني.
- **التحقق من الهاتف:** مقال Anthropic الرسمي يذكر اشتراط رقم هاتف من موقع مدعوم لإنشاء حساب Claude؛ لا يذكر عرض رصيد API مجاني.
- **نتيجة مصفوفة الادعاءات:** ادعاء الرصيد المجاني للحسابات الجديدة **CONTRADICTED**؛ ادعاء أن 5 دولارات رصيد مجاني **CONTRADICTED** (هو حد أدنى لشراء أرصدة مدفوعة)؛ مدة صلاحية 14 يوماً **UNKNOWN/NOT SUPPORTED**؛ عدم الحاجة إلى بطاقة **NOT SUPPORTED**؛ دعم العراق للـ API **DIRECTLY VERIFIED**؛ التحقق بالهاتف **DIRECTLY VERIFIED**.
- **حالة الإنتاج:** قراءة REST العامة الحالية وجدت السجلين ما زالا يحملان حالة المراجعة القديمة:
  - `anthropic-api-starter-credit`: `verification_status=supported`, `reviewed_on=2026-10-21`, `verified_on=2026-10-21`.
  - `claude-api-free-trial-credits-new-users`: `verdict=verified`, `verification_status=supported`, `reviewed_on=2026-11-15`, `verified_on=2026-11-15`.
- **الإجراء الجاهز:** PR #131 يضيف `supabase/updates/2026-12-21-correct-anthropic-starter-credit.sql` لتحديث السجلين فقط (بدون INSERT/DELETE)، مع جعل العرض منتهياً وغير مدعوم (`status=expired`, `review.offer_status=expired`, `review.verdict=unsupported`) وإزالة ادعاء الرصيد المجاني وعدم اختراع قيمة بديلة. الملف لم يُطبق على الإنتاج.

### بقية العروض

- التشغيل الحي لطابور المراجعة في 2026-12-21 فحص **368** عرضاً و**565** مصدراً:
  - **298** مراجعة تحتاج تحديثاً: 137 تاريخ مفقود/غير صالح + 161 أقدم من 30 يوماً.
  - **56** فشل جلب مصدر (تُعامل كإشارة مراجعة، وليست دليل انتهاء).
  - **9** حالات نص نافذة تاريخ بدون `ends_at` صالح.
  - **5** تعارضات موعد: `ends_at` منقضٍ بينما الحالة المسجلة ليست `expired`.
- لم تُغيَّر حالة أي عرض تلقائياً. هذه أعداد لحظية تحتاج مراجعة بشرية ولا تعني أن كل عنصر أُصلح.

---

## E. User Reports

### الإرسال (Submission)

تم فحص `src/lib/dealReports.ts` و`src/components/ReportDealBox.tsx` واختباراتهما:

- سبب البلاغ يجب أن يكون من القيم الأربع المعرفة (`expired`, `card_changed`, `terms_changed`, `broken_link`).
- `deal_slug` يُنقّى ويجب أن يكون طوله بين 2 و120 حرفاً.
- الملاحظة اختيارية، تُقص إلى 280 حرفاً كحد أقصى.
- حقل honeypot يرد بصمت `blocked_bot` دون إرسال.
- cooldown محلي 24 ساعة لكل عرض، ويُخزن فقط بعد نجاح HTTP 2xx.
- مهلة الطلب 8 ثوانٍ عبر `AbortSignal.timeout` عند توفرها.
- فشل HTTP أو الشبكة يعيد `ok: false` ولا يسجل العرض كمرسل، وتظهر واجهة فشل ثنائية اللغة.
- المسودة تُحفظ في `sessionStorage` وتُحذف بعد النجاح.
- اختبارات `tests/report-a11y.test.mjs` و`tests/reports-triage.test.mjs`: 9/9 PASS.
- رسالة البلاغ المكرر في PR-C توضح أنه لم يُسجل بلاغ جديد بدلاً من ادعاء تخزين جديد.

### الحفظ والمخطط الإنتاجي

- قراءة anon الحية على `/rest/v1/deal_reports?select=*&limit=1` أعادت:
  - HTTP `401`
  - SQLSTATE `42501`
  - `permission denied for table deal_reports`
- هذا يثبت وجود الجدول ككائن ترفض القراءة العامة منه، ولا يثبت الأعمدة أو القيود أو سياسات RLS أو trigger/throttle الفعلية. تقرير الانحراف السابق يذكر اختلافات محتملة (`note <= 500`، غياب enum للسبب، `WITH CHECK (true)`، غياب FK لـ `deal_slug`).
- لم يُنفذ أي INSERT اختباري في الإنتاج، ولا يمكن الجزم بأن البلاغات الحقيقية تصل إلى صفوف دون تحقق من جهة المالك عبر مسار آمن.

### مسار المراجع (Reviewer workflow)

- PR #133 يضيف `scripts/reports-triage.mjs`: أداة محلية تقرأ ملف JSON مُصدَّراً بصلاحية المالك، تجمّع البلاغات حسب العرض والسبب، وتتجاهل `note` ولا تطبعه، ولا تتصل بالشبكة أو Supabase.
- أضيف أمر `npm run reports:triage`.
- لا لوحة إدارية عامة، ولا صلاحية SELECT لـ anon، ولا عرض لملاحظات المستخدمين للعامة.
- Runbook يحدد استعلامات قراءة فقط للمالك وتنشئة مراجعة منفصلة عن سجل العروض العام.

### الاحتفاظ (Retention)

- الكود الحالي لا يحدد مدة احتفاظ ولا يحتوي حذفاً أو أرشفة تلقائية.
- سياسة الخصوصية تقول صراحةً إن مدة الاحتفاظ بالبلاغات المرسلة إلى Supabase غير محددة.
- الاقتراح في Runbook: **90 يوماً** ثم حذف أو إخفاء هوية، مع مراجعة أسبوعية. هذا **اقتراح فقط** يحتاج موافقة المالك وتنفيذاً منفصلاً بعد مراجعة الخصوصية والنسخ الاحتياطي.
- الحالة: `BLOCKED — OWNER DECISION REQUIRED`.

---

## F. Review Operations

### نتائج التشغيل الحي (2026-12-21)

شُغّل `npm run review:queue -- --as-of 2026-12-21` من فرع PR #132 بعد دمج `main`، باستخدام القراءة العامة فقط ومن الإنتاج العام:

| Metric | Result |
| --- | --- |
| checked_deals | 368 |
| source_entries_checked | 565 |
| source_entries_fetched | 509 |
| stale_reviews_total | 298 |
| missing_or_invalid_review_date | 137 |
| review_older_than_30_days | 161 |
| source_fetch_failures | 56 |
| date_window_missing_ends_at | 9 |
| deadline_conflicts | 5 |
| deadline conflict reason | `ends_at_elapsed_but_status_not_expired` × 5 |
| writes_performed | false |
| read_only | true |

- التشغيل السابق سجّل 510 مصادر ناجحة و55 فشلاً؛ الأرقام أعلاه هي الأحدث بعد إعادة التشغيل، والفرق طبيعي في فحص شبكي حي. وصف PR #132 حُدّث إلى 56 فشلاً مع توضيح أن 55 كانت نتيجة التشغيل السابق.
- **فرق 368 مقابل 354:** شغّل الطابور على 368 سجلاً من القراءة العامة، بينما ذكرت مراجعة مستقلة أن نتيجة البحث في الموقع تعرض 354 عرضاً. أُعيدت القراءة العامة في 2026-12-21 فعادت 368 سجلاً، و`validateDeals` قبلت جميعها (0 مرفوض، 1303 حقول مُطبَّعة، `invalidCollection=false`)، لذا لا يفسر رفض التحقق في العميل هذا الفرق. السبب الدقيق لرقم 354 غير مُعاد إنتاجه وقد يعتمد على حالة البحث أو الفلتر أو التوقيت؛ لا يُفترض تطابق العددين، ويبقى عدد الطابور 368.
- الأداة لا تغيّر حالة أي عرض، ولا تكتب إلى Supabase، وتصنّف فشل المصدر كإشارة مراجعة فقط.
- PR-B أضاف `deadline_conflicts` إلى المخرجات وسجل `docs/operational-review-queue.md`.
- PR-B أضاف `.github/workflows/review-queue.yml`: تشغيل أسبوعي يوم الاثنين + dispatch يدوي، صلاحية `contents: read` فقط، وملخص في Actions step summary دون commit أو artifact أو كتابة.
- لا يوجد مسؤول مراجعة معيّن بعد، ولا معالجة تلقائية للعناصر الـ298.

---

## G. DNSSEC & CAA

### نتائج DNS العامة (2026-12-21)

- **CAA apex `amnabd.com`:** 6 سجلات `issue` (comodoca.com، digicert.com، letsencrypt.org، pki.goog، sectigo.com، ssl.com) و5 سجلات `issuewild` (comodoca.com، digicert.com، letsencrypt.org، pki.goog، ssl.com — بدون sectigo).
- **CAA `www.amnabd.com`:** CNAME إلى `amiraq1.github.io.` مع 3 سجلات `issue` و3 `issuewild` (digicert.com، letsencrypt.org، sectigo.com).
- **DS apex:** الاستعلام من 1.1.1.1 ومن 8.8.8.8 أعاد `NOERROR` مع `ANSWER: 0` وبدون علامة `ad`.
- **DNSKEY apex:** الاستعلام من 1.1.1.1 أعاد `NOERROR` مع `ANSWER: 0`.
- **A apex:** `185.199.108.153`، `185.199.109.153`، `185.199.110.153`، `185.199.111.153`.
- **AAAA apex:** لا نتائج.
- **CNAME www:** `amiraq1.github.io.`.
- **TLS:** الشهادة صادرة عن Let's Encrypt YR1، `CN=amnabd.com`، SAN تتضمن `amnabd.com` و`www.amnabd.com`، صالحة من `2026-10-24T19:50:37Z` إلى `2027-01-22T19:50:36Z`.
- **DNSViz:** الطلب الأول أعاد 302 ثم صفحة `analyze`؛ الصفحة احتوت أخطاء ولم تُستخدم كإثبات نجاح DNSSEC. غياب DS وDNSKEY كافٍ لإثبات أن DNSSEC غير مفعّل end-to-end.
- **SERVFAIL:** لم يُرصد في القراءات الحالية.
- **الإنتاج:** HTTP 200 عبر GitHub Pages، HSTS موجود؛ HTTP 200 لا يُستخدم هنا كدليل على صحة المحتوى المعروض.

### خطوات المالك المطلوبة (لم تُنفذ)

1. تفعيل DNSSEC من لوحة Cloudflare لنطاق `amnabd.com`.
2. نسخ DS الذي يصدره Cloudflare وإضافته لدى المسجل.
3. انتظار انتشار DS ثم التحقق من: `dig DS`, `dig DNSKEY`, وجود `AD` مع resolver مصادق، وDNSViz.
4. فحص عدم ظهور SERVFAIL وعدم كسر TLS/الاستضافة.
5. خطة rollback: إزالة DS لدى المسجل أولاً ثم تعطيل DNSSEC في Cloudflare إذا ظهرت مشاكل تحقق.
6. تحديث/إغلاق Issue #51 فقط بعد أدلة كاملة. **Issue #51 ما زالت مفتوحة** (state=open، تعليق واحد، آخر تحديث 2026-11-16) ولم يُضف إليها تعليق.

---

## H. Analytics

| Stage | Status | Evidence |
| --- | --- | --- |
| 1. Script present | VERIFIED | HTML الإنتاج الحالي يحتوي `static.cloudflareinsights.com/beacon.min.js` مرة واحدة بالضبط؛ لا تكرار |
| 2. Script loaded | VERIFIED (فحص متصفح سابق) | معاينة الإنتاج الكاملة بتاريخ 2026-12-21 حمّلت الـbeacon دون أخطاء CSP |
| 3. Beacon request sent | VERIFIED (فحص متصفح سابق) | `POST https://cloudflareinsights.com/cdn-cgi/rum → 204`، بلا cookies، والتخزين `amnabd-lang` فقط |
| 4. Analytics data visible in dashboard | **BLOCKED — OWNER DASHBOARD ACCESS REQUIRED** | لا صلاحية لحساب Cloudflare؛ لا يُدّعى وصول البيانات |

- PR #130 مدمج في `73f39a5` (merge time `2026-12-21T12:38:42Z`) وتشغيل main رقم `50802450704` نجح بكل الوظائف.
- CSP يسمح بـ `script-src 'self' https://static.cloudflareinsights.com` و`connect-src ... https://cloudflareinsights.com`.
- سياسة الخصوصية بالعربية والإنجليزية توضح Cloudflare Web Analytics والقياس المجمّع بدون cookies.
- لم تُضف أي أداة تحليلات أو تتبع جديدة. PR-E لا يغير إعدادات Analytics، بل يضيق `img-src` فقط.
- **لا ادعاء** بأن لوحة Cloudflare تعرض بيانات فعلاً حتى يتحقق المالك منها.

---

## I. CI/CD

### الأدلة من GitHub Actions (2026-12-21)

| Run | Event / ref | Commit | Result | Jobs |
| --- | --- | --- | --- | --- |
| `50802450704` | push to `main` | `73f39a5` | success | verify, validate-migrations, build, deploy — كلها success |
| `50782579452` | schedule on `main` | `9d49314` | success | scheduled main path |
| `50801927835` | PR #130 | `6adab55` | success | PR path |
| `50810303261` | PR #131 | `ac5dcb8` | success | verify, validate-migrations, build success؛ deploy skipped |
| `50810329379` | PR #132 | `d745fe9` | success | verify, validate-migrations, build success؛ deploy skipped |
| `50811700456` | PR #132 latest doc commit | `eadefd8` | success | verify, validate-migrations, build success؛ deploy skipped |
| `50810353172` | PR #133 | `a8eecb2` | success | verify, validate-migrations, build success؛ deploy skipped |
| `50810244619` | PR #134 | `bd02b14` | success | verify, validate-migrations, build success؛ deploy skipped |
| `50810824742` | PR #135 | `c585a5c` | success | PR path؛ deploy skipped |
| `50811330884` | PR #136 | `911a163` | success | verify, validate-migrations, build success؛ deploy skipped |
| `50812657652` | PR #137 | `4ae9524` | success | validate-migrations, verify, build success؛ deploy skipped |
| `50820593977` | PR #131 updated head | `9582214` | success | validate-migrations, verify, build success؛ deploy skipped |
| `50820766680` | PR #134 updated head | `f58dc23` | success | validate-migrations, verify, build success؛ deploy skipped |
| `50822754524` | PR #137 review revision | `de3c8ca` | success | validate-migrations, verify, build success؛ deploy skipped |
| `50839945991` | PR #137 final revision | `1ff186e` | success | validate-migrations, verify, build success؛ deploy skipped (4 jobs: 3 success, deploy skipped) |
| `50846588182` | PR #137 current verified head | `33801b7` | success | validate-migrations, verify, build success؛ deploy skipped (4 jobs: 3 success, deploy skipped) |

- تشغيل PR #134 القديم `50810012124` على `d2084e0` أُلغي تلقائياً عند تحديث الفرع (سياسة `cancel-in-progress` للـ PRs)، ثم نجح التشغيل الجديد `50810244619` على `bd02b14`.
- روابط التشغيلات متاحة في `docs/ci-release-verification.md` ضمن PR #136، ويمكن الوصول إليها بصيغة:
  `https://github.com/amiraq1/amnabd-deals-web/actions/runs/<run_id>`.

### البوابات المؤكدة من Workflow

- `verify`: `npm ci`، `npm run typecheck`، `npm run lint`، `npm test`، `npm run test:migrations`، `npm run test:build-env`، `npm audit --audit-level=high`، وفحص whitespace الجديد في PR-F.
- `validate-migrations`: خدمة `postgres:16-alpine` معزولة، تطبيق كل `supabase/migrations/*.sql` بترتيب مع `ON_ERROR_STOP=1`، وفحوص `SECURITY DEFINER` و`search_path=pg_catalog` وصلاحيات `anon` (خصوصاً منع EXECUTE على `deal_reports_throttle`).
- `build`: على PR يستخدم `https://audit-fixture.supabase.co` و`sb_publishable_AUDIT_FIXTURE_NOT_A_REAL_KEY_0001` و`SEO_PARITY_SOURCE=snapshot`؛ على `main` يتحقق من وجود أسرار الإنتاج ويستخدم البيانات الحية. يشغّل `npm run build && node scripts/verify-dist.mjs` و`npm run test:bundle`. التحقق من PWA يتم في `postbuild` عبر `verify-pwa.mjs`.
- رفع artifact محمي بـ `github.ref == 'refs/heads/main' && github.event_name != 'pull_request'`، ومهمة `deploy` محمية بنفس الشرط.
- `deploy`: بعد `actions/deploy-pages` يُشغّل `node scripts/check-deployed-routes.mjs` للتحقق من مسارات حقيقية وcanonical/robots وحالة 404، مع إعادة محاولة.
- كل الـ actions مثبتة بـ SHA بطول 40 حرفاً، ولا `continue-on-error` ولا `pull_request_target`.

### الاختبارات المحلية المنفذة

- الأساس على `73f39a5`: `npm ci` (0 ثغرات)، `npm run typecheck`، `npm run lint`، `npm run test:migrations` (10 migrations PASS)، `npm run test:build-env` (7 PASS)، `npm test` (exit 0)، وبناء fixtures مع `verify-dist` و`test:bundle` و`git diff --check` — كلها PASS.
- PR-A: `tests/anthropic-offer-closure.test.mjs` — 4/4 PASS ضمن `npm test` كامل (711/711 PASS).
- PR-B: `node --test tests/review-queue.test.mjs` — 12/12 PASS (قبل إضافة تحديث التوثيق فقط؛ CI الأخير success).
- PR-C: `node --test tests/reports-triage.test.mjs tests/report-a11y.test.mjs` — 9/9 PASS؛ `node --check scripts/reports-triage.mjs` PASS؛ `npm run typecheck` PASS.
- PR-D: `npm run typecheck` PASS؛ `npm run lint` PASS؛ `tests/review-freshness.test.mjs` — 8/8 PASS؛ فحص بصري محلي على بناء production-fixture عند 320px بالعربية RTL والإنجليزية LTR: لا تجاوز أفقي في الجذر (`scrollWidth=clientWidth`)، والشارتان ظاهرتان ومقروءتان (لقطات محلية في `out/pr-134-320-rtl.png` و`out/pr-134-320-ltr.png`، ومرفقة في artifact: `/#artifact=01a29950-0bc3-723c-a92f-4aa539a4318a`).
- PR-E: `npm run typecheck` PASS؛ `npm run lint` PASS؛ `tests/privacy-data-flow.test.mjs` + `tests/privacy-policy.test.mjs` + `tests/offer-presentation.test.mjs` — 16/16 PASS.
- PR-F: `tests/ci-workflow.test.mjs` — 5/5 PASS؛ `git diff --check` PASS. لم يتوفر `PyYAML` لتحليل YAML محلياً، لكن GitHub Actions نفّذ الـ workflow بنجاح.

### حالة حماية الفرع `main`

- GitHub branch metadata reports `main.protected = true` (HTTP 200). Earlier attempts to read the detailed protection endpoint were blocked: the unauthenticated public API returned `401 Requires authentication`, and earlier integration attempts reported `403 Resource not accessible by integration`.
- On 2026-12-21 the authenticated GitHub integration read `GET /repos/amiraq1/amnabd-deals-web/branches/main/protection` successfully (HTTP 200). The response shows:
  - `required_pull_request_reviews.required_approving_review_count = 1` (review required; `enforce_admins.enabled = false`).
  - `required_status_checks.checks = []` and `contexts = []` — **no status checks are required** (VERIFIED).
  - `allow_force_pushes.enabled = false`, `allow_deletions.enabled = false`, `block_creations.enabled = false`, `required_linear_history.enabled = false`.
  - `GET /repos/amiraq1/amnabd-deals-web/rules/main` returned `rules: []` (no active repository rulesets).
- `protected = true` alone does not prove any specific rule. The current readable settings show a review requirement and push restrictions, but **required status checks are absent**; enabling `verify`, `validate-migrations`, and `build` requires owner action.
- **Classification:** `VERIFIED` for the listed settings and `PARTIAL / OWNER ACTION REQUIRED` for the required-checks gap. This is not a `BLOCKED` check: the endpoint is readable with the integration.
- **Reproducibility limit:** a later independent re-read of the detailed endpoint returned `403`. The successful read above is recorded in commit `33801b7` and was not reproduced in that later session.

---

## J. PR Inventory

| PR | Scope | Branch | Head commit | State | Link |
| --- | --- | --- | --- | --- | --- |
| #131 | PR-A: Anthropic claim correction | `agent/anthropic-offer-closure` | `9582214` | Open — checks success | https://github.com/amiraq1/amnabd-deals-web/pull/131 |
| #132 | PR-B: Review queue hardening + scheduled report | `agent/review-queue-hardening` | `eadefd8` | Open — checks success | https://github.com/amiraq1/amnabd-deals-web/pull/132 |
| #133 | PR-C: User reports operational workflow | `agent/user-reports-workflow` | `a8eecb2` | Open — checks success | https://github.com/amiraq1/amnabd-deals-web/pull/133 |
| #134 | PR-D: Deal freshness indicators | `agent/deal-freshness-indicators` | `f58dc23` | Open — checks success | https://github.com/amiraq1/amnabd-deals-web/pull/134 |
| #135 | PR-E: Privacy/Data Flow + CSP tightening | `agent/privacy-data-flow` | `c585a5c` | Open — checks success | https://github.com/amiraq1/amnabd-deals-web/pull/135 |
| #136 | PR-F: CI/CD corrections + release evidence | `agent/ci-release-hardening` | `911a163` | Open — checks success | https://github.com/amiraq1/amnabd-deals-web/pull/136 |
| #137 | Final closure report (this file) | `agent/final-closure-report` | `33801b7` (verified head at review) | Open — checks success, `mergeable=true`, `mergeable_state=blocked` | https://github.com/amiraq1/amnabd-deals-web/pull/137 |

- جميع الفروع أعلاه تحتوي `main` عند `73f39a5` كسلف بعد تصحيح مرجع `origin/main` المحلي القديم؛ لا فرع يعيد تقديم تغييرات قديمة.
- **PR #130** (`agent/cloudflare-web-analytics`) مدمج مسبقاً في `73f39a5` وليس من إنشاء هذا البرنامج.
- GitHub API (2026-12-21، عبر تكامل GitHub): جميع الـ PRs #131–#137 مفتوحة وغير مدموجة (`state=open`, `merged=false`)، وتعرض `mergeable=true` و`mergeable_state=blocked`. عدم وجود تعارضات دمج لا يعني استيفاء شروط الدمج والمراجعة، والدمج يبقى قرار المالك.
- لا توجد مراجعات بشرية ولا تعليقات مانعة على #131–#137. التعليق الوحيد على كل PR هو رسالة آلية من `devloai[bot]` بأن مراجع الكود متوقف لانتهاء رصيد المؤسسة؛ لا تُعد موافقة ولا ملاحظة مانعة.
- آخر CI run لكل رأس: #131 `50820593977`، #132 `50811700456`، #133 `50810353172`، #134 `50820766680`، #135 `50810824742`، #136 `50811330884`، #137 `50846588182` — كلها success مع `deploy skipped`.
- رأس #137 `33801b7` هو الرأس الذي تحقق منه في مراجعة المالك. أي commit وثائقي لاحق على نفس الفرع يغيّر الرأس؛ راجع أحدث CI run للرأس الجديد.
- لم يدمج الوكيل أي PR ولم ينشر أي إصدار. `main` بقي على `73f39a5e05ad3c63f2456ec65957058edf6f970f`.

---

## K. Residual Risks

| Risk | Likelihood / Impact | Current evidence | Mitigation / owner action |
| --- | --- | --- | --- |
| ادعاء Anthropic المتعارض ما زال منشوراً في الإنتاج | مؤكد حالياً / أثر مرتفع على الثقة والمصداقية | السجلات الإنتاجية ما زالت بالحالة القديمة؛ التصحيح المحدث في PR #131 فقط | تطبيق SQL المحدث بموافقة المالك (يتضمن حارس سجلين ورفضاً آمناً)، دمج #131، نشر، تحقق من الصفحتين |
| بيانات بلاغات المستخدمين بلا مدة احتفاظ أو حذف | مرتفع / أثر خصوصية وامتثال | لا مدة في الكود أو السياسة؛ لا آلية حذف | اعتماد مدة (مقترح 90 يوماً) وتنفيذ حذف/أرشفة منفصل |
| عدم إثبات مخطط/RLS/trigger الإنتاجي لـ `deal_reports` | متوسط–مرتفع / أثر سلامة وأمان | anon SELECT 401/42501؛ تقرير انحراف سابق | استعلامات قراءة فقط من المالك؛ هجرة تصحيحية منفصلة بعد staging |
| مراجعات عروض قديمة/مفقودة وفشل مصادر | مرتفع / أثر محتوى قديم | 298 stale، 56 فشل مصدر، 9 نافذة تاريخ، 5 تعارض موعد | تعيين مراجع؛ متابعة أسبوعية؛ لا تغيير تلقائي |
| DNSSEC غير مفعّل | متوسط / أثر انتحال DNS | DS/DNSKEY فارغان؛ CAA وTLS موجودان | تفعيل Cloudflare + DS لدى المسجل + DNSViz + rollback |
| عدم التحقق من ظهور بيانات Cloudflare Analytics | مؤكد كفجوة تحقق / أثر قياس منخفض–متوسط | beacon يعمل ويرسل 204، لكن اللوحة بلا صلاحية | فحص لوحة المالك؛ لا ادعاء بيانات قبل ذلك |
| حماية الفرع `main` ناقصة | متوسط / أثر نشر غير مقصود | `protected=true`؛ مراجعة واحدة مطلوبة؛ force-push والحذف محظوران؛ لكن required status checks فارغة ولا rulesets | المالك يضيف `verify` و`validate-migrations` و`build` كـ required checks |
| إشارات الحداثة لم تُنشر بعد | منخفض–متوسط / أثر UX | اختبارات 8/8 وtypecheck/lint وCI ناجحة؛ فحص بصري محلي 320px RTL/LTR على fixture نجح؛ الإنتاج على `73f39a5` | دمج #134 ونشر ثم معاينة الإنتاج |
| فرق غير مُفسر بين 368 سجلاً و354 عرضاً | منخفض / أثر تقارير | REST العام و`validateDeals` يعيدان 368 (0 مرفوض)؛ رقم 354 لم يُعد إنتاجه | توثيق الفرق؛ طلب حالة البحث/الفلتر من المالك إن لزم |
| سياسة الخصوصية/CSP الجديدة لم تُنشر بعد | منخفض حالياً / أثر خصوصية | PR #135 مفتوح ومختبر؛ الإنتاج على `73f39a5` | دمج #135 ونشر ثم التحقق من CSP الفعلي |
| عدم وجود مراجعة قانونية | متوسط / أثر امتثال | التقرير هندسي فقط | مراجعة قانونية مختصة لسياسة الخصوصية والاحتفاظ |
| عدم تطابق محتمل بين migrations والإنتاج | متوسط / أثر بيانات | تقرير الانحراف السابق | فحص إنتاجي ثم إصلاح مخطط منفصل بموافقة |

---

## L. Owner Actions

الأعمال التالية تحتاج موافقة المالك أو صلاحية خارجية، ولم ينفذها الوكيل:

1. **Anthropic / PR #131:**
   - مراجعة `supabase/updates/2026-12-21-correct-anthropic-starter-credit.sql` المحدث (يسجل `unknown_fields`، ويمثل البلدان كغير معلومة، ويعمل داخل معاملة ترفض إلا تحديث سجلين بالضبط).
   - تطبيقه على قاعدة الإنتاج عبر مسار معتمد (نسخ احتياطي/مراجعة قبل التنفيذ).
   - دمج PR #131 ثم نشر الإصدار.
   - التحقق من `/deal/anthropic-api-starter-credit` و`claude-api-free-trial-credits-new-users` أن الادعاء القديم اختفى.
2. **PR #132:**
   - دمج تقوية الطابور وworkflow الأسبوعي.
   - تعيين مسؤول لمراجعة 298 مراجعة قديمة و56 فشل مصدر و9 نوافذ تاريخ و5 تعارضات مواعيد.
   - التحقق من أن بيانات `secrets.VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY` متاحة لـ workflow الجديد (أو ضبطها في بيئة GitHub المناسبة) قبل الاعتماد على التشغيل المجدول.
3. **PR #133 / البلاغات:**
   - تشغيل استعلامات القراءة فقط من Runbook وتوثيق المخطط والقيود والسياسات والـ trigger الفعلي.
   - تعيين مراجع واعتماد مدة الاحتفاظ (اقتراح 90 يوماً) وتنفيذ حذف/أرشفة في تغيير منفصل.
   - التحقق من وصول بلاغ حقيقي إلى الجدول عبر طريقة آمنة؛ لا INSERT اختباري من الوكيل.
   - دمج PR #133.
4. **PR #134:**
   - دمج الشارات (الفحص البصري المحلي 320px RTL/LTR على fixture نجح)، ثم معاينتها على الإنتاج بعد النشر.
5. **PR #135:**
   - دمج تشديد CSP وإفصاح عامل الخدمة وخريطة البيانات.
   - مراجعة قانونية لسياسة الخصوصية والاحتفاظ.
6. **DNSSEC / Issue #51:**
   - تفعيل DNSSEC في Cloudflare وإضافة DS لدى المسجل.
   - التحقق عبر DNSViz وresolver مصادق ثم تحديث Issue #51 أو إغلاقها فقط بعد الأدلة.
7. **Cloudflare Analytics:**
   - الدخول إلى لوحة Cloudflare Web Analytics وتأكيد ظهور الزيارات/الأحداث؛ لا يمكن للوكيل التحقق من ذلك.
8. **CI/CD:**
   - إضافة `verify` و`validate-migrations` و`build` كـ required status checks على `main` (الفحص الحالي أظهر أن القائمة فارغة). تضاف الـ rulesets أو حماية الفرع بصلاحية المالك.
   - دمج PR #136 وتقرير الإغلاق PR #137 بعد المراجعة.
9. **قرار الدمج والنشر:** جميع الـ PRs مفتوحة؛ الدمج والنشر وكتابة الإنتاج وتغييرات DNS/RLS/Schema تبقى قراراً صريحاً من المالك.

---

## M. Final Verdict

`PARTIALLY CLOSED — VERIFIED ITEMS COMPLETE, BLOCKERS REMAIN`

**المبرر:** الأعمال البرمجية والتشغيلية القابلة للتنفيذ بأمان أُنجزت واختُبرت ووثقت في PRs مستقلة، لكن بنوداً جوهرية لم تُغلق: تصحيح Anthropic لم يُطبق على الإنتاج، مخطط/RLS/trigger البلاغات ومدة الاحتفاظ غير مثبتين، 298 مراجعة و56 فشل مصدر و9 ملاحظات تاريخ و5 تعارضات مواعيد تحتاج مراجعة بشرية، DNSSEC غير مفعّل، لوحة Cloudflare غير متحققة، وrequired status checks على `main` غير مفعّلة، والمراجعة القانونية مطلوبة. لذلك لا يجوز تصنيف المشروع `CLOSED`.
